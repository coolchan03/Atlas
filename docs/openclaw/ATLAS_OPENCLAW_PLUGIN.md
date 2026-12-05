# Atlas as an OpenClaw plugin

Status: plan. No code yet.

## Direction

OpenClaw is the host. Atlas adds a theme and a set of tools to it. The Atlas Windows app stays a full app; OpenClaw is an optional extra that is installed and started from it.

## Shape

- **Theme.** An Atlas theme in an OpenClaw plugin manifest (brutalist, Menlo mono, emerald accent), listed in the Appearance catalog.
- **MCP server.** A plugin that ships an MCP server with tools backed by Atlas. Tools are grouped by domain, not by screen.
- **Bridge.** Atlas's data lives inside the Windows app, not in Node. The Electron main process exposes a local API on `127.0.0.1` only, with a token that is generated per install. The MCP server calls that API. Nothing else listens.
- **Shared logic.** Pure logic (course rules, schedule timing, the overnight plan model, the trip word parser) moves into a package that both the app and the plugin import.

## Principles

1. Tools expose capabilities, not screens. The 88 routes are mapped to domains below; no tool is named after a screen.
2. Each domain declares a risk tier. The tier decides whether OpenClaw should ask before the tool runs.
3. The Atlas bridge checks every call against the tier, whatever OpenClaw's own approval settings say. Our rule is the floor.
4. Read tools ship first. Write tools follow once the read path is tested.
5. Mobile is unchanged. Android and iOS keep their own screens. Shared logic is the only shared layer.

## Risk tiers

| Tier | Meaning | Examples |
| --- | --- | --- |
| read | Reads Atlas data, changes nothing | search a library, read a course, read the journal |
| write | Creates or edits Atlas data | write a topic, add a journal entry, schedule a task |
| device | Uses a sensor, microphone, camera or the network on this PC | recorder, call, sensors, maps location |
| system | Acts outside Atlas (files, processes, settings) | not planned for the first release |

`system` tools are out of scope until a separate design says otherwise.

## Domains and the routes they cover

| Domain | Tier | Routes |
| --- | --- | --- |
| Library and documents | read | AskDocument, ProjectDocument, DocumentPreview, OfflineLibrary, Knowledge, KnowledgeBase, Search, Pins, ProjectDetail, ProjectChats, Artifacts |
| Chat and assistant | read, write | Chat, Roundtable, AssistantAccess, Share, AskNotes |
| Study and learning | read, write | Study, Topics, TopicBoard, TopicSquare, Lesson, Learning, LearningReliability, Practice, WordBook, WordSearch, Crossword, Listening, TeachBack, TeachList, CpaPrep, CpaExam, Rubric |
| Languages | read, write | Language, Phrases, Translator, VacationGame |
| Daily and planning | read, write | DailyBrief, BriefingPaper, Planner, Schedule, Trip, Trail, TimeCapsule, Journal |
| Long work and automation | read, write | LongRun, TaskCenter, Workflows, Tools, Skills, Onboarding |
| Voice and audio | device | Call, CallSetup, Recorder, RecordingDetail, ReadAloud, VoiceLab, Radio, MusicStudio, NoiseMeter |
| Media | device, write | PhotoStudio, ScoreEditor, Presentations |
| Maps and safety | device, read | Maps, Compass, Emergency, StormWatch, SurvivalManual, MetalDetector, Sensors, Pedometer, DrugReference, SelfCheck |
| Money and formulas | read | Currency, Formula |
| Home and navigation | read | Main, AtlasHub |
| Models and settings | read (write for settings) | ModelSettings, ModelDownload, MyModels, ModelTest, RemoteServers, Appearance, Backup, StorageSettings, SecuritySettings, BackgroundSettings, DeviceInfo |

The route list comes from `docs/ATLAS_ROUTE_MATRIX.md`. Every route must appear in one row above; a check script enforces it (see below).

## Phases

0. **Decisions and bridge contract.** Bridge API, token handling, plugin manifest, theme. Acceptance: OpenClaw loads the plugin and shows the Atlas theme on Windows.
1. **Read tools.** Library, study and languages (read). Tests run against the bridge with a fake data store.
2. **Write tools.** Study and daily/planning writes, with the bridge checking tiers.
3. **Device tools.** Voice, media, maps and sensors, each gated by the bridge.
4. **Settings and models.** Read first; settings writes last.

Each phase ends with a branch, tests and a published Windows build before the next one starts.

## Open risks

- Atlas data inside the Electron renderer must be reachable from the main process. This needs checking before phase 1; if it is not, the bridge has to read storage directly.
- Pure logic that imports React Native modules cannot move into the shared package as it is. Those parts stay in the app until split.
- OpenClaw requires Node 24.16 or newer on the user's machine. The installer has to handle it.
- OpenClaw plugins run code. Only plugins we write or review are installed.
- Verify OpenClaw's approval policy for tool calls before relying on it for `device` tools.
