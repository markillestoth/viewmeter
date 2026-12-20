export type Unit = 'ft' | 'm';
export type Preference = Unit | 'auto';

export function preference(value: string | null): Preference {
  return value === 'ft' || value === 'm' ? value : 'auto';
}

export function browserUnit(locale: string): Unit {
  // A language alone, such as "en", doesn't identify a country.
  try {
    return new Intl.Locale(locale).region === 'US' ? 'ft' : 'm';
  } catch {
    return 'm';
  }
}

export async function regionalUnit(fallback: Unit, get = fetch): Promise<Unit> {
  try {
    const response = await get('/api/units', {
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(2200),
    });
    if (response.status !== 200) return fallback;
    const value = (await response.text()).trim();
    return value === 'ft' || value === 'm' ? value : fallback;
  } catch {
    return fallback;
  }
}
