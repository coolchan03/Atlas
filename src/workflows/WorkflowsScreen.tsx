import React, { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { NavigationRouteContext } from '@react-navigation/native';
import { useRecordings } from '../atlasRecorder/store';
import { documentService } from '../services/documentService';
import { answerRun, approveRun, beginWorkflow, cancelRun, editExtractionRun, resumeRun, retryRulesSave, useWorkflowRuns, workflowById } from './service';
import type {SharedFile} from '../navigation/types';
import {sharedKind,sharedName} from '../share/sharedFile';
import {checkedSharedText,MAX_SHARED_WORKFLOW} from '../share/boundedText';
import { HelperEditor } from './HelperEditor';
import { useCustomHelpers } from './customHelpers';
import { convertRunToSkill, recheckSkillPermissions, reusableSkillToHelper } from './reusable';
import { InputView, JobList, RunView, type Kind } from './WorkflowViews';
import { localUniqueId } from '../utils/uniqueId';
import { addWorkflowSource, removeWorkflowSource, type WorkflowSource } from './sources';

/** Multi-step helpers: pick a job, give it text, answer its questions, approve the result. The logic lives in ./service. */
export const WorkflowsScreen: React.FC = () => {
  const runs = useWorkflowRuns((s) => s.runs);
  const route = React.useContext(NavigationRouteContext) as { params?: { job?: string; sharedText?:string; sharedFile?:SharedFile } } | undefined; // none outside a navigator
  // A skill run in steps arrives with the job to open.
  const [kind, setKind] = useState<Kind | null>(route?.params?.job && workflowById(route.params.job) ? route.params.job : null);
  const [text, setText] = useState(route?.params?.sharedText ?? '');
  const [sharedFile,setSharedFile]=useState<SharedFile|undefined>(route?.params?.sharedFile);
  const [sources, setSources] = useState<WorkflowSource[]>([]);
  const sourcesRef = useRef<WorkflowSource[]>([]);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const workSeq = useRef(0);
  const [editing, setEditing] = useState<string | null | undefined>(undefined); // undefined: not editing, null: a new helper, else a helper's id
  const helpers = useCustomHelpers((s) => s.helpers);
  const [openId, setOpenId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const run = runs.find((r) => r.id === openId) ?? null;
  const recordings = useRecordings((s) => s.recordings).filter((r) => r.status === 'done' && r.utterances?.length);
  const setSourceList = (next: WorkflowSource[]) => { sourcesRef.current = next; setSources(next); };
  const appendSource = (source: Omit<WorkflowSource, 'id'>) => {
    try { setSourceList(addWorkflowSource(sourcesRef.current, { ...source, id: localUniqueId('wf-src') })); }
    catch (e) { Alert.alert('Could not add the source', String((e as Error)?.message || e)); }
  };

  const work = async (job: (isCurrent: () => boolean) => Promise<{ id: string; status?: string } | void>) => {
    if (operation.current) return;
    operation.current = true; setBusy(true);
    const seq = ++workSeq.current;
    const isCurrent = () => seq === workSeq.current;
    try { const r = await job(isCurrent); if (r && isCurrent() && r.status !== 'cancelled') setOpenId(r.id); }
    catch (e) { if (isCurrent()) Alert.alert('Could not do that', String((e as Error)?.message || e)); }
    finally { if (isCurrent()) { operation.current = false; setBusy(false); } }
  };
  // Stop takes its own path: it is never blocked by the busy guard of an active model or tool call.
  const stop = () => {
    const target = run ?? runs.find((r) => r.id === openId) ?? null;
    if (!target) return;
    workSeq.current += 1;
    operation.current = false;
    setBusy(false);
    setAnswers({});
    void cancelRun(target).catch((e) => Alert.alert('Could not stop the job', String((e as Error)?.message || e)));
  };
  const pickFile = () => work(async () => {
    const { pick, types, isErrorWithCode, errorCodes } = require('@react-native-documents/picker');
    try {
      const [file] = await pick({ type: [types.allFiles], mode: 'import', allowMultiSelection: false });
      if (file) {
        const limit=kind==='structured-extraction'?MAX_SHARED_WORKFLOW:60000;
        const source=await documentService.textFromPicked(file.uri,file.name??'file.txt',limit+1);
        appendSource({ kind: 'file', name: file.name ?? 'file.txt', text: checkedSharedText(source,limit) });
      }
    } catch (e: any) { if (!(isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED)) throw e; }
  });
  const importShared=()=>work(async()=>{
    if(!sharedFile||!kind)return;
    const picture=sharedKind(sharedFile.mime)==='picture';
    const photo=workflowById(kind)?.input.fromPhoto;
    if(picture&&!photo)throw new Error('This helper does not accept a photo. Choose a readable document instead.');
    const source=picture?await photo!.read(sharedFile.uri,sharedFile.mime):await documentService.textFromPicked(sharedFile.uri,sharedName(sharedFile.mime),MAX_SHARED_WORKFLOW+1);
    const value=checkedSharedText(source,MAX_SHARED_WORKFLOW);
    if(picture&&photo?.field)setFields(old=>({...old,[photo.field!]:value}));
    else appendSource({ kind: picture ? 'file' : 'shared', name: sharedName(sharedFile.mime), text: value });
    setSharedFile(undefined);
  });
  // The draft is kept until the service confirms the first checkpoint reached storage; then the run opens on screen.
  const start = () => work(async (isCurrent) => {
    let startedId = '';
    const { runId, done } = beginWorkflow(kind!, text, fields, {
      sources: sourcesRef.current,
      onCheckpoint: () => {
        if (!isCurrent() || !startedId) return;
        setOpenId(startedId); setKind(null); setSharedFile(undefined); setText(''); setFields({}); setAnswers({}); setSourceList([]);
      },
    });
    startedId = runId;
    return done;
  });

  if (editing !== undefined) return <HelperEditor helper={helpers.find((h) => h.id === editing) ?? null} onClose={() => setEditing(undefined)} onRun={(jobId) => { setEditing(undefined); setText(''); setFields({}); setAnswers({}); setSourceList([]); setKind(jobId); }} />;
  if (run) {
    const saveAsHelper = () => {
      try {
        if (run.status !== 'done') throw new Error('Finish the helper run before you save it.');
        const ctx = (run.ctx ?? {}) as any;
        const draft = convertRunToSkill({
          workflowId: run.workflowId,
          title: workflowById(run.workflowId)?.title ?? run.workflowId,
          status: run.status,
          input: { text: typeof ctx.source === 'string' ? ctx.source : typeof ctx.text === 'string' ? ctx.text : '', fields: ctx.fields ?? {} },
          outputs: Array.isArray(ctx.steps) ? ctx.steps : [],
        });
        const check = recheckSkillPermissions(draft.permissions, ['read_input', 'model_call']);
        if (!check.ok) throw new Error(`Missing permission: ${check.missing.join(', ')}`);
        const helperDraft = reusableSkillToHelper(draft, `custom-run-${run.id}`);
        if (useCustomHelpers.getState().helpers.some((h) => h.id === helperDraft.id)) {
          Alert.alert('Helper already saved', 'This run is already in your helpers.');
          return;
        }
        useCustomHelpers.getState().save(helperDraft);
        Alert.alert('Helper saved', 'You can edit and run it under "Make your own helper" on the helpers list.');
      } catch (e) {
        Alert.alert('Could not save helper', String((e as Error)?.message || e));
      }
    };
    return (
      <RunView run={run} busy={busy} answers={answers} setAnswers={setAnswers}
        onSaveHelper={saveAsHelper}
        onContinue={() => work(async () => { const r = await answerRun(run, answers); setAnswers({}); return r; })}
        onApprove={() => work(() => approveRun(run))}
        onExtractionEdit={edit => { void work(() => editExtractionRun(run, edit)); }}
        onResume={() => work(() => resumeRun(run))}
        onCancel={stop}
        onRetryRules={() => {
          const current = useWorkflowRuns.getState().runs.find((r) => r.id === run.id);
          if (!current) return;
          void retryRulesSave(current).catch((e) => Alert.alert('Could not save the rules', String((e as Error)?.message || e)));
        }}
        onBack={() => { setOpenId(null); setAnswers({}); }} />
    );
  }
  if (kind) {
    return <InputView kind={kind} text={text} setText={setText} fields={fields} setField={(id, v) => setFields((f) => ({ ...f, [id]: v }))}
      recordings={recordings} busy={busy} onFile={pickFile} onSharedFile={sharedFile?importShared:undefined} onStart={start}
      sources={sources} onAddSource={appendSource} onRemoveSource={(id) => setSourceList(removeWorkflowSource(sourcesRef.current, id))}
      onBack={() => { setKind(null); setSharedFile(undefined); setText(''); setFields({}); setSourceList([]); }} />;
  }
  return <JobList runs={runs} onPick={job => { setText(''); setFields({}); setAnswers({}); setSourceList([]); setKind(job); }} onOpen={id => { setAnswers({}); setOpenId(id); }} onEdit={setEditing} />;
};
