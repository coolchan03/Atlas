# Desktop and phone visual rules

These rules back the Street Advisory release (§1). Shared tokens live in `src/design/tokens.ts`; the desktop metric helpers live in `src/design/platformMetrics.ts`.

## Platform shells

- **Windows desktop:** persistent left navigation rail or sidebar with labels, active state and a fold control; workspace tabs; command palette (Ctrl+K); resizable sidebar, inspector and pane-beside dividers; inspector docked left or right (Layouts sheet, View menu, command palette or the inspector header); keyboard, mouse and touch reachability.
- **Phone:** touch-first bottom navigation, stacked content and one primary task per screen. Desktop panels are never drawn in narrow phone viewports.

## 8-point spacing rhythm

Screen margins, sections, cards, panels and standard controls use multiples of 8 (`SPACE.x1` = 8, `x2` = 16, `x3` = 24, `x4` = 32, `x5` = 40).

Intentional exceptions (kept small and local):

- dense rows, tab strips and icon/text gaps may use 4 px (`DENSE_GAP`);
- minimum control height is 32 px with a mouse (`SIZES.pointerTarget`) and 48 px on touch (`SIZES.touchTarget`);
- a 1 px border or divider line is not part of the rhythm.

## Type and numbers

- Short headings and compact labels may use the small negative tracking already in `TYPOGRAPHY` (`h1`, `h2`, `h3`). Body copy keeps normal tracking.
- Counts, dates, money, percentages and aligned metrics use `TABULAR_NUMS` (`fontVariant: ['tabular-nums']`).
- Text scales with the system font size; rows use minimum heights, not fixed heights.

## Motion

- Short spring feedback (for example a docked panel opening) runs through `SpringReveal`, using the shared motion preference (`useMotionReduced`).
- When motion is reduced (the Appearance setting or the operating system setting), springs are skipped and modal fades become `none`. Layout never moves in a way that takes focus or reading order away.
