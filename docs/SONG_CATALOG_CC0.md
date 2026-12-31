# Bundled CC0 offline song catalog

Date: 2026-12-25

`src/music/songRecognition/bundledCatalogData.json` holds the offline song catalog bundled with Atlas.
It contains fingerprints only. It does not contain audio.

- Catalog id: `atlas-cc0-catalog-v1`
- Version: `1.0.0`
- License: CC0 1.0 Universal (Public Domain Dedication), SPDX `CC0-1.0`
- License URL: https://creativecommons.org/publicdomain/zero/1.0/
- Songs: 5
- Size: 898,177 bytes
- SHA-256 of the manifest payload: recorded in the manifest `integrity.sha256` field

## Sources

Each track came from nullrights.com. Each track page states: "Dedicated to the public domain under CC0 1.0
Universal". Each download response carried the header `x-license: CC0-1.0`. The build script checks that
header again and stops if it is missing.

| Song id | Title | Artist | Album | Length (s) | Landmarks | Source |
| --- | --- | --- | --- | ---: | ---: | --- |
| `bad-guys-hq` | Bad Guys HQ | Komiku | - | 84.240 | 16,921 | https://nullrights.com/track/tl0fnbphmc |
| `melodic-power-track` | Melodic Power Track C64 Style | skrjablin | - | 62.543 | 12,316 | https://nullrights.com/track/9wkenesrgo |
| `alone-with-the-stars` | Alone with the Stars | Tsorthan Grove | - | 85.008 | 13,877 | https://nullrights.com/track/oh09xc9njp |
| `scary-minute` | Scary minute | Ondrosik | - | 80.712 | 16,180 | https://nullrights.com/track/88920fwfpn |
| `music-box-6` | Music Box 6 | HoliznaCC0 | Simple Music Box | 59.376 | 7,516 | https://nullrights.com/track/8z9036oece |

CC0 does not require attribution. The manifest records the titles, artists and source pages anyway.

## How the catalog is built

```bash
node scripts/build-song-catalog.cjs
```

The script needs Node, `curl`, `ffmpeg` and `ffprobe`. It does this for each track:

1. Download the recording to a temporary folder and check `x-license: CC0-1.0`.
2. Convert to 16 kHz mono PCM with `ffmpeg`.
3. Run the app's own fingerprint code (`src/music/songRecognition/fingerprint.ts`).
4. Match a real 5 second clip from the track against all five songs and require the correct song.
5. Write a manifest with sorted-key integrity digest. Audio stays in the temporary folder.

The generated JSON is a runtime `require` in `bundledCatalog.ts`. A static JSON import makes TypeScript
infer a huge literal type from about 66,000 landmark entries. `loadBundledCatalog()` validates the digest,
license, schema and fingerprint shape at runtime. A damaged bundle returns `null`.

## How the app uses it

- `loadDefaultCatalog()` reads an installed catalog package first. If none is installed, it uses the
  verified bundled catalog. An installed package still wins, so a person can replace the catalog.
- Recognition stays off until the person turns it on in Music Studio. No microphone opens before opt-in.
- If no verified catalog is loaded (installed or bundled), the status is `needs-catalog` and the card
  shows no listening controls.
- Recognition still runs on device only. Audio is matched in bounded memory, is not saved and is not
  uploaded. History stores titles and timestamps, not audio.

## Matcher threshold change

`MIN_MATCH_CONFIDENCE` changed from `0.12` to `0.35`.

With the old value, unrelated CC0 recordings (HoliznaCC0 "River Spirit", HoliznaCC0 "Time Doesn't Ask",
Pro Sensory "December Festival") matched a bundled song by mistake with confidence from 0.127 to 0.288.
Real 4 second and 6 second clips from the five bundled songs scored 0.533 to 1.000 at 25%, 50% and 75%
positions (with and without light added noise). The threshold of 0.35 separates these tested cases.

Limits of the test:

- The catalog has five short tracks. A track longer than the 20,000 landmark cap is cut at that cap.
- Very quiet or fading endings may have no landmarks and return no match.
- The test clips are clean excerpts. Real microphone audio in a noisy room was not measured.
- A different unrelated song could still score at or above the threshold. The small catalog lowers that
  risk, but does not remove it.

## Tests and fixtures

Checked-in test clips are in `__tests__/fixtures/cc0/`. They are 16 kHz mono 16-bit WAV excerpts from CC0
recordings. See `__tests__/fixtures/cc0/LICENSE.txt` for source links.

- `music-box-6-18s-4s.wav`: matches `music-box-6`.
- `bad-guys-hq-25s-4s.wav`: matches `bad-guys-hq`.
- `unknown-river-spirit-2s-4s.wav`: "River Spirit" by HoliznaCC0, not in the catalog; must return `no-match`.

Unit tests in `__tests__/unit/music/bundledSongCatalog.test.ts` check the digest, license, metadata,
real clip matches, unknown clip rejection and installed-catalog priority. The integration test in
`__tests__/integration/music/bundledCatalogFlow.test.ts` runs the controller with the bundled catalog and
a fake microphone.

## Still open for F18

- Real device microphone capture with the bundled catalog on an Android phone or tablet.
- Real ambient-listening battery drain measurement.
- Airplane-mode run on a physical device. The recognition modules make no network calls, but this was not
  observed on a device.
- Visual and screen-reader check of the Music Studio card.
