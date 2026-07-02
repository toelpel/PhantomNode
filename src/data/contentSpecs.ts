import type { ContentSpec } from '../engine/FileContentGen';

/**
 * What the offline generator (scripts/gen-file-contents.ts) asks Claude to
 * write: one entry per (server type, document template), each yielding `count`
 * distinct variants. The template bases mirror the hand-written templates in
 * FileSystemEngine so a generated body can stand in for any of them.
 *
 * The 2026 expansion types (cloud/exchange/iot/mesh) reuse a core type's
 * templates at runtime and are intentionally omitted here — servers of those
 * types fall back to the templates until/unless the pool is extended.
 */
const BASES: Record<string, string[]> = {
  bank: ['account_balance', 'wire_transfers', 'audit_q3', 'beneficiary'],
  government: ['classified_index', 'surveillance_q3', 'personnel'],
  academic: ['student_records', 'thesis_draft', 'grades_2026', 'disciplinary'],
  corporate: ['employee_records', 'executive_contracts', 'rd_phase4', 'payroll_q3'],
  isp: ['routing_table', 'session_log', 'peer_handshake'],
  darknet: ['drop_manifest', 'broker_ledger', 'ghost_routes', 'safe_keys'],
};

/** How many distinct variants to request per template. */
export const VARIANTS_PER_TEMPLATE = 10;

export const CONTENT_SPECS: ContentSpec[] = Object.entries(BASES).flatMap(
  ([serverType, bases]) =>
    bases.map((templateBase) => ({
      serverType: serverType as ContentSpec['serverType'],
      templateBase,
      count: VARIANTS_PER_TEMPLATE,
    })),
);
