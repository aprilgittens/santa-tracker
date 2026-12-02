// Where Santa's latest position lives.
//
// On Vercel: Upstash Redis, one key, overwritten on every update.
// Locally (no Redis env vars): an in-memory stand-in so `npm run dev` works
// without an account. On Vercel without Redis configured we refuse instead,
// because serverless memory would silently forget between requests.

const KEY = 'santa:latest';

let memory = null;
let redis = null;

async function client() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    if (process.env.VERCEL) {
      throw new Error('Redis is not configured: set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.');
    }
    return null;
  }
  if (!redis) {
    const { Redis } = await import('@upstash/redis');
    redis = new Redis({ url, token });
  }
  return redis;
}

export async function readLatest() {
  const r = await client();
  return r ? await r.get(KEY) : memory;
}

export async function writeLatest(record) {
  const r = await client();
  if (r) await r.set(KEY, record);
  else memory = record;
}
