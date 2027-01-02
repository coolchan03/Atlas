# Atlantis design rules

Read this before changing any screen. It is the short form of `docs/design/`; those files win on detail.
Method adapted from the DESIGN.md format (VoltAgent/awesome-design-md) and the fixed-method, many-looks idea in bitjaru/styleseed.

## Tokens
- Colour: theme colours only (`useTheme().colors`). One accent. Status is never shown by colour alone.
- Type: `TYPOGRAPHY` tokens, five levels, weight 400 or lower.
- Space: `SPACING` tokens (2 micro, 4, 8, 12, 16, 24, 32).
- Icons: Feather. No emoji.

## Surfaces
- Default look: a box is a 1px border (`colors.border`) with no shadow. `shadows.small` and `shadows.medium` already mean that, so spread them as before.
- Only floating layers (sheets, dialogs) cast a shadow (`shadows.large`).
- Other looks (Aero glass, 80s terminal, Win95 and the rest) keep their own shadows, corners and decoration through `shape` and `mood`. Never hardcode a look in a screen.

## Layout
| Window | Layout |
|---|---|
| Phone, under 600 wide | One column, bottom bar, sheets for quick actions, targets at least 44 high |
| Tablet, 600 to 839 | Side rail, two column grid from 720 wide |
| Desktop, 840 and up | Side rail or sidebar, grid or list and detail, keyboard shortcuts, right click menus |

- Lay summary screens out as boxes in `TileGrid`. A desktop screen is never a stretched phone column.
- Reading text stays near 920 wide at most.

## Controls
- One primary action per box; the rest are outline or text.
- A control shows only when it does something on this device. Unsupported features are hidden and listed in Settings.
- Buttons have words, or an icon with an accessibility label.

## States
Every screen that loads or takes input has an empty, a working and an error state. An error says what to do next. A screen opened with nothing chosen never crashes.
