import { describe, it, expect } from 'vitest';
import {
  validateBody,
  buildRequests,
  parseBodies,
  customIdFor,
  emitPoolSource,
  runGeneration,
  type BatchGenClient,
  type BatchRequest,
  type BatchResult,
  type ContentSpec,
} from './FileContentGen';

describe('validateBody', () => {
  it('accepts a body using only whitelisted tokens', () => {
    const r = validateBody('memo re {{SUBJECT}} from {{NAME}}, amt {{AMOUNT}} {{IBAN}}');
    expect(r.ok).toBe(true);
  });

  it('rejects a body with a non-whitelisted placeholder', () => {
    const r = validateBody('hello {{SUBJECT}} and {{FOO}}');
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('FOO');
  });

  it('rejects an empty body', () => {
    expect(validateBody('   ').ok).toBe(false);
  });
});

describe('parseBodies', () => {
  it('parses a JSON array of strings', () => {
    expect(parseBodies('["a","b"]')).toEqual(['a', 'b']);
  });

  it('accepts a { bodies: [...] } wrapper and drops non-strings', () => {
    expect(parseBodies('{"bodies":["a",2,"b"]}')).toEqual(['a', 'b']);
  });

  it('returns nothing for null or unparseable text', () => {
    expect(parseBodies(null)).toEqual([]);
    expect(parseBodies('not json')).toEqual([]);
  });
});

describe('buildRequests', () => {
  it('makes one request per spec with a stable custom id', () => {
    const specs: ContentSpec[] = [
      { serverType: 'bank', templateBase: 'audit_q3', count: 3 },
      { serverType: 'isp', templateBase: 'routing_table', count: 2 },
    ];
    const reqs = buildRequests(specs);
    expect(reqs.map((r) => r.customId)).toEqual([
      customIdFor('bank', 'audit_q3'),
      customIdFor('isp', 'routing_table'),
    ]);
    // Shared, cacheable system prompt across all requests.
    expect(new Set(reqs.map((r) => r.system)).size).toBe(1);
  });
});

/** Fake batch client: echoes canned results, and matters most because it
 *  returns them OUT OF ORDER — proving runGeneration matches by custom_id. */
function fakeClient(byId: Record<string, string | null>): BatchGenClient {
  let captured: BatchRequest[] = [];
  return {
    async submit(requests) {
      captured = requests;
      return 'batch_test';
    },
    async awaitResults(): Promise<BatchResult[]> {
      // Deliberately reverse to simulate unordered batch results.
      return captured
        .map((r) => ({ customId: r.customId, text: byId[r.customId] ?? null }))
        .reverse();
    },
  };
}

describe('runGeneration', () => {
  const specs: ContentSpec[] = [
    { serverType: 'bank', templateBase: 'audit_q3', count: 2 },
    { serverType: 'isp', templateBase: 'routing_table', count: 2 },
  ];

  it('assembles a pool keyed by server type, matching results by custom id', async () => {
    const client = fakeClient({
      [customIdFor('bank', 'audit_q3')]: JSON.stringify([
        'audit on {{SUBJECT}} flagged {{AMOUNT}}',
        'second audit re {{SUBJECT}}',
      ]),
      [customIdFor('isp', 'routing_table')]: JSON.stringify([
        'peer route for {{SUBJECT}}',
      ]),
    });
    const { pool, dropped } = await runGeneration(client, specs);
    expect(dropped).toHaveLength(0);
    expect(pool.bank?.map((b) => b.templateBase)).toEqual(['audit_q3', 'audit_q3']);
    expect(pool.isp).toHaveLength(1);
    // Each body gets a hash.
    expect(pool.bank?.[0]!.hash).toBeTruthy();
  });

  it('drops invalid bodies with a reason and keeps the valid ones', async () => {
    const client = fakeClient({
      [customIdFor('bank', 'audit_q3')]: JSON.stringify([
        'good {{SUBJECT}}',
        'bad {{OOPS}}',
      ]),
      [customIdFor('isp', 'routing_table')]: JSON.stringify([]),
    });
    const { pool, dropped } = await runGeneration(client, specs);
    expect(pool.bank).toHaveLength(1);
    expect(dropped).toHaveLength(1);
    expect(dropped[0]!.reason).toContain('OOPS');
  });
});

describe('emitPoolSource', () => {
  it('renders a typed, importable module', () => {
    const src = emitPoolSource({
      bank: [{ templateBase: 'audit_q3', body: 'x {{SUBJECT}}', hash: 'abc' }],
    });
    expect(src).toContain("import type { FileContentPool }");
    expect(src).toContain('export const FILE_CONTENT_POOL');
    expect(src).toContain('AUTO-GENERATED');
  });
});
