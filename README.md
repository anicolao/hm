# hm — health metrics for e-ink displays

Turns personal health data into images for network-attached e-ink frames
(such as the [PhotoPainter firmware](https://github.com/anicolao/photopainter)).

- **Chart function**: `https://us-central1-hm-anicolao.cloudfunctions.net/chart`
  (Firebase Functions, `functions/`). It renders a TrendWeight weight chart for a
  given display type, size and orientation, and says when the frame should wake
  next. Its API is in [docs/CHART_API.md](docs/CHART_API.md).
- **Preview / URL builder**: <https://anicolao.github.io/hm/> (SvelteKit, `web/`).

v0 supports one data source (TrendWeight), one chart (weight trend, modelled on
the original matplotlib script) and one display (Spectra 6, 800×480).

## Develop

Everything comes from the Nix flake:

```sh
nix develop
cd functions && npm ci
npm test                                   # params, model, wake schedule, image encoding
npx tsx tools/render.ts "user=<id>" ../out/chart.png   # render locally against live data
npm run build
firebase deploy --only functions           # project hm-anicolao (Blaze plan)

cd ../web && npm ci
npm run dev                                # http://127.0.0.1:8772
npm run build && npm run deploy:pages      # publish to gh-pages
```

Rendering: lines and shapes are drawn with `@napi-rs/canvas` (antialiased), then
reduced to the panel palette; each pixel takes the nearest colour among those
the chart uses, and grey edges only ever become black or white. Text cannot be
antialiased on a panel without grey, so it is drawn from glyphs that FreeType
pre-rendered in hinted 1-bit mode (stems snapped to whole pixels), for every
size from 9 to 80 px. After changing fonts or characters, regenerate them with
`nix develop .#tools -c python3 tools/gen_glyphs.py`.
