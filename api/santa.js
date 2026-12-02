// /api/santa
//
//   POST  n8n sends Santa's latest position (needs the shared secret).
//   GET   the tracker page reads it back (public).
//
// POST body, as sent by the n8n workflow (extra fields are ignored):
//
//   {
//     "cursor": 42,
//     "currentStop": { "city": "Oslo", "country": "Norway", "latitude": 59.91, "longitude": 10.75 },
//     "nextStop":    { "city": "Stockholm", "country": "Sweden" }
//   }

import { timingSafeEqual } from 'node:crypto';
import { readLatest, writeLatest } from '../lib/store.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');

  try {
    if (req.method === 'GET') {
      const record = await readLatest();
      if (!record) return send(res, 200, { status: 'waiting' });
      return send(res, 200, { status: 'ok', ...record });
    }

    if (req.method === 'POST') {
      if (!authorized(req)) return send(res, 401, { error: 'Missing or wrong bearer token.' });

      const body = await readBody(req);
      const result = toRecord(body);
      if (result.error) return send(res, 400, { error: result.error });

      await writeLatest(result.record);
      return send(res, 200, { status: 'ok', ...result.record });
    }

    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.statusCode = 204;
      return res.end();
    }

    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return send(res, 405, { error: `Use GET or POST, not ${req.method}.` });
  } catch (err) {
    console.error(err);
    return send(res, 500, { error: err.message || 'Something went wrong.' });
  }
}

// Validate the payload and keep only what the page shows.
export function toRecord(body) {
  if (!body || typeof body !== 'object') return { error: 'Body must be a JSON object.' };

  // Santa's position is the current stop's coordinates.
  const lat = num(body.currentStop?.latitude);
  const lng = num(body.currentStop?.longitude);
  if (lat === null || lat < -90 || lat > 90) return { error: 'currentStop.latitude must be a number from -90 to 90.' };
  if (lng === null || lng < -180 || lng > 180) return { error: 'currentStop.longitude must be a number from -180 to 180.' };

  const current = stop(body.currentStop);
  const next = stop(body.nextStop);
  if (!current) return { error: 'currentStop.city is required.' };

  const cursor = num(body.cursor);

  return {
    record: {
      location: { lat, lng },
      current,
      next, // null once Santa has reached his last stop
      cursor,
      updatedAt: new Date().toISOString(),
    },
  };
}

// Number() turns null and "" into 0, which would put Santa at 0,0 — reject those.
function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function stop(s) {
  if (!s || typeof s.city !== 'string' || !s.city.trim()) return null;
  const clean = (v) => (typeof v === 'string' ? v.trim().slice(0, 80) : '');
  return { city: clean(s.city), country: clean(s.country) };
}

function authorized(req) {
  const secret = process.env.SANTA_API_SECRET;
  if (!secret) return false; // never accept writes without a configured secret
  const header = req.headers.authorization || '';
  const given = Buffer.from(header.replace(/^Bearer\s+/i, ''));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// Vercel parses JSON bodies for us; the local dev server doesn't.
async function readBody(req) {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') return parse(req.body);
    return req.body;
  }
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return parse(raw);
}

function parse(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}
