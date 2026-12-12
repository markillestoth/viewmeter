export type Place = {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string>;
};

// Keep addresses in memory only. A direct coordinate pair works even during throttling.
export function geocoder() {
  let resumeAt = 0;
  const recent = new Map<string, Place[]>();
  return async (text: string, signal: AbortSignal): Promise<Place[]> => {
    const query = text.trim();
    const match = /^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/.exec(query);
    if (match) {
      const lat = Number(match[1]),
        lng = Number(match[2]);
      if (Math.abs(lat) > 85.05113 || Math.abs(lng) > 180) return [];
      return [{ geometry: { coordinates: [lng, lat] }, properties: { name: query } }];
    }
    const key = query.toLowerCase();
    const cached = recent.get(key);
    if (cached) return cached;
    if (Date.now() < resumeAt)
      throw Error('Search paused. Enter latitude, longitude or pan the map.');
    const response = await fetch(
      'https://photon.komoot.io/api/?limit=5&lang=en&q=' + encodeURIComponent(query),
      { signal },
    );
    if (response.status === 429) {
      const retry = response.headers.get('Retry-After');
      const wait =
        retry && Number.isFinite(Number(retry))
          ? Number(retry) * 1000
          : Date.parse(retry ?? '') - Date.now();
      resumeAt = Date.now() + Math.max(1000, wait || 60000);
      throw Error('Search rate limit reached. Try latitude, longitude instead.');
    }
    if (!response.ok) throw Error('Search unavailable. Pan and zoom or enter latitude, longitude.');
    const { features } = (await response.json()) as { features: Place[] };
    if (recent.size >= 15) recent.delete(recent.keys().next().value!);
    recent.set(key, features);
    return features;
  };
}
