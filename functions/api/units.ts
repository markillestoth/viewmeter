// Only a unit is returned. No IP, country code or location is retained.
export function onRequestGet({ request }: { request: { cf?: { country?: string } } }) {
  const country = request.cf?.country;
  const known = country && /^[A-Z]{2}$/.test(country) && country !== 'XX';
  return new Response(known ? (country === 'US' ? 'ft' : 'm') : null, {
    status: known ? 200 : 204,
    headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'text/plain' },
  });
}
