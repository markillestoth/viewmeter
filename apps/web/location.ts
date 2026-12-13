import { Marker, type Map } from 'maplibre-gl';

export function accuracyPixels(latitude: number, metres: number, zoom: number) {
  return (metres * 512 * 2 ** zoom) / (40075016.686 * Math.cos((latitude * Math.PI) / 180));
}

// Keep the device fix outside the survey, its share link and the exported SVG.
export function deviceLocation(map: Map, notify: (text: string) => void, refresh: () => void) {
  let marker: Marker | undefined;
  let pending = false;
  let revision = 0;
  let accuracy = 0;
  function resize() {
    if (!marker) return;
    const radius = accuracyPixels(marker.getLngLat().lat, accuracy, map.getZoom());
    marker.getElement().style.setProperty('--diameter', Math.min(2 * radius, 8192) + 'px');
  }
  map.on('zoom', resize);
  function clear() {
    revision++;
    pending = false;
    marker?.remove();
    marker = undefined;
  }
  function locate() {
    if (pending) return;
    if (!navigator.geolocation) return notify('Location unavailable. Search by address instead.');
    clear();
    pending = true;
    const request = revision;
    refresh();
    notify('Finding your location…');
    function fail(error?: GeolocationPositionError) {
      if (request !== revision) return;
      pending = false;
      refresh();
      notify(
        error?.code === 1
          ? 'Location blocked. Allow location in your browser or search by address.'
          : 'Couldn’t find your location. Try again or search by address.',
      );
    }
    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (request !== revision) return;
          const { longitude, latitude } = coords;
          if (Math.abs(latitude) > 85.05113) return fail();
          pending = false;
          accuracy = coords.accuracy;
          const pin = document.createElement('div');
          pin.className = 'device-fix';
          pin.setAttribute('role', 'img');
          const label = 'Estimated location · accuracy radius ' + Math.ceil(accuracy) + ' m';
          pin.setAttribute('aria-label', label);
          marker = new Marker({ element: pin, subpixelPositioning: true })
            .setLngLat([longitude, latitude])
            .addTo(map);
          const viewport = map.getContainer();
          const maxRadius = Math.min(viewport.clientWidth, viewport.clientHeight) * 0.33;
          const zoom = Math.max(
            0,
            Math.min(18, Math.log2(maxRadius / accuracyPixels(latitude, accuracy, 0))),
          );
          resize();
          refresh();
          map.flyTo({ center: [longitude, latitude], zoom, duration: 850 });
          notify(label);
        },
        fail,
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
      );
    } catch {
      fail();
    }
  }
  return {
    locate,
    clear,
    get busy() {
      return pending;
    },
    get visible() {
      return !!marker;
    },
  };
}
