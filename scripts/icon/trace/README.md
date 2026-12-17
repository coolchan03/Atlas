# Tracing the Atlantis mark

The mark is traced from `branding/source/atlantis-filled-rounded.jpg` (Alex's artwork). The other three files in
`branding/source` are the circle and outline versions, kept as the reference for the shapes.

These scripts use `potrace` and `@resvg/resvg-js`, which are not app dependencies. Run them from a scratch folder:

1. `npm i potrace@2.1.8 @resvg/resvg-js@2.6.2` in the scratch folder, copy these four files there.
2. Crop and invert the artwork to `markg.png` (see the top of `norm.py` for the crop box), then `node trace.js`.
3. `python3 norm.py` scales the path into a 100 box (app) and a 108 viewport (Android adaptive icon, 58 units tall).
4. `node gen.js` writes the SVGs, the Android vectors, `src/design/atlantisMarkPath.ts` and the master PNG.
5. `python3 scripts/icon/make_icon.py` (from the repo) builds every platform size from the master PNG.
