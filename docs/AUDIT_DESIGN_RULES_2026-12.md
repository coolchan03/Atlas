# Design-rule audit, December 2026

Checked against the rules in `CLAUDE.md`: TYPOGRAPHY, COLORS and SPACING tokens, weights at 400 or below, Feather icons only, no emoji in UI text. Counted with grep on `main` at `origin/main`. Counts are starting points: some may sit inside token helpers and need a look before a fix.

## Summary

| Rule | Breaks found | Where |
|---|---|---|
| Weights above 400 | ~210 lines | Most in Maps, Study, My Models, Emergency, Survival Manual, Emergency Tools |
| Hardcoded font sizes | ~382 lines | Most in Maps, Study, My Models, Emergency Tools, Emergency, Games |
| Hardcoded hex colours | ~73 lines | Screens and components |
| Emoji in UI text | 6 sites | Listed below |
| Text symbols standing in for icons | ~15 sites | Listed below |
| Other icon libraries | 0 | None found |

## Emoji in UI text (must change)

| File | Line | Text |
|---|---|---|
| `src/components/AtlasEmergencyTools.tsx` | 299 | "🔊 Play again" |
| `src/components/games/TutorGames.tsx` | 266 | "🏠 {room}" |
| `src/components/games/BoardGames.tsx` | 421 | "streak {n} 🔥" |
| `src/screens/StudyScreen.tsx` | 160 | "🌐" and "📚" source labels |
| `src/screens/StudyScreen.tsx` | 742 | "🎙" podcast label |
| `src/components/RemoteServerModal/index.tsx` | 132 | "⚠️" warning |
| `src/components/AtlasTechTree.tsx` | 54 | "🔒" locked tech |

## Text symbols that should be Feather icons

✓ and ✗ and ★ and ✕ used as status marks: `ProjectSelectorSheet.tsx` 70, 99; `ModelCardContent.tsx` 119, 224, 227; `ProjectLearningGame.tsx` 106, 144; `AddonsSection.tsx` 87; `AtlasPacksSection.tsx` 143; `AssistantAccessCard.tsx` 43; `TextModelsTab.tsx` 221, 222; `ImageModelsTab.tsx` 181; `TutorGames.tsx` 98, 100; `TopicScreens.tsx` 445; `AgentWorkbench.tsx` 34; `VoicePanel.tsx` 72.

Chess pieces (`AtlasChessPuzzles.tsx` 45) and card suits in `BoardGames.tsx` 227 are game content, not UI chrome. Leave them, unless the brand guide says otherwise.

## Font weights and sizes

Most of the ~210 bold weights and ~382 hardcoded sizes sit in a few large screens. Fix them screen by screen, with the screen's own review, not in one sweep. Start with Maps, Study and My Models.

## Next

1. Fix the 6 emoji sites first. They are the clearest breaks of a stated rule and are each a one-line change.
2. Replace the text symbols with Feather icons, one component at a time.
3. Walk the weights and sizes screen by screen, with a screenshot of each before and after.
