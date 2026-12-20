# Privacy and sharing

Your browser performs the calculations. IndexedDB stores up to ten recent sessions and caches imagery metadata. Local storage holds your unit preference, introduction dismissal, theme and any Mapillary client token you enter. Clearing site data removes those local copies. Browser history, previously shared links and downloaded files can persist separately.

**Treat links as public.** The URL fragment after `#` contains compressed session data, including coordinates, camera references, measurement names and measurements. Anyone with the link can decode it. Browsers omit the fragment from normal HTTP requests. Scripts on the page can still access it. Check screenshots and Markdown before posting.

**Automatic units** use the country Cloudflare infers from the connection. The site requests only a unit from its own `/api/units` endpoint. The function returns feet for the US and meters elsewhere. It stores no country or address. VPNs can change the result. Offline or without a country signal, the browser region supplies the default. Manual selections take precedence until you choose Auto.

**My location** asks your browser for a single position when you press the button. The dot and accuracy circle stay in memory and are omitted from PNGs and session data. Using this control centers the map on your position. A saved or shared map center can therefore reveal your location. Pan away before sharing. To remove the marker, use Settings or search for a place.

Search text goes to Photon. The areas you view can be inferred from tile requests to OpenFreeMap, USGS or PDOK and imagery requests to Panoramax or Mapillary. These services and the host receive normal network information such as an IP address.

## Analytics

Production on viewmeter.org and www.viewmeter.org loads [Umami Cloud](https://umami.is/privacy). Development, previews and independent domains skip the script. Enable Do Not Track or Global Privacy Control before loading to opt out.

The app sends a pageview with a fixed path, hostname, screen size and language. It counts the first completed measurement per page, area completions, height tool selections, height point pairs, empty imagery searches, GitHub star link clicks, successful copy and native share actions, and PNG export attempts that reach download. Each time a visible tab is hidden, it sends the elapsed visible seconds. This includes idle time and can undercount abrupt exits. A visitor estimate is not a count of identifiable people.

The app excludes search terms, URL fragments, query strings, referrers, coordinates, measured values and tokens from event payloads. It sets no analytics user ID and enables no session replay. See [the implementation](apps/web/analytics.ts).
