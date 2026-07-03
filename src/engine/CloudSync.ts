import { Persistence, type SlotMeta } from './Persistence';

// ─────────────────────────────────────────────────────────────────────────────
// CloudSync — account-free "Node Transfer" cloud save (PRD #87).
//
// The transfer code IS the identity. This engine pushes/pulls a save via an
// INJECTABLE transport (mirroring Persistence's injectable storage/now/newId),
// so the sync logic is unit-tested against an in-memory fake remote with no
// network. The real fetch transport + VITE_CLOUD_SYNC_URL gate are wired in a
// later slice via configure(); until then the engine reports disabled.
//
// Plain TS, no React — lives under src/engine/ per the house rules.
// ─────────────────────────────────────────────────────────────────────────────

/** Lightweight metadata used to reason about a remote save without its blob. */
export interface RemoteMeta {
  updatedAt: number;
  tick: number;
  credits: number;
  rating: number;
  faction: SlotMeta['faction'];
  name: string;
}

/** What the transport stores per code: the opaque blob plus its metadata. */
export interface SavePayload extends RemoteMeta {
  /** Opaque Persistence.exportSlot output — the transport never parses it. */
  blob: string;
}

// ── Transport seam ────────────────────────────────────────────────────────────

export type TransportGetResult =
  | { status: 'ok'; payload: SavePayload }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

export type TransportPutResult =
  | { status: 'ok' }
  | { status: 'error'; message: string };

/** Minimal remote interface. Production wires fetch; tests wire an in-memory Map. */
export interface Transport {
  getSave(code: string): Promise<TransportGetResult>;
  putSave(code: string, payload: SavePayload): Promise<TransportPutResult>;
}

// ── Public result shapes ──────────────────────────────────────────────────────

export type PushResult =
  | { status: 'ok'; code: string }
  | { status: 'error'; reason: 'disabled' | 'no-slot' | 'transport'; message?: string };

export type PullResult =
  | { status: 'ok'; slotId: string; meta: SlotMeta }
  | { status: 'not-found' }
  | { status: 'error'; reason: 'disabled' | 'import' | 'transport'; message?: string };

export type PeekResult =
  | { status: 'ok'; meta: RemoteMeta }
  | { status: 'not-found' }
  | { status: 'error'; message?: string };

/**
 * Direction the sync should take when a local slot and a remote save are
 * compared. The UI reads this to pick a default action and decide whether to
 * warn before an overwrite (slice #6).
 */
export type SyncVerdict =
  | 'no-local' // nothing local — pulling loses nothing
  | 'no-remote' // nothing remote — first push is safe
  | 'pull-newer' // remote is newer — recommend pull, warn on push
  | 'local-newer' // local is newer — recommend push, warn on pull
  | 'in-sync'; // timestamps match (or nothing anywhere) — no-op

/**
 * Pure conflict resolution. No network, no side effects — compares timestamps
 * so every branch is deterministically unit-tested.
 */
export function resolveSync(
  local: SlotMeta | null,
  remote: RemoteMeta | null,
): SyncVerdict {
  if (!local && !remote) return 'in-sync';
  if (!remote) return 'no-remote';
  if (!local) return 'no-local';
  if (remote.updatedAt > local.updatedAt) return 'pull-newer';
  if (local.updatedAt > remote.updatedAt) return 'local-newer';
  return 'in-sync';
}

// ── Dependency injection ──────────────────────────────────────────────────────

/** A transport that always errors — the default until a real one is configured. */
const disabledTransport: Transport = {
  getSave: async () => ({ status: 'error', message: 'cloud sync disabled' }),
  putSave: async () => ({ status: 'error', message: 'cloud sync disabled' }),
};

export interface CloudSyncDeps {
  transport: Transport;
  /** Generate a fresh transfer code. Injected so tests are deterministic. */
  newCode: () => string;
  /** Whether cloud sync is available (transport configured + env URL present). */
  enabled: boolean;
}

// Crockford Base32 (no I/L/O/U). 256 % 32 === 0, so the modulo below is unbiased.
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Default code: PHNT-XXXX-XXXX-XXXX — 3 random Base32 groups ≈ 60 bits entropy. */
function defaultNewCode(): string {
  const groups = 3;
  const bytes = new Uint8Array(groups * 4);
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  const out = ['PHNT'];
  for (let g = 0; g < groups; g++) {
    let s = '';
    for (let i = 0; i < 4; i++) s += CROCKFORD[bytes[g * 4 + i] % 32];
    out.push(s);
  }
  return out.join('-');
}

let deps: CloudSyncDeps = {
  transport: disabledTransport,
  newCode: defaultNewCode,
  enabled: false,
};

/** Name a pulled slot so it is clearly distinguishable as a cloud import. */
function cloudSlotName(code: string): string {
  const tail = code.split('-').pop() ?? code;
  return `Cloud ${tail}`;
}

// ── Real transport (production) ───────────────────────────────────────────────

