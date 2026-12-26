# Jake art provenance (S2-04)

Date: 2026-12-26. Character: Jake, the selectable adult boyfriend/pal (`jock-boyfriend` agent id).

## Source

- Created for Atlantis with an AI image generator on 2026-12-26. This is an original adult character design, age mid-20s, athletic build, tasteful casual clothes (henley shirt, open jacket, jeans). It does not depict a real person and does not copy a known anime character.
- Original file: 880 x 1184 JPEG, plain white background.
- Processing: the white background was flood-filled to transparent, the subject was cropped and centred on a square canvas, and it was resized with Lanczos. No pixels were painted over.
- Output files in `src/assets/agents/`:
  - `jake.png` — 256 x 256 RGBA thumbnail, used by `BUILTIN_AGENT_PORTRAIT_ART['jock-boyfriend']`.
  - `jake-hero.png` — 1024 x 1024 RGBA full portrait for larger views.
- Kept for history: `jock-boyfriend.png` (the old bear picture) is no longer referenced by the app.

## Checks observed on this machine

- Format: PNG, RGBA (`color type 6`), all four corners have alpha 0.
- `jake.png`: 53,759 bytes, 60.7% fully transparent pixels, 36.7% opaque pixels.
- `jake-hero.png`: 750,817 bytes, 61.9% fully transparent pixels, 37.2% opaque pixels.
- Inspected on a plain white viewer only. Contrast on light, dark and photo backgrounds, TalkBack labels and real-device rendering were **not** viewed here.
