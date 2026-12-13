# Text adventure and tabletop game master

Platform: Both

## Done (first draft)
- A hidden specialist agent, "Game Master" (Agents, under Specialists). It asks for the setting, character and difficulty, then runs the game one scene at a time with two or three choices. It rolls a d20 with `roll_dice` for risky moves and may not change a roll, and it saves short world notes with `remember`.
- Test: `__tests__/unit/gameMaster.test.ts`.

- `game_sheet` tool and `src/game`: a character sheet per game (hit points, items, allies, notes) kept outside the chat, so compaction cannot lose it. The Game Master uses it. Tests: `__tests__/unit/game/gameSheet.test.ts`.

## Still to do
- A screen to see and edit the character sheet (the sheet and the `game_sheet` tool exist; the screen does not).
- A saved world per game, so two games do not share notes.
- Compaction that keeps the sheet and the world notes when a long game is shortened.
- A dice tray on screen (the roll_dice tool already rolls any die from 2 to 1000 sides).
