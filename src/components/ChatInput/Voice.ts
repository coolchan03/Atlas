import { useEffect, useRef, useState } from 'react';
import { useWhisperTranscription } from '../../hooks/useWhisperTranscription';
import { useWhisperStore, useUiModeStore } from '../../stores';
import { callHook, HOOKS } from '../../bootstrap/hookRegistry';
import { activeModelService } from '../../services/activeModelService';
import { audioRecorderService } from '../../services/audioRecorderService';
import { whisperService } from '../../services/whisperService';
import { recordingController } from '../../services/recordingController';
import { resolveTranscription } from './transcriptionOutcome';
import { ensureWhisperForTranscription } from './ensureWhisperForTranscription';
import { listenWithSystemSpeech, systemSpeechStatus, SpeechCancelled, type SystemSpeechSession } from '../../services/systemSpeech';
import { CALL_END_OF_SPEECH } from '../../atlasVoice/endOfSpeech';
import logger from '../../utils/logger';
import { VoiceTurnGate, type VoiceTurn } from './voiceTurn';

interface UseVoiceInputParams {
  conversationId?: string | null;
  onTranscript: (text: string) => void;
  onAudioAttachment?: (audio: { uri: string; format: 'wav' | 'mp3'; durationSeconds?: number; transcription?: string }) => void;
  /** Called in Audio Mode to auto-send. Includes audio info so caller can build attachment atomically. */
  /** `audio` is absent when the phone's own recognizer produced the text (no recording file). */
  onAutoSend?: (text: string, audio?: { uri: string; format: 'wav' | 'mp3'; durationSeconds: number }) => void;
}

