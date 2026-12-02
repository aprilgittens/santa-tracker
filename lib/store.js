// Where Santa's latest position lives.
//
// On Vercel: Upstash Redis, one key, overwritten on every update. The client
// comes from Redis.fromEnv(), which reads UPSTASH_REDIS_REST_URL / _TOKEN
// (or the KV_REST_API_URL / _TOKEN names the Vercel Marketplace adds).
// These are server-side env vars only; nothing here is shipped to the browser.
//
// Locally (no Redis env vars): an in-memory stand-in so `npm run dev` works
// without an account. On Vercel without Redis configured we refuse instead,
// because serverless memory would silently forget between requests.

import { Redis } from '@upstash/redis';

const KEY = 'santa:location';

let memory = null;
let redis = null;

function configured() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return Boolean(url && token);
}

function client() {
  if (!configured()) {
    if (process.env.VERCEL) {
      throw new Error('Redis is not configured: connect Upstash Redis to this project in Vercel.');
    }
    return null;
  }
  redis ??= Redis.fromEnv();
  return redis;
}

export async function readLatest() {
  const r = client();
  return r ? await r.get(KEY) : memory;
}

// SET replaces whatever was there, so each POST overwrites the last location.
export async function writeLatest(record) {
  const r = client();
  if (r) await r.set(KEY, record);
  else memory = record;
}
