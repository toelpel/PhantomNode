import type { WorldServer } from '../types/network';
import type { PingAddressDef } from '../types/pingAddress';
import { PING_ADDRESSES } from '../data/pingAddresses';
import { hopDistances } from './SensorEngine';
import { mulberry32, hashString } from './rng';

/**
 * PingEngine — `ping` as an actual diagnostic.
 *
 * For most of this project's life `ping` was not a command at all: it was an
 * easter egg wearing one. It sat in Tab-completion, advertised itself as a tool,
 * and answered every single argument with the same joke — so a player asking an
 * ordinary question ("is this address up?") got a punchline and had no way to
 * tell the two apart. This module is the tool half of the fix; the joke now
 * lives at exactly one address (see `specialFor`).
 *
 * Three rules shape everything here, and each one is a rule the rest of the
 * game already follows:
 *
 *   1. IT COSTS NOTHING. No trace, no heat, no footprint, no discovery change.
 *      Charging a player for looking around teaches them not to look around —
 *      the same reason listing is free during a cold approach.
 *
 *   2. IT NEVER NAMES A HOST YOU HAVE NOT FOUND. An address you learned from a
 *      file, a mail or a cold-approach fact is worth something, so an unknown
 *      address still *answers*. But `DiscoveryEngine` and `SensorEngine` gate
 *      who-and-what deliberately, behind hardware the player is saving up for,
 *      and a free text command must not be a side door around them.
 *
 *   3. TTL IS TAUGHT BEFORE IT IS BROKEN. Replies carry a hop count that
 *      visibly decrements with distance, so by the time one comes back reading
 *      zero the player already knows what that means. The joke only works if
 *      the tool was honest first.
 *
 * PURE: no store access, no React, no Date/Math.random. The caller passes the
 * world, the discovered set and the seed.
 */

/** Hop budget a reply starts with, as every real stack does. */
export const TTL_START = 64;

/** Echo requests sent per invocation. */
export const PROBES = 4;

/** Round-trip cost of one hop, in milliseconds. */
const HOP_MS = 6.5;

/** A reply from the machine you are sitting at. */
const LOCAL_MS = 0.3;

/**
 * Jitter is ADDITIVE and capped below one hop's cost, deliberately.
 *
 * A multiplicative wobble would let a four-hop host out-run a five-hop one on
 * an unlucky seed, and then the latency is decoration rather than a reading —
 * the player would learn, correctly, to ignore it. Capping the noise under
 * `HOP_MS` makes "farther is slower" true for every seed, which is the only
 * form in which the number is worth printing.
 */
const JITTER_MS = HOP_MS * 0.6;

/**
 * The first probe pays for route setup, so it is the slow one.
 *
 * Deliberately outside the monotonicity guarantee above: every real ping opens
 * with an outlier, and a player who has ever used one reads its absence as the
 * simulation being thin.
 */
const FIRST_PROBE_FACTOR = 1.8;

// ── addresses ───────────────────────────────────────────────────────────────

export const LOOPBACK = '127.0.0.1';

/**
 * Spellings that mean the same address, derived from the catalog.
 *
 * Applied BEFORE anything else looks at the token, which is what makes
 * `ping localhost` and `ping 127.0.0.1` the same event rather than two.
 */
const ALIASES: Record<string, string> = Object.fromEntries(
  PING_ADDRESSES.flatMap((def) =>
    (def.aliases ?? []).map((a) => [a.toLowerCase(), def.address] as const),
  ),
);

const BY_ADDRESS: Record<string, PingAddressDef> = Object.fromEntries(
  PING_ADDRESSES.map((def) => [def.address, def] as const),
);

/**
 * A dotted quad, or null.
 *
 * Octets are parsed and re-joined rather than string-matched, so `08.08.08.08`
 * and `8.8.8.8` cannot be two different addresses — otherwise a padded form
 * would slip past both the special table and the world's own hosts.
 */
export function parseIpv4(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    octets.push(n);
  }
  return octets.join('.');
}

/** Resolve a typed token to a canonical address, or null if it is not one. */
export function canonicalise(token: string): string | null {
  const t = token.trim().toLowerCase();
  if (!t) return null;
  const aliased = ALIASES[t];
  if (aliased) return aliased;
  return parseIpv4(t);
}

/** The catalog entry for an address, or null for an ordinary one. */
export function specialFor(address: string): PingAddressDef | null {
  return BY_ADDRESS[address] ?? null;
}

/**
 * Every canonical address the catalog claims.
 *
 * Read by the procgen IP generator, which will not deal one. That is the
 * mechanism — a generated host holding a catalog address would silently eat
 * the egg, and detecting the clash afterwards is strictly worse than never
 * creating it.
 */
export const RESERVED_ADDRESSES: readonly string[] = PING_ADDRESSES.map((d) => d.address);