/**
 * A transport that talks to the Cloudflare Worker over HTTP. Maps HTTP results
 * into the same shape the fake transport returns, so the engine handles both
 * identically. Network / parse failures degrade to an `error` result — never a
 * throw — so callers surface a readable message instead of crashing.
 */
export function fetchTransport(baseUrl: string): Transport {
  const base = baseUrl.replace(/\/+$/, '');
  const url = (code: string) => `${base}/save/${encodeURIComponent(code)}`;
  return {
    async getSave(code) {
      try {
        const res = await fetch(url(code));
        if (res.status === 404) return { status: 'not-found' };
        if (!res.ok) return { status: 'error', message: `HTTP ${res.status}` };
        const payload = (await res.json()) as SavePayload;
        return { status: 'ok', payload };
      } catch (e) {
        return { status: 'error', message: e instanceof Error ? e.message : 'network error' };
      }
    },
    async putSave(code, payload) {
      try {
        const res = await fetch(url(code), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) return { status: 'error', message: `HTTP ${res.status}` };
        return { status: 'ok' };
      } catch (e) {
        return { status: 'error', message: e instanceof Error ? e.message : 'network error' };
      }
    },
  };
}

/**
 * Boot-time wiring: if VITE_CLOUD_SYNC_URL is set, point CloudSync at the live
 * Worker and mark it enabled. When unset (local-only builds), cloud sync stays
 * disabled and the UI hides its controls — the game behaves exactly as before.
 */
export function initCloudSyncFromEnv(): void {
  const raw = import.meta.env.VITE_CLOUD_SYNC_URL;
  const url = (typeof raw === 'string' ? raw : '').trim();
  if (!url) return; // stays disabled
  CloudSync.configure({ transport: fetchTransport(url), enabled: true });
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

export const CloudSync = {
  /** Merge over the current deps (transport / newCode / enabled). For tests + slice #3. */
  configure(partial: Partial<CloudSyncDeps>): void {
    deps = { ...deps, ...partial };
  },

  /** Reset to the disabled defaults. Primarily for tests. */
  resetDeps(): void {
    deps = { transport: disabledTransport, newCode: defaultNewCode, enabled: false };
  },

  /** True when a real transport is configured (env URL present). */
  isEnabled(): boolean {
    return deps.enabled;
  },

  /** Mint a fresh transfer code. */
  generateCode(): string {
    return deps.newCode();
  },

  /**
   * Push a slot's save to the cloud under `code`. The blob is the exact
   * exportSlot string; metadata rides alongside so a peer can reason about the
   * remote without downloading the blob.
   */
  async push(slotId: string, code: string): Promise<PushResult> {
    if (!deps.enabled) return { status: 'error', reason: 'disabled' };

    const blob = Persistence.exportSlot(slotId);
    if (!blob) return { status: 'error', reason: 'no-slot' };

    const meta = Persistence.listSlots().find((s) => s.id === slotId);
    if (!meta) return { status: 'error', reason: 'no-slot' };

    const payload: SavePayload = {
      blob,
      updatedAt: meta.updatedAt,
      tick: meta.tick,
      credits: meta.credits,
      rating: meta.rating,
      faction: meta.faction,
      name: meta.name,
    };

    const res = await deps.transport.putSave(code, payload);
    if (res.status === 'error') {
      return { status: 'error', reason: 'transport', message: res.message };
    }
    return { status: 'ok', code };
  },

  /**
   * Pull the save at `code` into a fresh, clearly-named local slot and make it
   * active (restoring the live stores). Never overwrites an existing slot in
   * place — importSlot allocates a new id.
   */
  async pull(code: string): Promise<PullResult> {
    if (!deps.enabled) return { status: 'error', reason: 'disabled' };

    const res = await deps.transport.getSave(code);
    if (res.status === 'not-found') return { status: 'not-found' };
    if (res.status === 'error') {
      return { status: 'error', reason: 'transport', message: res.message };
    }

    const slotId = Persistence.importSlot(res.payload.blob, cloudSlotName(code));
    if (!slotId) return { status: 'error', reason: 'import' };

    // Make the imported slot active and restore it into the live stores.
    Persistence.load(slotId);
    const meta = Persistence.listSlots().find((s) => s.id === slotId);
    // importSlot just succeeded, so meta is present; fall back defensively.
    if (!meta) return { status: 'error', reason: 'import' };
    return { status: 'ok', slotId, meta };
  },

  /**
   * Read the remote metadata for `code` WITHOUT importing anything. Used to
   * drive the conflict prompt before a destructive push/pull (slice #6).
   */
  async peek(code: string): Promise<PeekResult> {
    if (!deps.enabled) return { status: 'error', message: 'cloud sync disabled' };

    const res = await deps.transport.getSave(code);
    if (res.status === 'not-found') return { status: 'not-found' };
    if (res.status === 'error') return { status: 'error', message: res.message };

    const { blob: _blob, ...meta } = res.payload;
    void _blob;
    return { status: 'ok', meta };
  },
};
