# Regenerating the LLM file-content pool

The prose you read on breached servers (memos, dossiers, ledgers, …) comes from
an **offline pre-generated** pool, not from any runtime API call. A dev-only
script calls Claude once via the Batch API and writes a static, committed pool;
the game then serves it deterministically and fully offline.

- **Pool (committed, bundled):** `src/data/fileContentPool.generated.ts`
- **Generator (dev-only, not bundled):** `scripts/gen-file-contents.ts`
- **Pure logic (typechecked + unit-tested):** `src/engine/FileContentGen.ts`
- **What to generate:** `src/data/contentSpecs.ts`
- **Runtime consumer:** `FileSystemEngine.buildFiles` (falls back to the
  hand-written templates for anything the pool doesn't cover)

> There is **no** API key in the app bundle and **no** network call at play time.
> Regeneration is a manual dev step; the result is committed as static text.

## Prerequisites

- A funded Anthropic API key (https://console.anthropic.com).
- Dev dependencies installed: `npm install` (pulls `@anthropic-ai/sdk` + `tsx`).

## Run it (Windows / PowerShell)

```powershell
# 1. Set the key for THIS terminal session (gone when you close it).
#    Do NOT use `setx` — that writes the key permanently to the registry.
$env:ANTHROPIC_API_KEY = "sk-ant-..."

# 2. Generate — overwrites src/data/fileContentPool.generated.ts
npm run gen:files

# 3. Verify with the real pool (both must be green, no key needed here)
npm test
npm run build
```

`cmd.exe` instead of PowerShell: use `set ANTHROPIC_API_KEY=sk-ant-...` for step 1.

> The inline form `ANTHROPIC_API_KEY=... npm run gen:files` is **bash-only** and
> will not work in PowerShell or cmd — set the variable first, as above.

## What happens

- One Batch job with one request per template in `contentSpecs.ts` (currently
  22), model `claude-sonnet-4-6`, cached system prompt, structured JSON output.
- The script polls every 15 s and prints `…batch … processing` until it ends
  (usually minutes; up to 1 h per the API).
- On finish it prints `Accepted N bodies … / Dropped M invalid bodies` and
  `Wrote …fileContentPool.generated.ts`.
- **Cost:** roughly ~2 USD for a full run (Sonnet 4.6 over Batch, ~50% off).

Any body that contains a placeholder token outside the whitelist is **dropped
automatically** (listed under "Dropped") — it never reaches the committed pool.

## Curate & commit

Open `src/data/fileContentPool.generated.ts` and read a sample across server
types. It's a JSON structure keyed by server type; to cull a dud, delete that
one body string from its array. Re-run `npm test` after edits, then:

```powershell
git add src/data/fileContentPool.generated.ts
git commit -m "FILES: regenerate LLM file-content pool"
git push
```

## Changing what gets generated

Edit `src/data/contentSpecs.ts`:

- `VARIANTS_PER_TEMPLATE` — how many distinct bodies per template (default 10).
- `BASES` — which document templates exist per server type. Keep these in sync
  with the template `base` names in `FileSystemEngine`'s `TEMPLATES`, so a
  generated body can stand in for a real template.

To adjust tone/format, edit `SYSTEM_PROMPT` in `src/engine/FileContentGen.ts`.

## Rules the generated prose must follow (enforced)

Bodies may only use these placeholder tokens; the engine substitutes them at
runtime and the generator's validator rejects anything else:

| Token         | Substituted with                                        |
| ------------- | ------------------------------------------------------- |
| `{{SUBJECT}}` | The file's subject-of-record (the contract's target)    |
| `{{NAME}}`    | An unrelated seeded decoy name                          |
| `{{IBAN}}`    | A seeded decoy IBAN                                     |
| `{{AMOUNT}}`  | A seeded decoy credit figure (`¢…`)                     |

The `subject of record` footer stays **engine-injected**, never authored by the
model — that's what keeps the file-puzzle (`cat` to find the target) intact.

## Regenerate only one sector

To reroll a single server type without touching the others, pass `--only`
(note the `--` so npm forwards the flag to the script):

```powershell
npm run gen:files -- --only bank
```

- Multiple sectors: `--only bank,corporate` or repeat `--only bank --only isp`.
- Only the named sectors are sent to the API; the fresh bodies are **merged**
  into the committed pool, so every other sector's bodies stay exactly as they
  were. (A run with no `--only` regenerates everything and overwrites.)
- Unknown type names are rejected up front with the list of valid ones.
- Valid server types are whatever `data/contentSpecs.ts` defines — currently:
  `bank`, `government`, `academic`, `corporate`, `isp`, `darknet`.

Cost scales down with the smaller batch (a single sector is a few templates,
well under a dollar).

## Identity-record prose (`record_*` templates)

The identity graph's records (civil / criminal / academic / financial) surfaced
on the global-database and bank hosts can carry an optional LLM-authored
*preamble* above their engine-rendered structured fields. These live in
`data/contentSpecs.ts` as extra template bases:

- `record_civil`, `record_criminal` under `government`
- `record_academic` under `academic`
- `record_financial` under `bank`

They generate exactly like any other template. The structured record fields
(SSN, convictions, balance, …) and the subject-of-record stay **engine-injected**
— a pool body only adds flavour prose and may reference the record via
`{{SUBJECT}}`. With an empty pool (the shipped default) records render with no
preamble, so the game plays fine before any generation run.

Regenerate just these with, e.g., `npm run gen:files -- --only government,academic,bank`.
