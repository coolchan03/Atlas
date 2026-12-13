# Roadmap draft

Very rough. It says which version each feature goes in and where its code lives. Every slot in `docs/future/` is empty and unimported, so nothing here changes the app until it is built on purpose.

## Next Android release (finish what is open)
| Item | Where | State |
|---|---|---|
| News briefing speed | `src/atlasTools/dailyBrief.ts` | Needs a timing run on the phone |
| Sync start-time and file counts | `src/services/nearbySync` | Needs two devices |
| Sync never deletes | `src/services/nearbySync`, `src/trash` | Needs two devices |
| PIN pairing | `src/pairing` | Not built |
| Long-message crash | `src/utils/crashJournal.ts` | Needs a device check |
| Large ternary models | `src/services/llmSafetyChecks.ts` | Memory gate fixed, load untested |
| Bank statement skill | `src/skills/library.ts` | Untested on a real statement |

## Android, next version after that
| Feature | Slot |
|---|---|
| Document editing (Word, Excel, PowerPoint, PDF) | `docs/future/document-editing.md`. Word, Excel and PowerPoint edits done as copies; PDF form filling remains. |
| Watchers (earnings, competitors) | `docs/future/watchers.md`. Done: earnings and competitor ideas with was-X-now-Y prompts. A single list of everything watched remains. |
| Personal CRM | `docs/future/crm.md`. First draft done: store, tool, People screen. |
| Text adventure and game master | `docs/future/game-master.md`. First draft done: hidden Game Master agent with dice. |
| Overnight mini-app prototypes | `docs/future/mini-app-prototypes.md`. `build_mini_app` done; the overnight step remains. |
| Default assistant with circle-to-search style screen select | Not started. Needs a small fast vision model. |

## Windows, first release
| Feature | Slot |
|---|---|
| Coding agent on a chosen folder | `docs/future/coding-agent.md`. Work folder, file tools in it and the path boundary are done. |
| Machine control with permission modes | `docs/future/machine-control.md`. Shell modes done; screenshot and click remain. |
| Database browser | `docs/future/database-browser.md`. Done except write access. |
| Local SearXNG search | `docs/future/searxng.md`. The app already merges several engines and takes a SearXNG server address; a bundled local server remains. |
| Large-screen layout | `docs/WINDOWS_LARGE_SCREEN_UI.md`. Chat list on the left is done; panes, menus and tabs remain. |
| Pain-point mining | `docs/future/pain-point-mining.md`. Skill done. |
| YouTube and Vercel tools | `docs/future/youtube-vercel.md`. YouTube transcript done; Vercel status needs a token. |

## Web
A trimmed version of the Android app. Anything that needs the file system, the shell or the microphone stays out.

## Parked
- Stock analysis page. Waits for the stock agent.
- Google Voice. Waits for a Google API.
- Learning from conversation feedback (weight training). Removed.

## How a slot becomes a feature
1. Write the code in `src/` (or `desktop/lib/` for Windows) with one rendered test.
2. Wire it to a screen, a tool or a task, so the app uses it.
3. Delete the slot file and move the row above into the finished list.
