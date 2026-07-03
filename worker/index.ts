/**
 * Phantom Node — "Node Transfer" cloud save Worker.
 *
 * Stores exactly one save payload per transfer code in Workers KV. No accounts:
 * the transfer code IS the key. Two routes:
 *
 *   PUT /save/:code   body = SavePayload JSON  → 204 (upsert)
 *   GET /save/:code   → 200 SavePayload | 404
 *
 * The `blob` field is opaque (the game's Persistence.exportSlot output) and is
 * never parsed here. CORS is open (single-player hobby game, no PII) and a
 * lightweight per-code write limiter blunts abuse.
 *
 * This file is bundled + typechecked by wrangler with its own tsconfig — it is
 * NOT part of the Vite app build (which only includes src/).
 */

// Minimal ambient shapes so this file is self-typed without pulling in
// @cloudflare/workers-types. wrangler/esbuild bundles it regardless of types.
interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    opts?: { expirationTtl?: number },
  ): Promise<void>;
}

interface Env {
  SAVES: KVNamespace;
}

/** The payload stored under a transfer code. `blob` is opaque exportSlot output. */
interface SavePayload {
  blob: string;
  updatedAt: number;
  tick: number;
  credits: number;
  rating: number;
  faction: string;
  name: string;
}

// ── Limits ──────────────────────────────────────────────────────────────────

/** Transfer codes look like PHNT-XXXX-XXXX (Crockford Base32, dashes). */
const CODE_RE = /^[0-9A-Z]{4}(-[0-9A-Z]{4}){1,4}$/;

/** Reject oversized bodies outright — a save blob is tens of KB, never megabytes. */
const MAX_BODY_BYTES = 512 * 1024; // 512 KB ceiling

/** Per-code write budget: at most WRITE_LIMIT PUTs per WRITE_WINDOW_SEC. */
const WRITE_LIMIT = 20;
const WRITE_WINDOW_SEC = 60;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

function empty(status: number): Response {
  return new Response(null, { status, headers: CORS_HEADERS });
}

/**
 * Approximate per-code rate limit. KV is eventually consistent so this is a
 * blunt instrument, not a hard guarantee — enough to stop a runaway client
 * hammering one code. Returns true when the write should be rejected.
 */
async function isWriteLimited(env: Env, code: string, now: number): Promise<boolean> {
  const key = `rl:${code}`;
  const raw = await env.SAVES.get(key);
  let count = 0;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { count: number };
      count = parsed.count ?? 0;
    } catch {
      count = 0;
    }
  }
  if (count >= WRITE_LIMIT) return true;
  // Bump the window counter; TTL lets the window expire on its own.
  await env.SAVES.put(key, JSON.stringify({ count: count + 1, at: now }), {
    expirationTtl: WRITE_WINDOW_SEC,
  });
  return false;
}

function validPayload(v: unknown): v is SavePayload {
  if (!v || typeof v !== 'object') return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.blob === 'string' &&
    typeof p.updatedAt === 'number' &&
    typeof p.tick === 'number' &&
    typeof p.credits === 'number' &&
    typeof p.rating === 'number' &&
    typeof p.faction === 'string' &&
    typeof p.name === 'string'
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return empty(204);

    const url = new URL(request.url);
    const match = url.pathname.match(/^\/save\/([^/]+)$/);
    if (!match) return json({ error: 'not_found' }, 404);

    const code = decodeURIComponent(match[1]).toUpperCase();
    if (!CODE_RE.test(code)) return json({ error: 'bad_code' }, 400);

    const saveKey = `save:${code}`;

    if (request.method === 'GET') {
      const raw = await env.SAVES.get(saveKey);
      if (raw === null) return json({ error: 'unknown_code' }, 404);
      return new Response(raw, {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    if (request.method === 'PUT') {
      const body = await request.text();
      if (body.length > MAX_BODY_BYTES) return json({ error: 'too_large' }, 413);

      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        return json({ error: 'invalid_json' }, 400);
      }
      if (!validPayload(parsed)) return json({ error: 'invalid_payload' }, 422);

      if (await isWriteLimited(env, code, Date.now())) {
        return json({ error: 'rate_limited' }, 429);
      }

      // Store the raw, validated body verbatim so GET returns it byte-identical.
      await env.SAVES.put(saveKey, JSON.stringify(parsed));
      return empty(204);
    }

    return json({ error: 'method_not_allowed' }, 405);
  },
};
