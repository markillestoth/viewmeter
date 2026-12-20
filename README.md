<img src="apps/web/public/icon.svg" width="62" alt="">

# ViewMeter

[![Checks](https://github.com/markillestoth/viewmeter/actions/workflows/check.yml/badge.svg)](https://github.com/markillestoth/viewmeter/actions/workflows/check.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-a7ed82)](LICENSE)

How wide is a storefront? How tall is the building across the street? ViewMeter lets you estimate distances on a map, then check heights and sight lines with 360° street photos. It runs in the browser without a server or an account.

**Early release.** Use these estimates for planning. Verify critical dimensions on site.

## Try it locally

Use Node.js 22.19+ on the 22.x line, or Node.js 24 LTS, and npm.

```sh
git clone https://github.com/markillestoth/viewmeter.git
cd viewmeter
npm ci
npm run dev
```

Open the URL printed by Vite. The map and Panoramax work without a key.

1. **Measure a wall.** Start at San Francisco City Hall. Choose **Ruler** and click two corners. Snap favors nearby mapped corners and edges. Select **Building** to inspect every edge of an outline.
2. **Try a height.** Search for Dam Square in Amsterdam. Turn on **360°** and open a blue Panoramax dot. Choose **Height** and mark the base and top. On a phone, aim the crosshair and press **+**.
3. **Check the estimate.** Use **Anchor** to locate the base on the map or **Add view** to identify the same point from another angle.
4. **Share your work.** Copy an interactive link, paste a Markdown link into a project note, or save a PNG with source credits. Anyone with a link can read the saved locations and measurements.

### Explore a landmark

Open **Settings → Try examples** or visit `/examples/`. Explore San Francisco City Hall, the Empire State Building and the Royal Palace in Amsterdam. Each interactive map uses the same two public footprint coordinates as its [benchmark](bench/widths.json). **Open in ViewMeter** loads an editable measurement.

**My location** shows a one-time blue marker with an accuracy radius. Remove it in Settings. Shared links include the map center, so pan away from private locations before copying a link.

### Accuracy

The map ruler uses geographic coordinates. Footprints may be simplified or clipped at tile boundaries. Aerial imagery covers parts of the US and the Netherlands. Roof overhang and parallax can shift the apparent edge.

A single photo needs a scale reference. The initial ground-to-lens height is 2 m. If the actual height is 1.5 m, a ground-based measurement can be about 33% too large. A good multi-view ground estimate in the accepted 2–3.2 m range takes priority for the session. Avoid mixing camera rigs. The ± value estimates uncertainty and can miss systematic errors. See [field checks and limitations](docs/spikes-web.md).

### Optional Mapillary imagery

In **Settings → Mapillary access**, enter your own client access token to enable green imagery dots. For local development you can also set `VITE_MAPILLARY_TOKEN` in `apps/web/.env.development.local`. Vite includes build-time values in public JavaScript. Never enter an app secret, OAuth token or private key. See [privacy and sharing](PRIVACY.md).

## Build and host

```sh
npm run build
npm run preview:web
```

Serve only **apps/web/dist** over HTTPS. For Cloudflare Pages select the repository root, production branch `main`, build command `npm run build`, output directory `apps/web/dist` and Node 24. The optional Pages Function at `functions/api/units.ts` serves only `/api/units`. Static deployments fall back to browser region. Install from the browser menu for a standalone window. The app shell is cached offline. New tiles, searches and photos require network access. See the [Cloudflare Pages launch checklist](docs/hosting.md).

## Contribute

- [Contributing and test commands](CONTRIBUTING.md) · [Report a bug](https://github.com/markillestoth/viewmeter/issues/new/choose) · [Security](SECURITY.md)
- [Web interface](apps/web) · [Geometry and solver](packages/core) · [Image providers](packages/providers) · [Benchmarks](bench)

Especially useful contributions include known-distance fixtures with permission to redistribute, physical phone testing and better guidance for uncertain ground estimates.

## License and credits

The code uses the [MIT License](LICENSE). Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL, served by [OpenFreeMap](https://openfreemap.org/). Search by [Photon](https://photon.komoot.io/). Aerial imagery by USGS/USDA NAIP and PDOK. Mapillary image references and attribution are in [San Francisco](bench/mapillary.json) and [Amsterdam](bench/amsterdam.json) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Panoramax licenses vary by image. The Mapillary mark belongs to its owner. Preserve source credits, check provider terms and respect image licenses when sharing exports.
