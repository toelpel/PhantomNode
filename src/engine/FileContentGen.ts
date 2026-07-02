import type { ServerType } from '../types/network';
import {
  PLACEHOLDER_RE,
  PLACEHOLDER_TOKENS,
  type FileContentPool,
} from '../types/fileContent';
import { hashString } from './rng';

/**
 * Offline content-generation logic — pure and SDK-free, so it lives in `src`
 * (typechecked + unit-tested by the normal suite). The thin adapter in
 * scripts/gen-file-contents.ts wires the real Anthropic Batch API to the
 * {@link BatchGenClient} interface and runs {@link runGeneration}. Nothing here
 * imports the SDK or needs an API key — the build and tests stay green without
 * either.
 */

const WHITELIST = new Set<string>(PLACEHOLDER_TOKENS);

export interface ContentSpec {
  serverType: ServerType;
  /** Which document template this covers (e.g. `audit_q3`). */
  templateBase: string;
  /** How many distinct variants to request. */
  count: number;
}

/** A single batch request the generator will submit (model/effort/output-format
 *  live in the adapter, which owns the SDK-specific params). */
export interface BatchRequest {
  customId: string;
  system: string;
  user: string;
}

/** A single batch result, keyed back to its request by `customId`. */
export interface BatchResult {
  customId: string;
  /** The model's text output (a JSON array of body strings), or null on error. */
  text: string | null;
}

/**
 * The minimal batch surface the generator drives. The real Anthropic Batch API
 * (`client.messages.batches.create/retrieve/results`) is adapted to this in the
 * scripts entry; tests supply a fake. `awaitResults` is expected to poll until
 * the batch has ended.
 */
export interface BatchGenClient {
  submit(requests: BatchRequest[]): Promise<string>;
  awaitResults(batchId: string): Promise<BatchResult[]>;
}

/**
 * Stable custom id for a (server type, template) request. The Batch API
 * constrains custom_id to `^[a-zA-Z0-9_-]{1,64}$`, so the separator is `-`
 * (a `:` is rejected). Server types are plain words and template bases use
 * `_`/digits, so this stays collision-free — and it's only ever built and
 * looked up via this function, never parsed back apart.
 */
export function customIdFor(serverType: ServerType, templateBase: string): string {
  return `${serverType}-${templateBase}`;
}

/**
 * Reject any body carrying a placeholder token outside the whitelist (or an
 * empty body). This is the gate that guarantees the shipped pool only contains
 * bodies the engine can fully substitute.
 */
export function validateBody(body: string): { ok: boolean; reason?: string } {
  if (!body.trim()) return { ok: false, reason: 'empty body' };
  const bad = new Set<string>();
  for (const m of body.matchAll(PLACEHOLDER_RE)) {
    const token = m[1]!;
    if (!WHITELIST.has(token)) bad.add(token);
  }
  if (bad.size > 0) {
    return {
      ok: false,
      reason: `non-whitelisted placeholder(s): ${[...bad].join(', ')}`,
    };
  }
  return { ok: true };
}

/** The cached system prompt — world bible + hard format rules. Kept stable so
 *  prompt caching bills the shared prefix at read rates across every request. */
export const SYSTEM_PROMPT = [
  'You write in-fiction file contents for PHANTOM NODE, a cyberpunk hacking sim',
  '(a modern successor to Uplink). Tone: terminal-era, terse, plausible, a little',
  'noir. Factions in the world: HELIX (cyan corporate), VANCE (orange corporate),',
  'and the ghost operator GHOST_7. The player is a hacker reading files they just',
  'exfiltrated from a breached server.',
  '',
  'HARD RULES — a body is rejected if it breaks any of these:',
  '- Use ONLY these placeholder tokens where dynamic data belongs, verbatim with',
  '  double braces: {{SUBJECT}} (the person/record the file is about),',
  '  {{NAME}} (an unrelated person), {{IBAN}}, {{AMOUNT}}. No other {{...}} tokens.',
  '- Do NOT invent real-looking full names, IBANs, or amounts — use the tokens.',
  '- Reference {{SUBJECT}} at least once so the record is identifiable in the body.',
  '- Plain text only. No markdown, no code fences, no leading/trailing commentary.',
  '- Keep each body under ~1200 characters.',
].join('\n');

