// Does what the n8n workflow does, once: read Santa from the n8n tracker API
// and POST the fields we need to /api/santa. Handy for testing or as a demo
// fallback if n8n isn't running.
//
// Run: node scripts/relay.mjs [target]   (default http://localhost:3000/api/santa)
//      SANTA_API_SECRET must match the server's (local default: dev-secret)

const target = process.argv[2] || 'http://localhost:3000/api/santa';
const secret = process.env.SANTA_API_SECRET || 'dev-secret';

const info = await (await fetch('https://santa-tracker.n8n.io/api/info')).json();

const payload = {
  cursor: info.route?.cursor,
  currentStop: {
    city: info.current?.city,
    country: info.current?.country,
    latitude: info.location.lat,
    longitude: info.location.lng,
  },
  nextStop: info.next ? { city: info.next.city, country: info.next.country } : null,
};

const res = await fetch(target, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
  body: JSON.stringify(payload),
});

console.log(res.status, await res.text());
