export const guides = [
  ['measure-distance-on-map','Ruler','Measure distance on a map',
   'Find a place, then select the two ends of a wall, driveway or field. The ruler gives a straight-line ground distance.',
   'Snap aligns each end with nearby building corners or edges. Turn it off to mark the edge of a path instead. Tap a result to switch between meters and feet.'],
  ['building-height-calculator','Height','Estimate building height from a 360° photo',
   'Practice in the plaza at Notre-Dame in Paris. Turn toward a doorway, mark its base below the horizon, then mark the top directly above it.',
   'A single view assumes a camera height. Check that setting before relying on a result. For a better estimate, anchor the base to its position on the map.'],
  ['measure-land-area','Area','Measure land area and perimeter',
   'Find the plot, turn off snapping and trace the corners in order around the outside. Select Finish to close the outline.',
   'Undo removes a misplaced corner. The result includes enclosed space, even a courtyard. Map features do not establish legal parcel boundaries.'],
  ['roof-area-calculator','Area','Estimate roof area from a known pitch',
   'Switch to aerial imagery where available and trace the outer roof edge, including eaves. Finish the shape and select Estimate roof area.',
   'Enter the pitch in degrees. ViewMeter divides the horizontal area by the cosine of that angle. For mixed pitches, trace each section separately.'],
  ['property-measurement','Building','Measure a building footprint',
   'Select a shaded building for its outer area, perimeter and overall dimensions. Expand the edge list to inspect a single wall.',
   'Length and width describe the smallest rectangle around the mapped outline. Check for missing wings, courtyards or split buildings before using these estimates.'],
  ['google-maps-measure-alternative','Ruler','An open-source map measuring tool',
   'Use ViewMeter to measure between two points or select Building to inspect an entire outline. No account is required.',
   'Choose Share to save an image or print a report. A shared link includes your map location and measurement names, so review them before posting.'],
] as const;

export function guidePage([slug,mode,title,lead,tip]:typeof guides[number]) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title} | ViewMeter</title><meta name="description" content="${lead}">
    <link rel="canonical" href="https://viewmeter.org/${slug}/">
    <link rel="icon" href="../icon.svg"><link rel="stylesheet" href="/examples.css">
    </head><body><header><a class="logo" href="../"><img src="../icon.svg" width="38" alt="">ViewMeter</a>
    <a href="../examples/">Examples ↗</a></header>
    <main><small>ViewMeter field guide</small><h1>${title}</h1><p class="intro">${lead}</p>
    <a href="../?tool=${mode}">Open ${mode} full screen ↗</a>
    <iframe title="${title}" src="../?tool=${mode}" allow="geolocation; clipboard-write" style="width:100%;height:78vh;min-height:560px;border:0;border-radius:18px;margin:24px 0"></iframe>
    <h2>Getting a useful estimate</h2><p>${tip}</p></main>
    <footer><a href="../examples/">All guides</a><a href="../">Measure another place →</a></footer>
    </body></html>`;
}
