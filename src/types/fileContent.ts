import type { ServerType } from './network';

/**
 * The only placeholder tokens a generated file body may contain. The engine
 * substitutes each one with a seeded procedural value at build time
 * (`substitutePlaceholders`), and the Slice-2 generator's validator rejects any
 * body carrying a token outside this list — so a body can never smuggle
 * un-substitutable text to the player.
 *
 * - `SUBJECT` → the file's subject-of-record (kept consistent within a file so
 *   a body may reference the record it's about).
 * - `NAME` / `IBAN` / `AMOUNT` → fresh seeded decoy values per occurrence.
 */
export const PLACEHOLDER_TOKENS = ['SUBJECT', 'NAME', 'IBAN', 'AMOUNT'] as const;
export type PlaceholderToken = (typeof PLACEHOLDER_TOKENS)[number];

/** Matches `{{TOKEN}}` — token is captured for whitelist checks/substitution. */
export const PLACEHOLDER_RE = /\{\{([A-Z_]+)\}\}/g;

export interface PoolBody {
  /** Which server-type template this body is a variant of (e.g. `audit_q3`). */
  templateBase: string;
  /** Prose containing only {{TOKEN}} placeholders from {@link PLACEHOLDER_TOKENS}. */
  body: string;
  /** Content hash for dedup / regen diffing. */
  hash: string;
}

/**
 * LLM-authored flavour bodies, keyed by server type. Empty until the Slice-3
 * generator run fills it; `FileSystemEngine.buildFiles` falls back to the
 * hand-written templates for any (type, template) the pool doesn't cover, so
 * the game plays with or without a populated pool.
 */
export type FileContentPool = Partial<Record<ServerType, PoolBody[]>>;