/** True for an address the world is not allowed to hand out. */
export function isReserved(ip: string): boolean {
  const canonical = parseIpv4(ip);
  return canonical !== null && RESERVED_ADDRESSES.includes(canonical);
}

// ── measurement ─────────────────────────────────────────────────────────────

/**
 * The honest part of the latency: distance, with no noise on it.
 *
 * Exposed because it is the thing worth asserting — strictly increasing in
 * hops, no seed involved, nothing to be flaky about.
 */
export function baseLatencyMs(hops: number): number {
  return hops <= 0 ? LOCAL_MS : HOP_MS * hops;
}

/** TTL as it arrives back, one hop spent per relay crossed. */
export function ttlFor(hops: number): number {
  return Math.max(0, TTL_START - Math.max(0, hops));
}

/**
 * One probe's round trip. Same host, same seed, same number — a reload that
 * moved the wire would read as a bug.
 */
export function latencyMs(hops: number, seed: number, probe: number): number {
  const rng = mulberry32((seed ^ ((probe + 1) * 0x9e3779b9)) >>> 0);
  const jitter = rng() * JITTER_MS;
  const base = baseLatencyMs(hops) + jitter;
  const ms = probe === 0 ? base * FIRST_PROBE_FACTOR : base;
  return Math.round(ms * 10) / 10;
}

/** Every probe's round trip, in order. */
export function latencies(hops: number, seed: number): number[] {
  return Array.from({ length: PROBES }, (_, i) => latencyMs(hops, seed, i));
}

// ── classification ──────────────────────────────────────────────────────────

export type PingVerdict =
  /** No argument. */
  | { kind: 'usage' }
  /** A special address: the shell answers, not the wire. */
  | { kind: 'special'; address: string; def: PingAddressDef }
  /** A host on the wire. `named` is false for one the player has not found. */
  | {
      kind: 'host';
      address: string;
      name: string | null;
      hops: number;
      ttl: number;
      times: number[];
    }
  /** A host with no wire back to the gateway. */
  | { kind: 'unreachable'; address: string }
  /** A syntactically fine address that is allocated to nothing. */
  | { kind: 'silent'; address: string }
  /** Neither an address nor a host name the player knows. */
  | { kind: 'unknown'; token: string };

export interface PingWorld {
  servers: WorldServer[];
  discoveredIds: string[];
  worldSeed: number;
  /** The node measurements are taken from. */
  gatewayId?: string;
}

/**
 * What the player's argument turns out to be.
 *
 * Name resolution is restricted to DISCOVERED hosts on purpose: a host's name
 * is exactly the information the scanner ladder sells, so letting the shell
 * resolve one for free would undercut the hardware. An address, by contrast,
 * always answers — an address is something the player had to obtain.
 */
export function classify(tokens: string[], world: PingWorld): PingVerdict {
  const raw = tokens.join(' ').trim();
  if (!raw) return { kind: 'usage' };

  const gatewayId = world.gatewayId ?? 'gateway';
  const address = canonicalise(tokens[0] ?? '');

  if (address) {
    const def = specialFor(address);
    if (def) return { kind: 'special', address, def };
    const server = world.servers.find((s) => parseIpv4(s.ip) === address);
    if (!server) return { kind: 'silent', address };
    return measure(server, world, gatewayId, world.discoveredIds.includes(server.id));
  }

  // Not an address. A name, then — but only one the player has already found.
  const known = new Set(world.discoveredIds);
  const id = (tokens[0] ?? '').toLowerCase();
  const name = raw.toLowerCase();
  const server = world.servers.find(
    (s) => known.has(s.id) && (s.id.toLowerCase() === id || s.name.toLowerCase() === name),
  );
  if (!server) return { kind: 'unknown', token: raw };
  return measure(server, world, gatewayId, true);
}

function measure(
  server: WorldServer,
  world: PingWorld,
  gatewayId: string,
  named: boolean,
): PingVerdict {
  const address = parseIpv4(server.ip) ?? server.ip;
  const hops = hopDistances(world.servers, gatewayId)[server.id];
  if (hops === undefined) return { kind: 'unreachable', address };
  const seed = (hashString(server.id) ^ world.worldSeed) >>> 0;
  return {
    kind: 'host',
    address,
    name: named ? server.name : null,
    hops,
    ttl: ttlFor(hops),
    times: latencies(hops, seed),
  };
}

// ── output ──────────────────────────────────────────────────────────────────

export interface PingLine {
  text: string;
  /**
   * How long the wire took, for pacing. Present on anything the reveal should
   * wait for — including a timeout, which is the longest wait of all.
   */
  ms?: number;
  /**
   * True only for an actual echo reply.
   *
   * Kept separate from `ms` because the two answer different questions and one
   * field cannot do both: a timeout has a duration and is emphatically not a
   * reply, and when the shell toned by `ms` alone it drew "no answer" in the
   * same bright green as "answered".
   */
  reply?: boolean;
}

