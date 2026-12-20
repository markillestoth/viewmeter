# Hosting ViewMeter on Cloudflare Pages Free

## Connect and verify

1. In Cloudflare Pages connect the GitHub repository. Use branch `main`, repository root, `npm run build`, output `apps/web/dist`, and `NODE_VERSION=24`. Publish only that output directory. The optional Pages Function at `functions/api/units.ts` serves only `/api/units`. Static deployments fall back to browser region.
2. Check the preview before adding a domain. Leave secrets unset. The public client token setting is optional. The build reads the public GitHub star count on Cloudflare and displays it at 50 or more. A failed lookup simply hides the count.
3. Once the domain is registered, preserve any existing DNS records and point the apex domain to Cloudflare’s assigned nameservers. Add `viewmeter.org` through the Pages [custom domains panel](https://developers.cloudflare.com/pages/configuration/custom-domains/). Add `www.viewmeter.org` there too if using a www redirect. Test HTTPS, the redirect and a shared URL with a fragment.
4. Inspect the deployed [response headers](https://developers.cloudflare.com/pages/configuration/headers/). The static `_headers` file permits first-party geolocation and prevents other origins from embedding the application. Fingerprinted assets have a long cache lifetime. Check the service worker after a new deployment with a previously opened tab.
5. [DDoS protection](https://developers.cloudflare.com/ddos-protection/) is automatic for proxied traffic. Review Security Events before adding broad limits. If automated abuse warrants it, enable [Bot Fight Mode](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/) in the domain’s Security settings. It applies across the entire domain. Retest phones, previews and search crawlers after enabling it. Turn it off if legitimate clients are challenged. Do not put challenges on every static asset.
6. Smoke test `/examples/`, all three links in `/sitemap.xml`, map tiles, search, a permission denial and a measurement link. Confirm Umami receives a pageview on the official domain. A Star click counts a link visit, not a confirmed GitHub star.

## Traffic spikes

Cloudflare serves the static app. Browser requests to Photon, OpenFreeMap, Mapillary and Panoramax go directly to those services. Their limits are independent. Search accepts coordinate pairs during a cooldown. Imagery requests respect HTTP 429 backoff by host. Throttled Mapillary tile coverage is disabled until reload. Check provider terms and capacity before a large launch.

Forks should update canonical URLs, the sitemap, GitHub links and export branding for their own site. Analytics are limited to the official HTTPS origins.
