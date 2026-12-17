# Phantom Node — Cloud Save Worker

The backend for **account-free "Node Transfer" cloud save sync** (PRD #87). One
Cloudflare Worker + one KV namespace. The transfer code *is* the key — no login,
no user table.

This directory lives **outside `src/`** on purpose: it is not part of the Vite
bundle or the app's TypeScript build. Deploy it independently with `wrangler`.

## Routes

| Method | Path          | Body / Result                                      |
| ------ | ------------- | -------------------------------------------------- |
| `PUT`  | `/save/:code` | `SavePayload` JSON → `204` (upsert)                |
| `GET`  | `/save/:code` | `200 SavePayload` \| `404 {"error":"unknown_code"}` |
| `OPTIONS` | any        | `204` CORS preflight                                |

`SavePayload = { blob, updatedAt, tick, credits, rating, faction, name }`. The
`blob` is the opaque `Persistence.exportSlot` string; the Worker never parses it.

Guards: transfer-code format validation, a 512 KB body ceiling, and an
approximate per-code write limiter (20 writes / 60 s) to blunt abuse. CORS is
open (`*`) — the save carries no PII and enumeration is prevented by ~50 bits of
code entropy.

## Local verification (no deploy needed)

Start the dev server. `wrangler` only finds its config in the current directory,
so either `cd worker` first or pass `--config`:

```powershell
# from the repo root
npm i -D wrangler
npx wrangler dev --config worker/wrangler.toml   # e.g. http://localhost:8787
# ...or:  cd worker; npx wrangler dev
```

In a second terminal — **PowerShell note:** `curl` is an alias for
`Invoke-WebRequest` here and does NOT accept `-X` / `-d`. Use PowerShell-native
`Invoke-RestMethod` (cleanest) or call the real `curl.exe`:

```powershell
# Invoke-RestMethod (native). The body needs ALL fields or the Worker returns 422.
$body = @{ blob='hi'; updatedAt=1; tick=10; credits=100; rating=1; faction='neutral'; name='Test' } | ConvertTo-Json

Invoke-RestMethod -Method Put -Uri http://localhost:8787/save/PHNT-TEST-0001 -ContentType 'application/json' -Body $body
Invoke-RestMethod -Uri http://localhost:8787/save/PHNT-TEST-0001   # → echoes the payload
Invoke-RestMethod -Uri http://localhost:8787/save/PHNT-NOPE-0000   # → throws (404 unknown_code)
```

```powershell
# ...or the real curl via curl.exe (note the \" escaping in PowerShell):
curl.exe -X PUT http://localhost:8787/save/PHNT-TEST-0001 -H "Content-Type: application/json" `
  -d '{\"blob\":\"hi\",\"updatedAt\":1,\"tick\":10,\"credits\":100,\"rating\":1,\"faction\":\"neutral\",\"name\":\"Test\"}'
curl.exe http://localhost:8787/save/PHNT-TEST-0001
```

A successful `PUT` returns `204 No Content` (no visible output). `wrangler dev`
uses a local KV simulation, so no namespace/account is required to run the
round-trip locally.

## Production deploy

Optional — the released game ships **without** cloud sync, and the Node Transfer
UI hides itself when no Worker URL is configured. To run your own, you need a
Cloudflare account:

```powershell
npx wrangler login
npx wrangler kv namespace create SAVES   # paste the printed id into wrangler.toml
npx wrangler deploy                       # prints the *.workers.dev URL
```

Then set `VITE_CLOUD_SYNC_URL` in the game's build env to that URL.
