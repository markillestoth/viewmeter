# Web feasibility checks · 12 December 2026

**S1** Computed rotations remain disabled. A client token supplied for local testing allowed a preliminary check of five Mapillary views of SF City Hall. Applied the OpenSfM axis-angle rotation to the ENU directions to DataSF vertices 0, 4, 7 and 12, assuming camera height for the horizontal slice. Compared 2048×1024 crops with the projected locations. See bench/mapillary.json for IDs, poses, credits and projected pixels. The apparent northeast silhouette was roughly 15, 21, 15, 12 and 15 pixels left of the projected first vertex (2.64°, 3.69°, 2.64°, 2.11°, 2.64° of equirectangular longitude). These manual correspondences are approximate. Trees, passing vehicles, recesses and parallax prevented reliable readings at the other three corners. The 1° criterion is unproven. This does not isolate orientation from position error. Do not enable SfM based on this test. Production uses compass heading plus optional manual registration. The compass benchmark measures the same observed feature separately.

**S2** Live HTTPS GETs with localhost Origin for Panoramax HD JPEGs returned HTTP 200 and Access-Control-Allow-Origin * on three hosts. Desktop samples only, elapsed to response headers, no Android/4G measurements. Mapillary item 1085739940201207 returned HTTP 200 with wildcard CORS for preview (188422 bytes, 1145 ms) and original (2399832 bytes, 454 ms), including download. A separate Mapillary image rendered in the split viewer.

|Host|Item|Bytes|ms|
|---|---|---:|---:|
|panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net|a308cc8a-e975-4a10-bfa0-052908e557ba|5471112|2156|
|panoramax.openstreetmap.fr|08dbbf92-c5db-4fc2-a038-7844ce854b58|2996525|2966|
|images.panoramax.osm.be|388547c3-4d91-4594-b0a8-dcfef9d08f23|3086066|3987|

**S3** PSV 5.15 spherical coordinates map to (-east, up, north). Its sphere group uses YXZ Euler order. A clockwise heading therefore needs negative pan. See rotation tests. Hardware-specific projection checks remain separate.

**S4** Use footprints first. The [National Map](https://apps.nationalmap.gov/services/) has keyless [public NAIP](https://www.usgs.gov/faqs/are-usgs-topographic-maps-copyrighted) in the contiguous US. Use NAIPPlus exportImage there only. The fixed ImageryOnly cache returned 404 above z16 at SF. For the Netherlands use [PDOK orthophotos](https://www.pdok.nl/introductie/-/article/luchtfoto-rgb-). Both returned JPEGs. No commercial keys. [Mapbox](https://docs.mapbox.com/data/tilesets/guides/imagery/) describes OSM tracing and [MapTiler](https://www.maptiler.com/terms/cloud/) limits derived data. Both need tokens and metered plans. Defer them pending explicit rights for general measurements and PNG export.

Manual apparent roof vs footprint offsets, including parallax, not ground control or a statistical estimate of registration. US crops centered on footprint bounds, EPSG:3857, 260 m square at 640 px. SF City Hall DataSF ynuv-fyni vertices 0 and 12 at (424,112) and (483,484), roof approx (399,109) and (459,487), about 8 m west at 0.321 m/px. NYC 5zhs-2jue Empire State Building vertex 13 at (210,136), low roof corner near (206,129), about 2.5 m at 0.308 m/px. Tower top outside frame. Amsterdam Royal Palace BAG, PDOK Actueel_orthoHR z17, west projection corner (182,99), roof near (190,94), about 7 m at 0.73 m/px. These offsets rule out a universal 1 m absolute accuracy claim. A shared translation cancels for widths. Show a separate roof warning. More control sites and licence review needed before public release.

**S5** Sampled 20 seeded random OpenFreeMap housenumber features per central z14 tile (one point per feature, including first point of multipoints). Searched the federated API in a bounding box, filtered to 360° and a 100 m circle. Positive samples out of 20 and minimum summed counts (overlapping queries, first 250 or 500 items only) were SF 1/20 (20), NYC 0 (0), London 0 (0), Paris 20 (2803), Berlin 0 (0), Amsterdam 20 (7771). Tile coordinates respectively 2620/6332, 4824/6157, 8186/5447, 8298/5636, 8801/5373 and 8414/5384. Not citywide estimates. Mapillary queries at the same points returned SF 20/20 (8121), NYC 9 (1389), London 18 (3567), Paris 14 (1574), Berlin 20 (1273), Amsterdam 20 (1585). First page capped at 500, reduced to 100 for Berlin and Amsterdam and 50 for one Berlin retry. Empty samples do not establish absence of imagery.

The City Hall Polk St outer span in DataSF vertices 0–12 is 120.436 m by GeographicLib 2.2 WGS84 inverse. The mean-radius haversine returns 120.64 m. See bench/widths.json for coordinates, also NYC vertices 0–1 and Amsterdam 5–15. These check distance math independently of image picking.


**Browser QA** The snapped OpenFreeMap span in the actual app returned 120.91 ± 1.32 m (0.39% from the reference). Restored at 390×844 after reloading the compressed URL. Mapillary 812339109364831 opened in split view with attribution. Browser resizing is not a physical device test. The automated 20-pose test covers the math and Three.js projection, not pointer event delivery or physical sensors.

## ViewMeter field follow-up

The [Amsterdam Royal Palace 3DBAG object](https://api.3dbag.nl/collections/pand/items/NL.IMBAG.Pand.0363100012167579) uses AHN5 elevation data from 2023. Reference heights were obtained from LoD2.2 vertices 1835 and 1429 minus the model's local ground of 1.795 m. The two eave controls are 26.022 m and 25.248 m. The corresponding BAG plan positions are footprint vertices 45 and 3. The model is itself an estimate. The palace has complex sloping roofs, and this model reports LoD2.2 RMSE of 1.20 m.

Five 2016 City of Amsterdam Mapillary frames in one sequence were read by hand at 2048×1024. Each triplet in bench/amsterdam.json is horizontal pixel, eave row and estimated ground row. The foot of the building was partly obscured, so the base row follows the pavement at the wall. The browser solver receives the original angle measurements with a one-pixel placement sigma. The benchmark does not fit the observations to the building's height.

| Method | Cases | Median absolute relative error | Within reported sigma |
| --- | ---: | ---: | ---: |
| Map anchor and one view | 10 | 4.18% | 10/10 |
| Three compass views | 10 | 3.02% | 10/10 |

Six of ten anchored results were within 5%. Three-view sigmas were wide (8.19–13.93 m). These are overlapping samples of two corners on the same façade. Independent door or lamp-post controls, verified SfM poses and Panoramax registration still need validation. The Dutch Panoramax host was unreachable from this network.

The candidate OpenSfM inverse rotation is limited to bench/rotation.test.ts. Horizontal bearing checks are within 1° for 0/5 SF readings and 7/10 Amsterdam readings. SF has observed columns only, so the horizontal slice uses the predicted row. The measured angle includes position error and the uncertainty of identifying the correct wall edge. Keep computed rotations disabled.

The production app at 390×844 passed 38 axe-core 4.14.1 rules with zero reported violations at startup. The service worker activated and cached 12 local assets. This is a browser check, not a Lighthouse score or real phone validation.

After adding coordinate search, the final local production build passed 39 desktop and 38 phone-width axe rules at 1280×800 and 390×844 with zero violations at startup. The search field returned the expected coordinate result. macOS denied Chromium launch for Lighthouse, and the standalone WebKit test process aborted at launch. Physical Android and iOS results remain unknown.