/** Build one request per spec, asking for `count` distinct variants as JSON. */
export function buildRequests(specs: ContentSpec[]): BatchRequest[] {
  return specs.map((s) => ({
    customId: customIdFor(s.serverType, s.templateBase),
    system: SYSTEM_PROMPT,
    user: [
      `Server type: ${s.serverType}`,
      `Document kind: ${s.templateBase}`,
      `Write ${s.count} DISTINCT variants of this document, each a plausible,`,
      'self-contained file body following every hard rule.',
      'Return a JSON array of strings — one string per body, nothing else.',
    ].join('\n'),
  }));
}

/** Parse a result's text into candidate body strings. Accepts a bare JSON array
 *  or a `{ "bodies": [...] }` wrapper; anything else yields no bodies. */
export function parseBodies(text: string | null): string[] {
  if (!text) return [];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  const arr: unknown = Array.isArray(data)
    ? data
    : isRecord(data) && Array.isArray(data.bodies)
      ? data.bodies
      : [];
  return (arr as unknown[]).filter((x): x is string => typeof x === 'string');
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Distinct server types present in a spec list (for `--only` validation). */
export function availableTypes(specs: ContentSpec[]): string[] {
  return [...new Set(specs.map((s) => s.serverType))];
}

/**
 * Restrict the spec list to the requested server types. `onlyTypes` null/empty
 * means "all" (a full run). Used by the generator's `--only <type>` flag to
 * reroll a single sector.
 */
export function filterSpecs(
  specs: ContentSpec[],
  onlyTypes: readonly string[] | null,
): ContentSpec[] {
  if (!onlyTypes || onlyTypes.length === 0) return specs;
  const set = new Set(onlyTypes);
  return specs.filter((s) => set.has(s.serverType));
}

/**
 * Overlay freshly-generated sectors onto the existing committed pool: every key
 * in `fresh` replaces its counterpart in `base`, untouched sectors are kept.
 * This is what makes `--only bank` reroll banks without wiping every other
 * server type's bodies.
 */
export function mergePool(
  base: FileContentPool,
  fresh: FileContentPool,
): FileContentPool {
  const out: FileContentPool = { ...base };
  for (const key of Object.keys(fresh) as ServerType[]) {
    out[key] = fresh[key];
  }
  return out;
}

/**
 * Parse a `--only` flag from argv. Accepts `--only bank`, `--only=bank`,
 * comma lists (`--only bank,corporate`), and repeats. Returns the lowercased
 * server-type names, or null when the flag is absent (→ full run).
 */
export function parseOnlyFlag(args: string[]): string[] | null {
  const out: string[] = [];
  let seen = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === '--only') {
      seen = true;
      const v = args[i + 1];
      if (v !== undefined && !v.startsWith('--')) {
        out.push(...splitList(v));
        i++;
      }
    } else if (a.startsWith('--only=')) {
      seen = true;
      out.push(...splitList(a.slice('--only='.length)));
    }
  }
  return seen ? out : null;
}

function splitList(v: string): string[] {
  return v
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export interface GenerationOutcome {
  pool: FileContentPool;
  /** Bodies rejected by validation, with the reason — surfaced for curation. */
  dropped: Array<{ customId: string; reason: string }>;
}

/**
 * Submit one batch, await results, then validate + assemble the pool. Results
 * are matched back to specs by `customId` (batch results arrive unordered).
 */
export async function runGeneration(
  client: BatchGenClient,
  specs: ContentSpec[],
): Promise<GenerationOutcome> {
  const requests = buildRequests(specs);
  const batchId = await client.submit(requests);
  const results = await client.awaitResults(batchId);
  const byId = new Map(results.map((r) => [r.customId, r]));

  const pool: FileContentPool = {};
  const dropped: Array<{ customId: string; reason: string }> = [];

  for (const spec of specs) {
    const id = customIdFor(spec.serverType, spec.templateBase);
    const bodies = parseBodies(byId.get(id)?.text ?? null);
    for (const body of bodies) {
      const v = validateBody(body);
      if (!v.ok) {
        dropped.push({ customId: id, reason: v.reason ?? 'invalid' });
        continue;
      }
      (pool[spec.serverType] ??= []).push({
        templateBase: spec.templateBase,
        body,
        hash: hashString(body).toString(16),
      });
    }
  }

  return { pool, dropped };
}

/** Render the committed pool module source from a generated pool. */
export function emitPoolSource(pool: FileContentPool): string {
  return (
    `import type { FileContentPool } from '../types/fileContent';\n\n` +
    `// AUTO-GENERATED by scripts/gen-file-contents.ts — do not edit by hand.\n` +
    `export const FILE_CONTENT_POOL: FileContentPool = ${JSON.stringify(pool, null, 2)};\n`
  );
}
