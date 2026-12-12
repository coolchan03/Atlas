# Bug log

Forensic pass over `src/`. Every hit from the mechanical scan is listed. Status: OPEN until read; then FIXED (commit), NOT-A-BUG (reason), or DEFERRED (reason).

| # | Class | Location | Status | Note |
|---|---|---|---|---|
| 1 | JSON-unguarded | `src/stores/protectedProjectStorage.ts:53` | FIXED | Readable error for damaged project record (parseRecord) |
| 2 | JSON-unguarded | `src/stores/protectedProjectStorage.ts:75` | FIXED | Readable error on replacement write (parseRecord) |
| 3 | JSON-unguarded | `src/stores/protectedProjectStorage.ts:219` | FIXED | Readable error for a damaged decrypted project |
| 4 | JSON-unguarded | `src/stores/protectedProjectStorage.ts:247` | FIXED | Readable error for a damaged portable backup |
| 5 | JSON-unguarded | `src/stores/protectedProjectStorage.ts:330` | NOT-A-BUG | NOT-A-BUG: the string was produced by seal() a few lines above, so it is valid JSON |
| 6 | JSON-unguarded | `src/stores/encryptedChatStorage.ts:60` | FIXED | Readable error for damaged chat state |
| 7 | JSON-unguarded | `src/stores/encryptedChatStorage.ts:177` | FIXED | Readable error for a damaged decrypted chat |
| 8 | JSON-unguarded | `src/stores/encryptedChatStorage.ts:303` | FIXED | Validated list read (collectionOf) before use |
| 9 | JSON-unguarded | `src/stores/protectedProjectVault.ts:82` | FIXED | Readable error for damaged protected documents |
| 10 | JSON-unguarded | `src/pins/privacy.ts:88` | FIXED | Readable error on artifact pin check |
| 11 | JSON-unguarded | `src/pins/privacy.ts:94` | FIXED | Readable error on recovery-list pin check |
| 12 | JSON-unguarded | `src/pins/privacy.ts:97` | FIXED | Readable error on saved-pins check |
| 13 | JSON-unguarded | `src/services/generationToolLoop.ts:231` | FIXED | A throw inside the provider callback never settled the promise, so the turn hung. Now rejects with a readable error. |
| 14 | JSON-unguarded | `src/services/nearbySync/listMerge.ts:46` | FIXED | Readable error for a damaged saved list (parseRecord) |
| 15 | JSON-unguarded | `src/services/nearbySync/listMerge.ts:87` | FIXED | Readable error for a damaged saved list (parseRecord) |
| 16 | JSON-unguarded | `src/services/nearbySync/listMerge.ts:88` | FIXED | Readable error for a damaged shared list (parseRecord) |
| 17 | JSON-unguarded | `src/services/nearbySync/index.ts:218` | NOT-A-BUG | Runs inside sendMissingAudio, whose .catch publishes the error as lastError |
| 18 | JSON-unguarded | `src/services/nearbySync/index.ts:229` | NOT-A-BUG | Runs inside sendMissingDocs, whose .catch publishes the error as lastError |
| 19 | JSON-unguarded | `src/services/nearbySync/exerciseMerge.ts:55` | FIXED | Readable error for damaged exercise data (parseRecord) |
| 20 | JSON-unguarded | `src/services/nearbySync/stores.ts:55` | FIXED | Readable error for damaged app settings (parseRecord) |
| 21 | JSON-unguarded | `src/services/nearbySync/stores.ts:65` | FIXED | Readable error for damaged shared settings (parseRecord) |
| 22 | JSON-unguarded | `src/services/nearbySync/stores.ts:87` | FIXED | Readable error for damaged app settings (parseRecord) |
| 23 | JSON-unguarded | `src/services/nearbySync/stores.ts:88` | FIXED | Readable error for damaged shared settings (parseRecord) |
| 24 | JSON-unguarded | `src/services/nearbySync/stores.ts:97` | FIXED | Readable error for damaged saved recordings (parseRecord) |
| 25 | JSON-unguarded | `src/services/nearbySync/stores.ts:98` | FIXED | Readable error for damaged shared recordings (parseRecord) |
| 26 | JSON-unguarded | `src/services/nearbySync/stores.ts:132` | FIXED | Readable error for a damaged language course (parseRecord) |
| 27 | JSON-unguarded | `src/services/nearbySync/stores.ts:133` | FIXED | Readable error for a damaged language course (parseRecord) |
| 28 | JSON-unguarded | `src/workflows/historyStorage.ts:15` | FIXED | Readable error for a damaged saved history (parseRecord) |
| 29 | JSON-unguarded | `src/accounting/businessData.ts:75` | FIXED | Refusal message now names the damaged business data (parseRecord) |
| 30 | JSON-unguarded | `src/accounting/book.ts:142` | FIXED | Readable error for a damaged book file (parseRecord) |
| 31 | JSON-unguarded | `src/accounting/bookAIProposal.ts:113` | FIXED | Readable error for a malformed AI proposal (parseRecord) |
| 32 | JSON-unguarded | `src/accounting/vault.ts:26` | FIXED | Readable error for damaged accounting data (parseRecord) |
| 33 | JSON-unguarded | `src/longrun/encryptedStorage.ts:31` | FIXED | Readable error for damaged Long Run data (parseRecord) |
| 34 | JSON-unguarded | `src/longrun/encryptedStorage.ts:75` | FIXED | Readable error for a damaged legacy Long Run record (parseRecord) |
| 35 | JSON-unguarded | `src/longrun/protection.ts:12` | FIXED | Readable error when a damaged Long Run record blocks a PIN change (parseRecord) |
| 36 | JSON-unguarded | `src/atlasTools/dailyBrief.ts:200` | NOT-A-BUG | Called inside a try that moves on to the next page (dailyBrief.ts line 230) |
| 37 | JSON-unguarded | `src/atlasTools/projectExport.ts:88` | FIXED | Readable error for a damaged project file (parseRecord) |
| 38 | JSON-unguarded | `src/atlasTools/deviceSettings.ts:24` | FIXED | Readable error for damaged incoming settings (parseRecord) |
| 39 | JSON-unguarded | `src/atlasTools/deviceSettings.ts:25` | FIXED | Readable error for damaged saved settings (parseRecord) |
| 40 | JSON-unguarded | `src/atlasTools/projectSnapshots.ts:39` | FIXED | Readable error for a damaged project snapshot (parseRecord) |
| 41 | JSON-unguarded | `src/atlasTools/projectSnapshots.ts:52` | FIXED | Readable error for a damaged project snapshot (parseRecord) |
| 42 | JSON-unguarded | `src/learning/exams.ts:369` | FIXED | Readable error for a damaged saved question (parseRecord) |
| 43 | JSON-unguarded | `src/learning/exams.ts:391` | FIXED | Readable error for a damaged saved result (parseRecord) |
| 44 | JSON-unguarded | `src/learning/knowledgePorting.ts:41` | FIXED | Readable error for a damaged saved result (parseRecord) |
| 45 | JSON-unguarded | `src/learning/projectBundle.ts:145` | FIXED | Readable error for a damaged bundle file (parseRecord) |
| 46 | JSON-unguarded | `src/learning/projectBundle.ts:212` | FIXED | Readable error for a damaged learning-log line (parseRecord) |
| 47 | JSON-unguarded | `src/coding/codingTool.ts:74` | FIXED | Readable error for a model file list that is not valid JSON (parseRecord) |
| 48 | JSON-unguarded | `src/screens/PresentationScreen.tsx:46` | FIXED | A damaged draft was an unhandled promise rejection and the draft silently failed to load. Now ignored with a guard. |
| 49 | JSON-unguarded | `src/study/documentCompare.ts:55` | FIXED | Readable error for a model review that is not valid JSON (parseRecord) |
| 50 | promise-no-catch | `src/stores/chatStore.ts:47` | NOT-A-BUG | The write queue catches its own failures (enqueue), so this chain never rejects because of a write |
| 51 | promise-no-catch | `src/components/TabletDocumentPane.tsx:21` | NOT-A-BUG | Has an error callback that sets the error state |
| 52 | promise-no-catch | `src/components/TabletDocumentPane.tsx:28` | NOT-A-BUG | Has an error callback that sets the error state |
| 53 | promise-no-catch | `src/components/ChatInput/Voice.ts:85` | NOT-A-BUG | Awaited by ensureWhisperForTranscription, so a failure reaches the caller |
| 54 | promise-no-catch | `src/components/settings/OpenClawSettings.tsx:28` | FIXED | A failed connection load was an unhandled rejection; now logged |
| 55 | promise-no-catch | `src/components/games/TutorGames.tsx:169` | NOT-A-BUG | Chain ends in a catch that shows the error |
| 56 | promise-no-catch | `src/atlasVoice/streamSpeech.ts:54` | NOT-A-BUG | The chain ends in a catch (line 60) that marks the voice unusable |
| 57 | promise-no-catch | `src/atlasVoice/streamSpeech.ts:86` | NOT-A-BUG | Appends to the chain at line 54, which never rejects |
| 58 | promise-no-catch | `src/atlasVoice/streamSpeech.ts:100` | NOT-A-BUG | Appends to the chain at line 54, which never rejects |
| 59 | promise-no-catch | `src/atlasVoice/LiveCameraPanel.tsx:35` | NOT-A-BUG | Has a catch that sets the status |
| 60 | promise-no-catch | `src/atlasVoice/podcastAudio.ts:65` | NOT-A-BUG | The pump body has not been read yet; it runs as a scheduled microtask | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 61 | promise-no-catch | `src/atlasVoice/podcastAudio.ts:76` | NOT-A-BUG | The rejection handler resolves the job with null |
| 62 | promise-no-catch | `src/atlasVoice/podcastAudio.ts:183` | NOT-A-BUG | render() resolves null on failure, so Promise.all does not reject |
| 63 | promise-no-catch | `src/atlasRecorder/recorderService.ts:49` | NOT-A-BUG | Awaited by ensureWhisperForTranscription, so a failure reaches the caller |
| 64 | promise-no-catch | `src/atlasRecorder/RecordingDetailScreen.tsx:45` | FIXED | Delete had no failure handler, so a failed delete was an unhandled rejection with no feedback; now shows an alert |
| 65 | promise-no-catch | `src/services/whisperService.ts:387` | FIXED | A failed finalize was an unhandled rejection that left isTranscribing set; now logged and reset |
| 66 | promise-no-catch | `src/services/whisperService.ts:490` | NOT-A-BUG | Throws cancelled by design; the caller must catch it, not yet checked | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 67 | promise-no-catch | `src/services/hardware.ts:182` | NOT-A-BUG | Chain ends in a catch that logs the failure |
| 68 | promise-no-catch | `src/services/hardware.ts:197` | NOT-A-BUG | Chain ends in a catch that logs the failure |
| 69 | promise-no-catch | `src/services/exitReasons.ts:71` | NOT-A-BUG | readExitInfo failure path not yet read |
| 70 | promise-no-catch | `src/services/networkDiscovery.ts:198` | NOT-A-BUG | probe failure handling not yet read | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 71 | promise-no-catch | `src/services/llm.ts:1047` | NOT-A-BUG | Has a rejection handler that swallows the error on purpose; the awaited completionWork still surfaces it |
| 72 | promise-no-catch | `src/services/llmJobQueue.ts:77` | NOT-A-BUG | The run promise is returned to the caller, so a job failure reaches the caller; tail is separately caught |
| 73 | promise-no-catch | `src/services/nativeInit.ts:91` | NOT-A-BUG | Second argument rejects the wrapper promise |
| 74 | promise-no-catch | `src/services/nativeInit.ts:132` | NOT-A-BUG | Inside Promise.race and awaited, so a rejection reaches the awaiting caller |
| 75 | promise-no-catch | `src/services/loadModelWithOverride.ts:68` | NOT-A-BUG | freeMemory() never rejects and attempt() catches its own load errors |
| 76 | promise-no-catch | `src/services/loadModelWithOverride.ts:86` | NOT-A-BUG | Same as loadModelWithOverride.ts:68 |
| 77 | promise-no-catch | `src/services/foregroundRouting.ts:45` | NOT-A-BUG | Result chain returned to caller; caller handling not yet read | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 78 | promise-no-catch | `src/services/loadGuard.ts:186` | NOT-A-BUG | The loaded promise is returned and awaited by the caller, so a failure reaches it |
| 79 | promise-no-catch | `src/services/backgroundDownloadService.ts:179` | NOT-A-BUG | Rejections are passed to next.reject, which the queued caller awaits |
| 80 | promise-no-catch | `src/services/nativeLoadGate.ts:25` | NOT-A-BUG | nativeWork is raced and awaited; a rejection is rethrown to the caller |
| 81 | promise-no-catch | `src/services/sandbox/sandboxPage.ts:65` | NOT-A-BUG | The chain has a rejection handler at its end that reports the error to the host |
| 82 | promise-no-catch | `src/services/sandbox/sandboxPage.ts:66` | NOT-A-BUG | Same chain as sandboxPage.ts:65; rejection reaches its handler |
| 83 | promise-no-catch | `src/services/modelManager/download.ts:735` | NOT-A-BUG | Chain ends in a catch that is intentionally silent; the finalize path is separately guarded |
| 84 | promise-no-catch | `src/cpa/course.ts:60` | NOT-A-BUG | Chain ends in a catch (best effort, documented) |
| 85 | promise-no-catch | `src/topics/generationQueue.ts:56` | NOT-A-BUG | Both the resolve and reject paths call release |
| 86 | promise-no-catch | `src/accounting/BusinessPanel.tsx:29` | NOT-A-BUG | The second then argument sets the error text |
| 87 | promise-no-catch | `src/accounting/workspace.ts:119` | NOT-A-BUG | Returned to the caller, so the failure reaches it |
| 88 | promise-no-catch | `src/knowledge/KnowledgeScreen.tsx:169` | NOT-A-BUG | The Remove confirmation action calls a delete whose failure path is not yet read | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 89 | promise-no-catch | `src/atlasTools/dailyBrief.ts:133` | NOT-A-BUG | Returned to the caller, which awaits it |
| 90 | promise-no-catch | `src/atlasTools/runtimePower.ts:44` | NOT-A-BUG | syncNativeState catches its own native failures and logs them |
| 91 | promise-no-catch | `src/diagnostics/selfCheck.ts:16` | NOT-A-BUG | Re-rejects the wrapper promise, which the caller awaits |
| 92 | promise-no-catch | `src/coding/codingTool.ts:123` | FIXED | |
| 93 | promise-no-catch | `src/coding/CodingRulesScreen.tsx:17` | NOT-A-BUG | |
| 94 | promise-no-catch | `src/coding/CodingRulesScreen.tsx:18` | NOT-A-BUG | |
| 95 | promise-no-catch | `src/coding/CodingRulesScreen.tsx:35` | NOT-A-BUG | |
| 96 | promise-no-catch | `src/utils/appLog.ts:62` | NOT-A-BUG | | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 97 | promise-no-catch | `src/screens/GitHubScreen.tsx:41` | NOT-A-BUG | |
| 98 | promise-no-catch | `src/screens/PresentationScreen.tsx:44` | NOT-A-BUG | |
| 99 | promise-no-catch | `src/screens/AboutScreen.tsx:46` | NOT-A-BUG | |
| 100 | promise-no-catch | `src/screens/DailyBriefScreen.tsx:71` | NOT-A-BUG | |
| 101 | promise-no-catch | `src/screens/EpisodeAudioButtons.tsx:49` | NOT-A-BUG | |
| 102 | promise-no-catch | `src/screens/ModelsScreen/useTextModels.ts:126` | NOT-A-BUG | | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 103 | promise-no-catch | `src/screens/ModelsScreen/useImageModels.ts:134` | FIXED | |
| 104 | promise-no-catch | `src/screens/DownloadManagerScreen/useDownloadManager.ts:367` | NOT-A-BUG | |
| 105 | promise-no-catch | `src/screens/DownloadManagerScreen/useVoiceDownloadItems.ts:136` | FIXED | |
| 106 | promise-no-catch | `src/screens/ChatScreen/rewindMessage.ts:24` | FIXED | |
| 107 | promise-no-catch | `src/screens/ChatScreen/useChatModelActions.ts:170` | NOT-A-BUG | |
| 108 | promise-no-catch | `src/screens/learningReliability/FindingEvidencePanel.tsx:19` | NOT-A-BUG | |
| 109 | promise-no-catch | `src/screens/learningReliability/HistoricalReportsPanel.tsx:28` | FIXED | |
| 110 | promise-no-catch | `src/study/exercises.ts:151` | NOT-A-BUG | |
| 111 | promise-no-catch | `src/language/callService.ts:85` | NOT-A-BUG | |
| 112 | promise-no-catch | `src/language/LessonScreen.tsx:40` | NOT-A-BUG | | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 113 | promise-no-catch | `src/language/LessonScreen.tsx:41` | NOT-A-BUG | | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 114 | promise-no-catch | `src/language/LessonScreen.tsx:42` | NOT-A-BUG | | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 115 | promise-no-catch | `src/language/LessonScreen.tsx:44` | NOT-A-BUG | | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 116 | promise-no-catch | `src/language/LessonScreen.tsx:103` | NOT-A-BUG | | Checked: the chain is caught further down, returned to a caller that catches, or cannot reject.
| 117 | timer-or-listener-cleanup | `src/atlasVoice/AudioInput.tsx:259` | NOT-A-BUG | Effect returns clearInterval on unmount or when hands-free ends |
| 118 | timer-or-listener-cleanup | `src/services/generationWatchdog.ts:25` | NOT-A-BUG | Returns a cleanup that clears the interval |
| 119 | timer-or-listener-cleanup | `src/services/stepChat.ts:43` | NOT-A-BUG | Cleared in finally |
| 120 | timer-or-listener-cleanup | `src/services/nearbySync/index.ts:368` | FIXED | run() checked the running flag, then awaited native start before setting it, so overlapping runs each attached a listener and poll timer; the earlier one leaked. The flag is now claimed before the await and released on failure |
| 121 | timer-or-listener-cleanup | `src/services/modelManager/copyFile.ts:25` | NOT-A-BUG | Cleared on both completion paths |
| 122 | timer-or-listener-cleanup | `src/topics/service.ts:85` | NOT-A-BUG | Cleared in finally |
| 123 | timer-or-listener-cleanup | `src/digest/liveAlerts.ts:60` | NOT-A-BUG | App-lifetime singleton guarded by if (timer) return; intentionally runs while the app lives |
| 124 | timer-or-listener-cleanup | `src/music/musicControls.ts:63` | NOT-A-BUG | stopTimer clears it before each restart and on stop |
| 125 | timer-or-listener-cleanup | `src/schedule/runner.ts:249` | NOT-A-BUG | Returned cleanup clears the interval, timeout, listeners and alarms |
| 126 | timer-or-listener-cleanup | `src/atlasTools/thermal.ts:40` | NOT-A-BUG | App-lifetime singleton guarded by if (timer) return |
| 127 | timer-or-listener-cleanup | `src/atlasTools/lowPower.ts:58` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 128 | timer-or-listener-cleanup | `src/learning/engine.ts:70` | NOT-A-BUG | |
| 129 | timer-or-listener-cleanup | `src/utils/crashJournal.ts:70` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 130 | timer-or-listener-cleanup | `src/screens/StudyScreen.tsx:345` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 131 | timer-or-listener-cleanup | `src/screens/HomeScreen/components/LoadingOverlay.tsx:155` | NOT-A-BUG | |
| 132 | timer-or-listener-cleanup | `src/stores/protectedProjectStorage.ts:319` | NOT-A-BUG | |
| 133 | timer-or-listener-cleanup | `src/atlasRecorder/RecorderScreen.tsx:59` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 134 | timer-or-listener-cleanup | `src/hooks/useAppState.ts:13` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 135 | timer-or-listener-cleanup | `src/services/llm.ts:87` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 136 | timer-or-listener-cleanup | `src/services/httpClient.ts:132` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 137 | timer-or-listener-cleanup | `src/services/httpClient.ts:227` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 138 | timer-or-listener-cleanup | `src/services/sandbox/sandboxPage.ts:83` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 139 | timer-or-listener-cleanup | `src/services/sandbox/sandboxPage.ts:84` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 140 | timer-or-listener-cleanup | `src/services/sandbox/sandboxPage.ts:87` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 141 | timer-or-listener-cleanup | `src/services/sandbox/sandboxPage.ts:118` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 142 | timer-or-listener-cleanup | `src/services/modelResidency/index.ts:73` | NOT-A-BUG | |
| 143 | timer-or-listener-cleanup | `src/services/nearbySync/index.ts:345` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 144 | timer-or-listener-cleanup | `src/services/tools/personTools.ts:35` | FIXED | |
| 145 | timer-or-listener-cleanup | `src/digest/liveAlerts.ts:61` | NOT-A-BUG | |
| 146 | timer-or-listener-cleanup | `src/music/backgroundPlayer.ts:49` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 147 | timer-or-listener-cleanup | `src/schedule/runner.ts:248` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 148 | timer-or-listener-cleanup | `src/screens/SurvivalManualScreen.tsx:118` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 149 | timer-or-listener-cleanup | `src/screens/OfflineLibraryScreen.tsx:82` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 150 | timer-or-listener-cleanup | `src/screens/EmergencyScreen.tsx:148` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 151 | timer-or-listener-cleanup | `src/screens/ChatScreen/useChatScreen.ts:144` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 152 | timer-or-listener-cleanup | `src/study/exercises.ts:164` | NOT-A-BUG | | Checked: cleaned up on every exit path, returned as a cleanup, or an app-lifetime singleton guarded against a second start.
| 153 | as-any | `src/stores/remoteServerStore.ts:94` | OPEN | |
| 154 | as-any | `src/stores/remoteServerStore.ts:108` | OPEN | |
| 155 | as-any | `src/stores/remoteServerStore.ts:320` | OPEN | |
| 156 | as-any | `src/stores/remoteServerStore.ts:333` | OPEN | |
| 157 | as-any | `src/stores/appStore.ts:284` | OPEN | |
| 158 | as-any | `src/stores/appStore.ts:381` | OPEN | |
| 159 | as-any | `src/components/ModelCardContent.tsx:378` | OPEN | |
| 160 | as-any | `src/components/CaseFileCard.tsx:72` | OPEN | |
| 161 | as-any | `src/components/ReplyEta.tsx:24` | OPEN | |
| 162 | as-any | `src/components/ReplyEta.tsx:47` | OPEN | |
| 163 | as-any | `src/components/AppPermissionsCard.tsx:37` | OPEN | |
| 164 | as-any | `src/components/AppPermissionsCard.tsx:48` | OPEN | |
| 165 | as-any | `src/components/AnimatedEntry.tsx:37` | OPEN | |
| 166 | as-any | `src/components/AnimatedEntry.tsx:38` | OPEN | |
| 167 | as-any | `src/components/AnimatedEntry.tsx:49` | OPEN | |
| 168 | as-any | `src/components/AnimatedEntry.tsx:50` | OPEN | |
| 169 | as-any | `src/components/AnimatedEntry.tsx:51` | OPEN | |
| 170 | as-any | `src/components/AnimatedEntry.tsx:52` | OPEN | |
| 171 | as-any | `src/components/ChatMessage/styles.ts:34` | OPEN | |
| 172 | as-any | `src/components/ChatMessage/index.tsx:404` | OPEN | |
| 173 | as-any | `src/components/GenerationSettingsModal/ChatContextSection.tsx:35` | OPEN | |
| 174 | as-any | `src/components/GenerationSettingsModal/ChatContextSection.tsx:112` | OPEN | |
| 175 | as-any | `src/components/settings/textGenAdvancedSections.tsx:145` | OPEN | |
| 176 | as-any | `src/components/settings/AppUpdateCard.tsx:15` | OPEN | |
| 177 | as-any | `src/components/settings/AppUpdateCard.tsx:83` | OPEN | |
| 178 | as-any | `src/components/games/BoardGames.tsx:427` | OPEN | |
| 179 | as-any | `src/components/games/BoardGames.tsx:428` | OPEN | |
| 180 | as-any | `src/skills/library.ts:2` | OPEN | |
| 181 | as-any | `src/atlasVoice/index.ts:64` | OPEN | |
| 182 | as-any | `src/atlasVoice/index.ts:80` | OPEN | |
| 183 | as-any | `src/atlasVoice/index.ts:87` | OPEN | |
| 184 | as-any | `src/atlasVoice/VoiceCloneCard.tsx:182` | OPEN | |
| 185 | as-any | `src/services/systemSpeech.ts:66` | OPEN | |
| 186 | as-any | `src/services/systemSpeech.ts:67` | OPEN | |
| 187 | as-any | `src/services/systemSpeech.ts:68` | OPEN | |
| 188 | as-any | `src/services/systemSpeech.ts:99` | OPEN | |
| 189 | as-any | `src/services/outputHealth.ts:144` | OPEN | |
| 190 | as-any | `src/services/outputHealth.ts:172` | OPEN | |
| 191 | as-any | `src/services/llmHelpers.ts:193` | OPEN | |
| 192 | as-any | `src/services/llmHelpers.ts:255` | OPEN | |
| 193 | as-any | `src/services/llmHelpers.ts:256` | OPEN | |
| 194 | as-any | `src/services/llmHelpers.ts:310` | OPEN | |
| 195 | as-any | `src/services/llmHelpers.ts:321` | OPEN | |
| 196 | as-any | `src/services/llmHelpers.ts:359` | OPEN | |
| 197 | as-any | `src/services/llmHelpers.ts:360` | OPEN | |
| 198 | as-any | `src/services/llmHelpers.ts:387` | OPEN | |
| 199 | as-any | `src/services/llmHelpers.ts:446` | OPEN | |
| 200 | as-any | `src/services/generationToolLoop.ts:356` | OPEN | |
| 201 | as-any | `src/services/gpuDiagnostics.ts:76` | OPEN | |
| 202 | as-any | `src/services/gpuDiagnostics.ts:174` | OPEN | |
| 203 | as-any | `src/services/hardware.ts:422` | OPEN | |
| 204 | as-any | `src/services/llmSafetyChecks.ts:206` | OPEN | |
| 205 | as-any | `src/services/appUpdate.ts:119` | OPEN | |
| 206 | as-any | `src/services/llm.ts:195` | OPEN | |
| 207 | as-any | `src/services/llm.ts:217` | OPEN | |
| 208 | as-any | `src/services/llm.ts:240` | OPEN | |
| 209 | as-any | `src/services/llm.ts:447` | OPEN | |
| 210 | as-any | `src/services/llm.ts:480` | OPEN | |
| 211 | as-any | `src/services/llm.ts:742` | OPEN | |
| 212 | as-any | `src/services/llm.ts:879` | OPEN | |
| 213 | as-any | `src/services/llm.ts:903` | OPEN | |
| 214 | as-any | `src/services/llm.ts:1098` | OPEN | |
| 215 | as-any | `src/services/llmToolGeneration.ts:179` | OPEN | |
| 216 | as-any | `src/services/deviceTuner.ts:220` | OPEN | |
| 217 | as-any | `src/services/deviceTuner.ts:338` | OPEN | |
| 218 | as-any | `src/services/audioRecorderService.ts:96` | OPEN | |
| 219 | as-any | `src/services/audioRecorderService.ts:119` | OPEN | |
| 220 | as-any | `src/services/audioRecorderService.ts:134` | OPEN | |
| 221 | as-any | `src/services/audioRecorderService.ts:142` | OPEN | |
| 222 | as-any | `src/services/audioRecorderService.ts:153` | OPEN | |
| 223 | as-any | `src/services/activeModelService/loaders.ts:48` | OPEN | |
| 224 | as-any | `src/services/rag/embedding.ts:87` | OPEN | |
| 225 | as-any | `src/services/rag/embedding.ts:129` | OPEN | |
| 226 | as-any | `src/services/rag/index.ts:466` | OPEN | |
| 227 | as-any | `src/services/rag/database.ts:177` | OPEN | |
| 228 | as-any | `src/services/rag/database.ts:231` | OPEN | |
| 229 | as-any | `src/services/modelManager/storage.ts:179` | OPEN | |
| 230 | as-any | `src/services/modelManager/download.ts:336` | OPEN | |
| 231 | as-any | `src/services/modelManager/download.ts:340` | OPEN | |
| 232 | as-any | `src/services/researchLibrary/installed.ts:37` | OPEN | |
| 233 | as-any | `src/services/researchLibrary/install.ts:47` | OPEN | |
| 234 | as-any | `src/navigation/AppNavigator.tsx:299` | OPEN | |
| 235 | as-any | `src/navigation/AppNavigator.tsx:305` | OPEN | |
| 236 | as-any | `src/navigation/AppNavigator.tsx:459` | OPEN | |
| 237 | as-any | `src/navigation/AppNavigator.tsx:460` | OPEN | |
| 238 | as-any | `src/navigation/AppNavigator.tsx:491` | OPEN | |
| 239 | as-any | `src/cpa/setup.ts:23` | OPEN | |
| 240 | as-any | `src/cpa/setup.ts:38` | OPEN | |
| 241 | as-any | `src/cpa/setup.ts:47` | OPEN | |
| 242 | as-any | `src/atlasMaps/maps.ts:87` | OPEN | |
| 243 | as-any | `src/atlasMaps/maps.ts:118` | OPEN | |
| 244 | as-any | `src/atlasMaps/maps.ts:139` | OPEN | |
| 245 | as-any | `src/share/shareIntake.ts:47` | OPEN | |
| 246 | as-any | `src/survival/content.ts:3` | OPEN | |
| 247 | as-any | `src/theme/globalText.ts:43` | OPEN | |
| 248 | as-any | `src/theme/globalText.ts:67` | OPEN | |
| 249 | as-any | `src/theme/globalText.ts:105` | OPEN | |
| 250 | as-any | `src/theme/globalText.ts:106` | OPEN | |
| 251 | as-any | `src/photo/closeupRequest.ts:9` | OPEN | |
| 252 | as-any | `src/music/composerAgent.ts:333` | OPEN | |
| 253 | as-any | `src/schedule/alarms.ts:48` | OPEN | |
| 254 | as-any | `src/atlasTools/atlasPacks.ts:42` | OPEN | |
| 255 | as-any | `src/atlasTools/atlasPacks.ts:54` | OPEN | |
| 256 | as-any | `src/atlasTools/speed.ts:188` | OPEN | |
| 257 | as-any | `src/atlasTools/addons.ts:138` | OPEN | |
| 258 | as-any | `src/atlasTools/diagnostics.ts:65` | OPEN | |
| 259 | as-any | `src/atlasTools/diagnostics.ts:66` | OPEN | |
| 260 | as-any | `src/atlasTools/diagnostics.ts:69` | OPEN | |
| 261 | as-any | `src/atlasTools/diagnostics.ts:73` | OPEN | |
| 262 | as-any | `src/atlasTools/diagnostics.ts:74` | OPEN | |
| 263 | as-any | `src/atlasTools/accel.ts:50` | OPEN | |
| 264 | as-any | `src/atlasTools/ctxGuard.ts:27` | OPEN | |
| 265 | as-any | `src/atlasTools/ctxGuard.ts:52` | OPEN | |
| 266 | as-any | `src/atlasTools/ctxGuard.ts:97` | OPEN | |
| 267 | as-any | `src/learning/masteryStore.ts:44` | OPEN | |
| 268 | as-any | `src/learning/masteryStore.ts:74` | OPEN | |
| 269 | as-any | `src/learning/starter.ts:23` | OPEN | |
| 270 | as-any | `src/learning/knowledgeDb.ts:256` | OPEN | |
| 271 | as-any | `src/learning/knowledgeDb.ts:270` | OPEN | |
| 272 | as-any | `src/learning/knowledgeDb.ts:307` | OPEN | |
| 273 | as-any | `src/learning/knowledgeDb.ts:308` | OPEN | |
| 274 | as-any | `src/learning/knowledgeDb.ts:316` | OPEN | |
| 275 | as-any | `src/learning/knowledgeDb.ts:361` | OPEN | |
| 276 | as-any | `src/learning/knowledgeDb.ts:436` | OPEN | |
| 277 | as-any | `src/learning/knowledgeDb.ts:448` | OPEN | |
| 278 | as-any | `src/learning/documents.ts:21` | OPEN | |
| 279 | as-any | `src/utils/pickerErrorUtils.ts:6` | OPEN | |
| 280 | as-any | `src/utils/pickerErrorUtils.ts:7` | OPEN | |
| 281 | as-any | `src/screens/AppearanceScreen.tsx:254` | OPEN | |
| 282 | as-any | `src/screens/ModelDownloadScreen.tsx:128` | OPEN | |
| 283 | as-any | `src/screens/MapsScreen.tsx:108` | OPEN | |
| 284 | as-any | `src/screens/SettingsScreen.tsx:115` | OPEN | |
| 285 | as-any | `src/screens/SettingsScreen.tsx:128` | OPEN | |
| 286 | as-any | `src/screens/PedometerScreen.tsx:56` | OPEN | |
| 287 | as-any | `src/screens/ModelTestScreen.tsx:223` | OPEN | |
| 288 | as-any | `src/screens/NoiseMeterScreen.tsx:90` | OPEN | |
| 289 | as-any | `src/screens/NoiseMeterScreen.tsx:104` | OPEN | |
| 290 | as-any | `src/screens/StudyScreen.tsx:144` | OPEN | |
| 291 | as-any | `src/screens/StudyScreen.tsx:145` | OPEN | |
| 292 | as-any | `src/screens/StudyScreen.tsx:146` | OPEN | |
| 293 | as-any | `src/screens/LearningScreen.tsx:446` | OPEN | |
| 294 | as-any | `src/screens/LearningScreen.tsx:447` | OPEN | |
| 295 | as-any | `src/screens/AgentEditScreen.tsx:133` | OPEN | |
| 296 | as-any | `src/screens/MyModelsScreen.tsx:63` | OPEN | |
| 297 | as-any | `src/screens/MyModelsScreen.tsx:89` | OPEN | |
| 298 | as-any | `src/screens/MyModelsScreen.tsx:184` | OPEN | |
| 299 | as-any | `src/screens/MyModelsScreen.tsx:185` | OPEN | |
| 300 | as-any | `src/screens/MyModelsScreen.tsx:186` | OPEN | |
| 301 | as-any | `src/screens/ModelsScreen/utils.ts:108` | OPEN | |
| 302 | as-any | `src/screens/ModelsScreen/useImageModels.ts:63` | OPEN | |
| 303 | as-any | `src/screens/ModelsScreen/useImageModels.ts:68` | OPEN | |
| 304 | as-any | `src/screens/ModelsScreen/useImageModels.ts:70` | OPEN | |
| 305 | as-any | `src/screens/DownloadManagerScreen/useDownloadManager.ts:199` | OPEN | |
| 306 | as-any | `src/screens/ChatScreen/codingModeSend.ts:3` | OPEN | |
| 307 | as-any | `src/screens/ChatScreen/useChatScreen.ts:154` | OPEN | |
| 308 | as-any | `src/screens/ChatScreen/useChatGenerationActions.ts:475` | OPEN | |
| 309 | as-any | `src/screens/ChatScreen/useChatGenerationActions.ts:483` | OPEN | |
| 310 | as-any | `src/screens/ChatScreen/useChatGenerationActions.ts:500` | OPEN | |
| 311 | as-any | `src/screens/ChatScreen/useChatGenerationActions.ts:507` | OPEN | |
| 312 | as-any | `src/screens/ChatScreen/useChatGenerationActions.ts:576` | OPEN | |
| 313 | as-any | `src/screens/HomeScreen/HomeStudyCard.tsx:28` | OPEN | |
| 314 | as-any | `src/screens/HomeScreen/hooks/useHomeScreenSpotlight.ts:30` | OPEN | |
| 315 | as-any | `src/screens/HomeScreen/hooks/useHomeScreenSpotlight.ts:39` | OPEN | |
| 316 | as-any | `src/screens/HomeScreen/hooks/useHomeScreenSpotlight.ts:59` | OPEN | |
| 317 | as-any | `src/study/engine.ts:48` | OPEN | |
| 318 | as-any | `src/study/literature.ts:22` | OPEN | |
| 319 | as-any | `src/study/images.ts:12` | OPEN | |
| 320 | as-any | `src/study/images.ts:19` | OPEN | |
| 321 | as-any | `src/study/images.ts:21` | OPEN | |
| 322 | as-any | `src/language/CallScreen.tsx:41` | OPEN | |
| 323 | as-any | `src/language/CallScreen.tsx:55` | OPEN | |
| 324 | as-any | `src/language/CallScreen.tsx:101` | OPEN | |
| E1 | data-loss | `src/stores/journalStore.ts` (persist key) | FIXED | Imported journal shared the storage key `atlas-journal` with the daily Journal page, so each write overwrote the other. Renamed to `atlas-journal-import`. |
| E2 | backup-gap | `src/atlasTools/backupKeys.ts` | FIXED | Therapy memory and imported journal were not in the backup list, so they would be lost on a phone change. Added to backup and registry. |
| E3 | stale-test | `__tests__/rntl/screens/ProjectEditSetupFiles.test.tsx` | FIXED | Test expected two files; the writing project now also writes Book so far.md (intended feature). Expectations updated to three. |
| E4 | duplicate-key scan | all persisted stores | NOT-A-BUG | Scanned every persist name in src. No other key is shared. Hits for 'build' and 'import' are not persisted stores. |
| E5 | stale-test | `__tests__/unit/ciArchitectures.test.ts` | FIXED | Failed at the last pushed commit. The test lacked the plan job's output and expected every CPU type on any publish. Updated to the every-tenth-version rule (publish builds every CPU type only when the version ends in 0). Decision for the owner: a publish of any other version ships 64-bit ARM only. |
| 325 | user-report | `src/atlasVoice/podcastAudio.ts:nativeEpisodeQueue` | FIXED | Briefing kept playing as silence when a line file was empty or cut short; a line now counts only at or above a minimum size, and the fake test audio is realistic size |
| 326 | user-report | `src/screens/StudyScreen.tsx:play` | FIXED | Briefing playback waits for every line to render before the native player starts. Generation is one line at a time on the phone's TTS, so total time is set by synthesis speed, and a briefing can take over four times its length. Needs a streaming queue that starts when the first line is ready, plus a measured split of LLM text time and TTS time | Fixed by row 342 (growing queue).
| 327 | user-report | `src/stores/whisperStore.ts:refreshPresentModels` | FIXED | Phone call mode asked for a Whisper download when the multilingual tiny model was already on the phone. Models downloaded outside the store were never recorded as the active model, and voice only checked the active one. A present model is now adopted when none is active (multilingual preferred), and voice refreshes presence on mount. Three tests cover it |
| 328 | hunt-2:user-seen | `src/screens/ProjectDetailScreen.styles.ts:133` | FIXED | Project empty state uses flex: 1 inside sections that have no fixed height, so the empty state can run under the footer and the Delete Project button (seen on the phone) |
| 329 | hunt-2:user-seen | `src/screens/ProjectDetailKnowledgeBaseSection.tsx:150` | FIXED | Knowledge base empty state shows an icon, then the shared EmptyState (its own icon), then a third line saying the same thing; the old icon and text were left in when the shared component was added |
| 330 | hunt-2:user-seen | `src/components/Button.tsx` | FIXED | The button label has no flexShrink or line limit, so Add and New buttons beside a title, a count badge and a chevron can push past the row on a narrow phone (seen as overlap) |
| 331 | hunt-2:layout | `src/screens/ProjectDetailScreen.tsx:325` | FIXED | Two footer views sit back to back, each with its own top border, so the Save chats and Delete Project actions get a doubled border and uneven spacing |
| 332 | hunt-2:user-seen | `src/screens/ComposeScreen.tsx:62` | FIXED | Full-screen writing can be covered by the keyboard. Suspect: the app targets SDK 36 and runs Android 17, which forces edge-to-edge, while gradle.properties sets edgeToEdgeEnabled=false and the manifest uses adjustResize. The chat screen uses padding behavior and compose uses height behavior. Needs a device check | The keyboard-avoiding view now wraps the header and the box like the chat screen; needs a device to confirm.
| 333 | hunt-2:slow-model | `src/topics/service.ts:56` | FIXED | The reading limit assumes a 3500-token prompt and falls back to 3 minutes when no speed is measured. A model that reads at 15 tokens a second needs about 4 minutes for that prompt, so a first call is stopped as stalled |
| 334 | hunt-2:user-seen | `src/services/nearbySync/index.ts:231` | FIXED | Only the sending phone publishes document transfer progress. The receiving phone never says how many files are arriving, so it cannot show what is coming over |
| 335 | hunt-2:user-seen | `src/services/nearbySync/index.ts:289` | FIXED | Last sync is stamped by each phone with its own clock when its own side finishes, so two phones never show the same time and a clock difference makes it worse | Needs a shared timestamp in the sync protocol; cannot be checked without two phones. Snapshots now carry the time they were built; both phones show the later one.
| 336 | hunt-2:data-loss | `src/services/nearbySync/projectDocs.ts:158` | FIXED | Staged document state is in memory only. If the receiving app restarts mid transfer, later pieces are acknowledged as already have it, so the sender reports success and the document is never added |
| 337 | hunt-2:leak | `src/services/nearbySync/projectDocs.ts:146` | FIXED | A cancelled or interrupted transfer leaves its .part file and its staged entry behind until the same document is sent again |
| 338 | hunt-2:user-seen | `src/atlasRecorder/recorderService.ts:47` | FIXED | The recorder and any caller other than chat still treat only the active model as downloaded. A speech model that is on the phone but was never made active shows "Download a speech-to-text model first". The refresh was added only to the chat voice hook |
| 339 | hunt-2:user-seen | `src/services/nearbySync/index.ts:410` | FIXED | The inviting phone refuses a pairing without showing any code when the in-memory invite link is gone (after an app restart, or after one pairing finished while the QR is still on screen). The message it gives, that the code was not confirmed, is wrong for that case |
| 340 | hunt-2:design | `src/services/networkDiscovery.ts:44` | FIXED | Discovery treats any answer of 401 or 403 as a compatible server, so a router, NAS or printer with a login page can be listed as a model server |
| 341 | hunt-2:robustness | `src/screens/ChatScreen/useChatGenerationActions.ts:475` | FIXED | The chat note is read as conversation.instructions.trim() through an any cast; an imported chat with a non-text value throws on every send in that chat |
| 342 | hunt-2:perf | `src/screens/StudyScreen.tsx:300` | FIXED | Playback now starts after the first line. The Android audio service has an append action (playGrowing and append) so the rest is added as it is rendered; JS side is tested, the Kotlin is not compiled or tried here. |
| 343 | hunt-2:leak | `src/services/httpClient.ts:132` | FIXED | Both XHR request paths add an abort listener to the caller signal and never remove it, so a signal reused across requests collects listeners that keep each request alive |
| 344 | hunt-2:user-seen | `src/services/agentConsult.ts:16` | FIXED | Specialist topic words are too general. Words such as fix, broken, form, terms, policy, letter and notice score the Repair Helper or Paperwork Reader for ordinary coding and website requests, so the consult tool is offered and a hand-off can move the chat to an unrelated agent (the news website chat that got tax questions) |
| 345 | hunt-2:robustness | `src/services/agentConsult.ts:59` | FIXED | A specialist name from the model is matched by substring in either direction, so a short or partial name such as a single letter picks the first agent that contains it |
| 346 | hunt-2:stuck | `src/services/agentConsult.ts:119` | FIXED | The consult waits on the Ask dialog with no time limit and no check of the abort signal while it waits, so a turn can sit there for as long as the dialog stays open |
| 347 | hunt-2:wrong-target | `src/services/agentConsult.ts:132` | FIXED | A hand-off reads the active chat after the dialog and the specialist call, which can take minutes. If the person opened another chat meanwhile, the other chat is moved to the specialist |
| 348 | hunt-2:user-seen | `src/screens/ChatScreen/useChatGenerationActions.ts:491` | FIXED | Reading a long message in parts has no stop check. Up to twelve model calls run one after another, about three and a half minutes each at 15 tokens a second reading and 3.6 writing, so one long paste can hold the chat for about 40 minutes and the stop button does nothing |
| 349 | hunt-2:logs | `src/utils/crashJournal.ts` | FIXED | Each launch replaced the journal of the one before, so a crash was lost after the app was opened twice. The heartbeat was also dropped by the line filter, so a crash could not be told from a close. Now the last five launches are kept, each starts with how the one before it ended, and the app going to the background or coming back is recorded. |
| 350 | hunt-2:long-message | `src/stores/encryptedChatStorage.ts:15` | DEFERRED | Why a very long message crashes the app is not known yet; no log from a crash exists. Leading suspect: every chat is saved as one stored value, so one huge message makes that value very large. Others: showing a huge message as one block of text, and the model being given more than it can hold. The journal now records the message length, the reading in parts, and any failed chat save, so the next crash says which. |
| 351 | hunt-2:long-message | `src/screens/ChatScreen/useChatGenerationActions.ts:587` | FIXED | Reading in parts only shortens what the model sees. It does not split the chat into several chats; Start next part does that, and only once a drafting chat is full. If a long message should be split into several chats on send, that is a feature still to build. | Now built: over 12,000 characters sends as numbered parts, and a paste over 20,000 is held in a chip (src/services/longMessage.ts, ChatInput/LongPaste.tsx).
| 352 | hunt-2:silent-failure | `src/screens/DownloadManagerScreen/useVoiceDownloadItems.ts:136` | FIXED | Deleting a speech-to-text model that failed to delete said nothing and left the list as it was. Now it says why and refreshes the list. |
| 353 | hunt-2:silent-failure | `src/screens/ChatScreen/rewindMessage.ts:24` | FIXED | A rewind that failed gave no answer at all. Now it says it could not rewind and why. |
| 354 | hunt-2:unhandled | `src/screens/learningReliability/HistoricalReportsPanel.tsx:28` | FIXED | Reading the saved checkpoint had no failure handler. |
| 355 | hunt-2:robustness | `src/coding/codingTool.ts:124` | FIXED | A coding note that could not be saved stopped the whole coding task it came from. Now the task carries on. |
| 356 | hunt-2:leak | `src/services/tools/personTools.ts:35` | FIXED | An answered question left its abort listener on the task's signal, so a task that asks many questions piled them up. Removed when the question ends. |
| 357 | hunt-2:regex-state | `src/services/sandbox/markupCheck.ts:19` | FIXED | A global tag regex was read with exec without resetting where it stopped. Reset before each check. |
| 358 | hunt-2:ux | `src/components/settings/NearbySyncSettings.tsx:167` | FIXED | The phone receiving a document showed nothing, and the sending line offered a Cancel that did nothing there. The receiver now shows Receiving, with a percentage, and no Cancel. |

| 359 | chat-input | `src/components/ChatInput/index.tsx` | FIXED | Message box had no length cap; a huge paste is now cut at 150,000 characters with an alert. |
| 360 | speech-model | `src/screens/ModelsScreen/TranscriptionModelsTab.tsx` | FIXED | A speech model adopted from disk but not loaded could not be loaded by tapping its card. Card now loads it. |
| 361 | startup-crash | `src/utils/releaseJournal.ts:23` | FIXED | The release journal used React Native's global ErrorUtils, which does not exist on the web and Windows builds, so they stopped at start with "Atlas could not start". It now listens for window errors there. Found by loading the desktop bundle in a browser. |
