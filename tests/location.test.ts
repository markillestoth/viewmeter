import { expect, test, vi } from 'vitest';
import { deviceLocation, accuracyPixels } from '../apps/web/location';
import type { Map } from 'maplibre-gl';
const marker = vi.hoisted(() => ({
  addTo: vi.fn(),
  remove: vi.fn(),
  setLngLat: vi.fn(),
  getLngLat: () => ({ lat: 40 }),
  getElement: () => ({ style: { setProperty: vi.fn() } }),
}));
vi.mock('maplibre-gl', () => ({
  Marker: class {
    constructor() {
      return marker;
    }
  },
}));
test('accuracy circle scales with map zoom', () => {
  expect(accuracyPixels(40, 12, 18)).toBeCloseTo(2 * accuracyPixels(40, 12, 17));
});
test('places a single marker and removes the previous fix on a denied refresh', () => {
  const map = {
    on: vi.fn(),
    flyTo: vi.fn(),
    getZoom: () => 16,
    getContainer: () => ({ clientWidth: 390, clientHeight: 600 }),
  };
  const notify = vi.fn();
  marker.setLngLat.mockReturnValue(marker);
  marker.addTo.mockReturnValue(marker);
  const element = { setAttribute: vi.fn() };
  vi.stubGlobal('document', { createElement: () => element });
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: vi
        .fn()
        .mockImplementationOnce((ok) =>
          ok({ coords: { latitude: 40, longitude: -74, accuracy: 20 } }),
        )
        .mockImplementationOnce((_, fail) => fail({ code: 1 })),
    },
  });
  try {
    const state = deviceLocation(map as unknown as Map, notify, vi.fn());
    state.locate();
    expect(state.visible).toBe(true);
    expect(marker.setLngLat).toHaveBeenCalledWith([-74, 40]);
    expect(map.flyTo).toHaveBeenCalledWith(expect.objectContaining({ center: [-74, 40] }));
    expect(element.setAttribute).toHaveBeenCalledWith(
      'aria-label',
      expect.stringContaining('20 m'),
    );
    state.locate();
    expect(marker.remove).toHaveBeenCalledOnce();
    expect(state.visible || state.busy).toBe(false);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('blocked'));
  } finally {
    vi.unstubAllGlobals();
  }
});
