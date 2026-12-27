# Shelly art provenance

Last updated: 24 December 2026.

The Shelly state pictures are original generated mascot art bundled as PNG files in `src/assets/shelly/` (hero), `src/assets/shelly/card/` (384x256) and `src/assets/shelly/tiny/` (144x96). Every picture is a raster image with a literal `require` in `src/characters/shellyAssets.ts`, so Android, Windows and web bundles include the same files.

## Pictures replaced or added in this build

Ten variants now use new art that matches the user-supplied Shelly pictures:

- `approved`: clipboard with a green check
- `warning`: warning triangle and surprised face
- `planning`: loading panel
- `writing`: notebook, pen, books and mug
- `research`: reading with book, mug and lantern
- `review`: magnifying glass with reports and charts
- `offline`: closed shell with Wi-Fi off symbol (new separate variant)
- `sleeping`: sleeping in the shell with Z letters
- `settings`: gear and settings panel
- `desk`: laptop with bow tie, mug and books

They were generated for this project with the Freebuff image-generation tool on 24 December 2026 and resized locally. No third-party logo, character or stock image was used.

## Existing pictures kept

The remaining variants (`mascot`, `coding`, `learning`, `celebrate`, `alert`, `urgent`, `joyful`) remain the repository's original Shelly raster art. The same files are used in every build. The 18 states map to these variants in `src/characters/manifest.ts`. The offline state now uses `offline`; the paused state keeps `sleeping`.

## Built-in agent portraits

Eighteen built-in work, specialist and pal agents also have their own portrait files in `src/assets/agents/` (256x256 PNG). They show different animals in the same outline and pastel style. `src/agents/builtinPortraitArt.ts` maps each agent id to its file with a literal `require`. The phone assistant keeps the base Shelly picture. A custom photo or a chosen Shelly portrait in the editor still takes priority over the bundled agent picture. These 18 files came from two 3x3 generated character sheets made for this project on 24 December 2026 and were cropped and resized locally.

## Limits

No physical-device pixel review was done in this workspace. Rendered tests check the resolver, accessibility labels and file loading; they do not judge appearance on a phone or Windows display.