export function useVoiceInput({ conversationId, onTranscript, onAudioAttachment, onAutoSend }: UseVoiceInputParams) {
  const turnGate = useRef(new VoiceTurnGate()).current;
  const currentConversation = useRef(conversationId ?? null);
  currentConversation.current = conversationId ?? null;
  const captureReady = useRef(false);
  const stopping = useRef<VoiceTurn|null>(null);
  const fileTurn=useRef<VoiceTurn|null>(null);
  const currentMode = () => useUiModeStore.getState().interfaceMode;
  const validTurn = (turn:VoiceTurn|null) => turnGate.matches(turn,currentConversation.current,currentMode());
  const finishTurn = (turn:VoiceTurn|null) => {
    if(!turnGate.finish(turn))return;
    captureReady.current=false;stopping.current=null;fileTurn.current=null;
  };
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;
  const onAudioAttachmentRef = useRef(onAudioAttachment);
  onAudioAttachmentRef.current = onAudioAttachment;
  const onAutoSendRef = useRef(onAutoSend);
  onAutoSendRef.current = onAutoSend;
  const { downloadedModelId } = useWhisperStore();
  // A speech model downloaded from the Models screen is only recorded as present when that screen refreshes; refresh here too.
  useEffect(() => { void useWhisperStore.getState().refreshPresentModels(); }, []);
  const [isDirectRecording, setIsDirectRecording] = useState(false);
  const [isAudioModeRecording, setIsAudioModeRecording] = useState(false);
  const [isTranscribingFile, setIsTranscribingFile] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);
  // The phone's own recognizer (Google / Gboard speech): used when no Whisper model is downloaded.
  const [systemSpeech, setSystemSpeech] = useState({ available: false, onDevice: false });
  const [isSystemRecording, setIsSystemRecording] = useState(false);
  const [systemPartial, setSystemPartial] = useState('');
  const systemSessionRef = useRef<SystemSpeechSession | null>(null);
  useEffect(() => {
    let live = true;
    systemSpeechStatus().then((st) => { if (live) setSystemSpeech(st); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  // Call mode only (text chat keeps the keyboard mic / Whisper). The phone's ON-DEVICE recognizer
  // is preferred even with Whisper: it ends the turn when you stop talking, like a real call.
  const usesSystemSpeech = (): boolean =>
    useUiModeStore.getState().interfaceMode === 'audio' && systemSpeech.available && (systemSpeech.onDevice || !downloadedModelId);

  const supportsDirectAudio = (): boolean =>
    activeModelService.supportsAudioInput() && audioRecorderService.supportsDirectAudioInput();

  const isInAudioInterfaceMode = (): boolean =>
    useUiModeStore.getState().interfaceMode === 'audio';

  // Use file-based transcription path when: Audio Mode + Whisper available + not direct audio model
  const shouldUseFilePath = (): boolean =>
    isInAudioInterfaceMode() && !!downloadedModelId && !supportsDirectAudio();

  // Ensure whisper is resident before transcribing (the decision lives in the pure
  // ensureWhisperForTranscription — it frees a blocking generation model, but never
  // evicts on a hard whisper-load failure). ONE seam for EVERY path: the file paths below
  // AND the realtime hold-to-talk dictation (injected into useWhisperTranscription), so a
  // memory-blocked dictation recovers instead of dead-ending.
  const ensureWhisper = (): Promise<boolean> => ensureWhisperForTranscription({
    isLoaded: () => whisperService.isModelLoaded(),
    hasDownloadedModel: () => !!downloadedModelId,
    loadWhisper: () => useWhisperStore.getState().loadModel(),
    // keepSelection=true so routing reloads the right generation model after the
    // transcript decides text-vs-image.
    freeGenerationModels: () => activeModelService.unloadAllModels(true).then(() => {}),
  });

  const {
    isRecording: isWhisperRecording,
    isModelLoading,
    isTranscribing: isWhisperTranscribing,
    partialResult,
    finalResult,
    error: whisperError,
    startRecording: startWhisperRecording,
    stopRecording: stopWhisperRecording,
    clearResult,
  } = useWhisperTranscription({ ensureModelReady: ensureWhisper });

  const isTranscribing = isWhisperTranscribing || isTranscribingFile;
  const isRecording = isDirectRecording || isAudioModeRecording || isWhisperRecording || isSystemRecording;
  const error = directError ?? whisperError;

  // Voice mode sends a transcript every turn, so it needs a transcriber: a downloaded
  // Whisper model or the phone's recognizer. A direct-audio model alone used to count,
  // which left voice mode recording turns that nothing could transcribe.
  const voiceAvailable = isInAudioInterfaceMode()
    ? !!downloadedModelId || systemSpeech.available
    : supportsDirectAudio() || !!downloadedModelId;

  const showVoiceError = (message: string) => {
    setDirectError(message);
    setTimeout(() => setDirectError(null), 3000);
  };

  const deliverSystemTranscript = (text: string, turn:VoiceTurn) => {
    if (!validTurn(turn)) return;
    const outcome = resolveTranscription(true, text);
    if (!outcome.dispatch) { showVoiceError(outcome.message); return; }
    if (onAutoSendRef.current && isInAudioInterfaceMode()) onAutoSendRef.current(outcome.text);
    else onTranscriptRef.current(outcome.text);
  };

  const startSystemRecording = async (turn:VoiceTurn) => {
    setIsSystemRecording(true);
    setSystemPartial('');
    try {
      const session = await listenWithSystemSpeech({ onPartial: text=>{if(validTurn(turn))setSystemPartial(text);}, endSilenceMs: CALL_END_OF_SPEECH.silenceMs, shouldContinue:()=>validTurn(turn) });
      if(!validTurn(turn)){session.cancel();return;}
      systemSessionRef.current = session;
      captureReady.current=true;
      deliverSystemTranscript(await session.result,turn);
    } catch (err) {
      if (validTurn(turn) && !(err instanceof SpeechCancelled)) {
        logger.error('[Voice] Phone speech recognizer error:', err);
        showVoiceError(err instanceof Error ? err.message : 'Speech recognition failed');
      }
    } finally {
      if(turnGate.owns(turn)){
        systemSessionRef.current = null;
        setIsSystemRecording(false);
        setSystemPartial('');
        finishTurn(turn);
      }
    }
  };

  const startRecording = async () => {
    const turn=turnGate.begin(currentConversation.current,currentMode());
    if(!turn)return;
    captureReady.current=false;
    setDirectError(null);
    // Stop any TTS playback before recording — mic and speaker shouldn't overlap.
    // No-op without the voice feature.
    callHook(HOOKS.audioStop);

    if (usesSystemSpeech()) {
      await startSystemRecording(turn);
      return;
    }

    const direct=supportsDirectAudio();
    if(direct||shouldUseFilePath()){
      fileTurn.current=turn;
      const setRecording=direct?setIsDirectRecording:setIsAudioModeRecording;
      try{
        setRecording(true);
        await audioRecorderService.startRecording();
        if(validTurn(turn))captureReady.current=true;
      }catch(err){
        if(!turnGate.owns(turn))return;
        finishTurn(turn);setRecording(false);
        setDirectError(err instanceof Error?err.message:'Recording failed');
      }
      return;
    }
    const ready=await startWhisperRecording();
    if(!validTurn(turn))return;
    if(ready)captureReady.current=true;
    else finishTurn(turn);
  };

  // Transcribe a just-recorded file, toggling the transcribing flag around the work.
  // whisperReady tracks whether the MODEL loaded — a throw from transcribeFile after a
  // successful load is a transcription miss (not a load failure), so whisperReady stays
  // true and the user gets "couldn't hear that", not "couldn't load the voice model".
  const transcribeRecordedFile = async (path: string, errLabel: string,turn:VoiceTurn): Promise<{ whisperReady: boolean; transcript: string }> => {
    let whisperReady = false;
    let transcript = '';
    if (downloadedModelId) {
      setIsTranscribingFile(true);
      try {
        whisperReady = await ensureWhisper();
        if (whisperReady&&validTurn(turn)) transcript = await whisperService.transcribeFile(path);
      } catch (err) { logger.error(errLabel, err); }
      if(turnGate.owns(turn))setIsTranscribingFile(false);
    }
    return { whisperReady, transcript };
  };

  // Both file-recording modes use the same transcription and ownership checks.
  const stopRecordedFile = async (turn:VoiceTurn) => {
    try{
      setIsTranscribingFile(true);
      const {path,durationSeconds}=await audioRecorderService.stopRecording();
      if(!validTurn(turn))return;
      setIsDirectRecording(false);setIsAudioModeRecording(false);
      const {whisperReady,transcript}=await transcribeRecordedFile(path,'[Voice] File transcription error:',turn);
      if(!validTurn(turn))return;
      const result=resolveTranscription(whisperReady,transcript);
      if(!result.dispatch){showVoiceError(result.message);return;}
      const audio={uri:path,format:audioRecorderService.getFormat(),durationSeconds};
      if(turn.mode==='audio'&&onAutoSendRef.current)onAutoSendRef.current(result.text,audio);
      else{
        if(turn.mode==='audio'&&!isDirectRecording)onAudioAttachmentRef.current?.({...audio,transcription:result.text});
        onTranscriptRef.current(result.text);
      }
    }catch(err){if(validTurn(turn))showVoiceError(err instanceof Error?err.message:'Recording failed.');}
    finally{
      if(turnGate.owns(turn)){
        setIsDirectRecording(false);setIsAudioModeRecording(false);setIsTranscribingFile(false);finishTurn(turn);
      }
    }
  };

  const stopRecording = async () => {
    const turn=turnGate.current();
    if(!validTurn(turn)||stopping.current===turn)return;
    if(!captureReady.current){cancelRecording();return;}
    stopping.current=turn;
    if (systemSessionRef.current) {
      systemSessionRef.current.stop();
      return;
    }

    if(isDirectRecording||isAudioModeRecording){
      await stopRecordedFile(turn!);
      return;
    }

    await stopWhisperRecording();
  };

  const cancelRecording = () => {
    turnGate.cancel();captureReady.current=false;stopping.current=null;fileTurn.current=null;
    const session=systemSessionRef.current;systemSessionRef.current=null;session?.cancel();
    audioRecorderService.cancelRecording();
    clearResult();
    setIsDirectRecording(false);setIsAudioModeRecording(false);setIsSystemRecording(false);
    setIsTranscribingFile(false);setSystemPartial('');
  };

  // Register this recorder's concrete intents with the single recording-controller
  // owner, and report phase transitions to it (the controller is the one source of
  // truth every mic reads). Stable wrappers call the latest closures via refs so
  // re-registration isn't needed each render.
  const startRef = useRef(startRecording);
  startRef.current = startRecording;
  const stopRef = useRef(stopRecording);
  stopRef.current = stopRecording;
  const cancelRef = useRef(cancelRecording);
  cancelRef.current = cancelRecording;
  useEffect(() => {
    const gate = turnGate;
    const unregister=recordingController.registerHandlers({
      start: () => startRef.current(),
      stop: () => stopRef.current(),
      cancel: () => cancelRef.current(),
    });
    return ()=>{if(gate.current())cancelRef.current();unregister();};
  }, [turnGate]);
  useEffect(() => {
    recordingController.setPhase(isRecording ? 'recording' : isTranscribing ? 'transcribing' : 'idle');
  }, [isRecording, isTranscribing]);

  useEffect(() => {
    if (turnGate.current()&&!validTurn(turnGate.current())) cancelRef.current();
  }, [conversationId, turnGate]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>useUiModeStore.subscribe(s=>{const turn=turnGate.current();if(turn&&turn.mode!==s.interfaceMode)cancelRef.current();}),[turnGate]);

  useEffect(() => {
    if (finalResult) {
      const turn=turnGate.current();
      if(fileTurn.current||systemSessionRef.current)return;
      if (validTurn(turn)&&!fileTurn.current&&!systemSessionRef.current) onTranscriptRef.current(finalResult);
      clearResult();
      finishTurn(turn);
    }
  }, [finalResult, clearResult, conversationId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{
    const turn=turnGate.current();
    if(!turn||!captureReady.current||isRecording||isTranscribing||isModelLoading||finalResult)return;
    if(fileTurn.current===turn)return;
    if(!systemSessionRef.current)finishTurn(turn);
  },[isRecording,isTranscribing,isModelLoading,finalResult,error]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    isRecording,
    isModelLoading,
    isTranscribing,
    partialResult: partialResult || systemPartial,
    error,
    voiceAvailable,
    startRecording,
    stopRecording,
    cancelRecording,
    clearResult,
    /** True when model accepts audio directly (no Whisper needed) */
    isDirectAudioMode: supportsDirectAudio(),
    /** True when recording in Audio Mode for file-based transcription */
    isAudioModeRecording,
  };
}
