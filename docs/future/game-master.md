# Text adventure and tabletop game master

Platform: Both

## Done (first draft)
- A hidden specialist agent, "Game Master" (Agents, under Specialists). It asks for the setting, character and difficulty, then runs the game one scene at a time with two or three choices. It rolls a d20 with `roll_dice` for risky moves and may not change a roll, and it saves short world notes with `remember`.
- Test: `__tests__/unit/gameMaster.test.ts`.

## Still to do
- A character sheet the person can see and edit (hit points, items, allies), kept apart from the chat.
- A saved world per game, so two games do not share notes.
- Compaction that keeps the sheet and the world notes when a long game is shortened.
- Dice for other sizes (d6, d100) and a dice tray on screen.
