/**
 * Dev-only generator for the LLM-authored file-content pool.
 *
 *   ANTHROPIC_API_KEY=… npm run gen:files
 *
 * Adapts the Anthropic Batch API to the SDK-free {@link BatchGenClient} in
 * src/engine/FileContentGen.ts, runs generation over CONTENT_SPECS, validates
 * every body, and writes the committed pool module. This file is intentionally
 * NOT part of tsconfig (not typechecked in `tsc -b`) and NOT bundled — it needs
 * `@anthropic-ai/sdk` + `tsx`, which are dev-only. No key ever ships in the app.
 *
 * See issue #51 for the run/curate step.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import {
  runGeneration,
  emitPoolSource,
  parseOnlyFlag,
  filterSpecs,
  mergePool,
  availableTypes,
  type BatchGenClient,
  type BatchRequest,
  type BatchResult,
} from '../src/engine/FileContentGen';
import { CONTENT_SPECS } from '../src/data/contentSpecs';
import { FILE_CONTENT_POOL as EXISTING_POOL } from '../src/data/fileContentPool.generated';

const MODEL = 'claude-sonnet-4-6';
const MAX_TOKENS = 8000;
const POLL_MS = 15_000;

// JSON array of body strings — structured output so parsing is clean.
const OUTPUT_SCHEMA = {
  type: 'array',
  items: { type: 'string' },
} as const;

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const batchClient: BatchGenClient = {
  async submit(requests: BatchRequest[]): Promise<string> {
    const batch = await client.messages.batches.create({
      requests: requests.map((r) => ({
        custom_id: r.customId,
        params: {
          model: MODEL,
          max_tokens: MAX_TOKENS,
          // Cache the shared system prefix so repeated requests bill at read rates.
          system: [
            { type: 'text', text: r.system, cache_control: { type: 'ephemeral' } },
          ],
          output_config: { format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
          messages: [{ role: 'user', content: r.user }],
        },
      })),
    });
    return batch.id;
  },

  async awaitResults(batchId: string): Promise<BatchResult[]> {
    // Poll until the batch has ended.
    for (;;) {
      const batch = await client.messages.batches.retrieve(batchId);
      if (batch.processing_status === 'ended') break;
      process.stdout.write(
        `  …batch ${batchId} ${batch.processing_status} ` +
          `(${batch.request_counts.processing} processing)\n`,
      );
      await sleep(POLL_MS);
    }
    const out: BatchResult[] = [];
    for await (const entry of await client.messages.batches.results(batchId)) {
      let text: string | null = null;
      if (entry.result.type === 'succeeded') {
        const block = entry.result.message.content.find((b) => b.type === 'text');
        text = block && block.type === 'text' ? block.text : null;
      }
      out.push({ customId: entry.custom_id, text });
    }
    return out;
  },
};

async function main(): Promise<void> {
  // `--only bank,corporate` rerolls just those sectors and merges into the
  // existing pool; no flag regenerates everything and overwrites.
  const only = parseOnlyFlag(process.argv.slice(2));
  if (only) {
    const avail = availableTypes(CONTENT_SPECS);
    const unknown = only.filter((t) => !avail.includes(t));
    if (unknown.length > 0) {
      console.error(
        `Unknown server type(s): ${unknown.join(', ')}.\nAvailable: ${avail.join(', ')}`,
      );
      process.exitCode = 1;
      return;
    }
  }

  const specs = filterSpecs(CONTENT_SPECS, only);
  console.log(
    only
      ? `Rerolling ${only.join(', ')} — ${specs.length} templates via ${MODEL} (Batch API)…`
      : `Generating all ${specs.length} document templates via ${MODEL} (Batch API)…`,
  );

  const { pool: fresh, dropped } = await runGeneration(batchClient, specs);
  // Scoped run: overlay the rerolled sectors onto the committed pool, keeping
  // every other sector's bodies. Full run: use the fresh pool as-is.
  const pool = only ? mergePool(EXISTING_POOL, fresh) : fresh;

  const total = Object.values(pool).reduce((n, bodies) => n + (bodies?.length ?? 0), 0);
  console.log(`Pool now holds ${total} bodies across ${Object.keys(pool).length} server types.`);
  if (dropped.length > 0) {
    console.warn(`Dropped ${dropped.length} invalid bodies:`);
    for (const d of dropped) console.warn(`  - ${d.customId}: ${d.reason}`);
  }

  const here = dirname(fileURLToPath(import.meta.url));
  const outPath = join(here, '..', 'src', 'data', 'fileContentPool.generated.ts');
  writeFileSync(outPath, emitPoolSource(pool), 'utf8');
  console.log(`Wrote ${outPath}. Review, run the test suite, then commit.`);
}

main().catch((err) => {
  console.error(err);
  // Set the code and let the loop drain — process.exit() here races libuv's
  // teardown against the SDK's keep-alive sockets and aborts on Windows.
  process.exitCode = 1;
});