const fmt = (ms: number) => ms.toFixed(1);

/**
 * The transcript.
 *
 * A `special` verdict prints the same `PING …` header as anything else and
 * then whatever its catalog entry says — with one exception, the entry that
 * carries no `reply` because its answer depends on live state. That one is the
 * shell's to build, and this module says so by handing back only the header.
 */
export function transcript(verdict: PingVerdict): PingLine[] {
  switch (verdict.kind) {
    case 'usage':
      return [{ text: 'ping: usage: ping <address | known host>' }];

    case 'unknown':
      return [{ text: `ping: ${verdict.token}: Name or service not known` }];

    case 'unreachable':
      return [
        { text: `PING ${verdict.address} — 56 bytes` },
        { text: 'ping: connect: Network is unreachable' },
        { text: '  nothing on your wire relays to it.' },
      ];

    case 'silent': {
      const out: PingLine[] = [{ text: `PING ${verdict.address} — 56 bytes` }];
      for (let i = 0; i < PROBES; i++) {
        out.push({ text: `Request timeout for icmp_seq=${i + 1}`, ms: 900 });
      }
      out.push({ text: '' });
      out.push({ text: `--- ${verdict.address} ping statistics ---` });
      out.push({
        text: `${PROBES} packets transmitted, 0 received, 100% packet loss`,
      });
      return out;
    }

    case 'special': {
      const head: PingLine[] = [{ text: `PING ${verdict.address} — 56 bytes` }];
      if (!verdict.def.reply) return head;
      // A reply line carries a round trip so the reveal is paced by it; the
      // prose underneath is prose, and gets prose pacing.
      return [
        ...head,
        ...verdict.def.reply.map((text) => ({
          text,
          ...(text.startsWith('64 bytes') ? { ms: 40 } : {}),
        })),
      ];
    }

    case 'host': {
      // The name goes on the header only, and only when the player has already
      // found this host. An undiscovered host's transcript is the same
      // measurement with nothing identifying in it.
      const head = verdict.name
        ? `PING ${verdict.name} (${verdict.address}) — 56 bytes`
        : `PING ${verdict.address} — 56 bytes`;
      const out: PingLine[] = [{ text: head }];
      for (let i = 0; i < verdict.times.length; i++) {
        const ms = verdict.times[i]!;
        out.push({
          text: `64 bytes from ${verdict.address}: icmp_seq=${i + 1} ttl=${verdict.ttl}  time=${fmt(ms)} ms`,
          ms,
          reply: true,
        });
      }
      const times = verdict.times;
      const min = Math.min(...times);
      const max = Math.max(...times);
      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      out.push({ text: '' });
      out.push({ text: `--- ${verdict.address} ping statistics ---` });
      out.push({
        text: `${PROBES} packets transmitted, ${PROBES} received, 0% packet loss`,
      });
      out.push({
        text: `rtt min/avg/max = ${fmt(min)}/${fmt(avg)}/${fmt(max)} ms · ${verdict.hops} hop${verdict.hops === 1 ? '' : 's'} out`,
      });
      return out;
    }
  }
}

// ── pacing ──────────────────────────────────────────────────────────────────

/**
 * Total wall-clock the reveal may take.
 *
 * Held under the cue's own duration on purpose: when the cue ends the terminal
 * drops back to a static render, so a transcript still mid-reveal would snap
 * to fully-printed in front of the player.
 */
export const STREAM_BUDGET_MS = 4600;

const MIN_GAP_MS = 150;
const MAX_GAP_MS = 900;
const PROSE_GAP_MS = 320;

/**
 * How long to wait before each line appears.
 *
 * Derived from the measurement rather than from a fixed script, which is the
 * whole point: the gaps and the numbers in the text have to agree, or the
 * pacing is a separate fiction sitting on top of the readings.
 */
export function streamGaps(lines: PingLine[]): number[] {
  const gaps: number[] = [];
  let spent = 0;
  for (const l of lines) {
    const want =
      l.ms === undefined
        ? PROSE_GAP_MS
        : Math.max(MIN_GAP_MS, Math.min(MAX_GAP_MS, MIN_GAP_MS + l.ms * 2.5));
    const gap = Math.max(0, Math.min(want, STREAM_BUDGET_MS - spent));
    spent += gap;
    gaps.push(Math.round(gap));
  }
  return gaps;
}

export const PingEngine = {
  TTL_START,
  PROBES,
  LOOPBACK,
  parseIpv4,
  canonicalise,
  specialFor,
  isReserved,
  RESERVED_ADDRESSES,
  baseLatencyMs,
  ttlFor,
  latencyMs,
  latencies,
  classify,
  transcript,
  streamGaps,
};
