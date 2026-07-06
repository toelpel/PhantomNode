# Phantom Node — Project Bible

> A mouse-driven cyberpunk hacking sim. **Spiritual successor to Uplink (Introversion Software, 2001), rebuilt for the web in 2026.**

This file is the canonical reference. Read it fully before any work. When the spec for a new feature is ambiguous, default to "what would Uplink do?" then layer modernizations on top.

---

## 1. Vision

Take the iconic Uplink moment-to-moment loop — *contract → bounce route → break in → scrub logs → cash out before the trace lands* — and rebuild it as a polished modern game:

- **Mouse-first.** Every action is reachable with a pointer. The Terminal exists for atmosphere and power-user shortcuts; it is **never the required input model**.
- **Modern web stack.** Vite + React + TypeScript + Tailwind + Zustand + framer-motion. Resolution-independent, runs in any browser, no install.
- **Atmosphere over fidelity.** CRT scanline, neon green-on-black, JetBrains Mono, glitch flickers, dark surfaces, sharp 0px-radius corners. Vibes from *Hackers*, *Mr. Robot*, *Watch Dogs*, *Uplink OS mod*.
- **2026 modernizations** layered on top of the Uplink baseline (see §6).

---

## 2. Tech Stack

| Layer            | Choice                                                   |
| ---------------- | -------------------------------------------------------- |
| Build / dev      | Vite 8                                                   |
| UI               | React 19 + TypeScript                                    |
| Styling          | Tailwind v3 (`border-radius: 0` everywhere)              |
| State            | Zustand (one store per domain)                           |
| Animation / drag | framer-motion                                            |
| Engines          | Plain TS classes/modules under `src/engine/` — no React  |
| Persistence      | localStorage v1 → IndexedDB / cloud save later           |

### Theme tokens (Tailwind)

```
background  #0a0c0f   surface   #111318   border    #1e2430
primary     #00ff88   accent    #00c8ff   danger    #ff3355   muted #4a5568
font.mono   JetBrains Mono, Fira Code, monospace
borderRadius all 0
```

### Project layout

```
src/
  main.tsx, App.tsx, index.css
  types/        game.ts | network.ts | player.ts | mission.ts | trace.ts
  store/        gameStore | networkStore | playerStore | traceStore | missionStore
  engine/       TraceEngine | NetworkEngine | MissionEngine | SecurityEngine | HackEngine
  components/
    os/         Desktop | Window | Taskbar | TraceHUD | AppLauncher
    apps/       Terminal | NetMap | MissionBoard | MailClient | SoftwareStore
                HardwareManager | ConnectionView | LogViewer | Bank | IRC
    hacking/    ProxyBreaker | PasswordCracker | LogDeleter | FirewallBypass
                MonitorBypass | VoiceImprint | LANSuite
    ui/         TraceBar | GlitchText | ScanLine | RamMeter | CPUMeter | Toast
  data/         servers.ts | missions.ts | software.ts | hardware.ts | story.ts
```

---

## 3. Core Gameplay Loop (Uplink, modernized)

1. **Wake up on the Gateway** — your stolen, off-shore Linux box. Boot screen: Mail icon blinks, MissionBoard has 3 fresh contracts, NetMap shows your current bounce route, Trace HUD reads `00.0%`.
2. **Pick a contract** from the MissionBoard (or accept via email, or get pulled into a story beat). Target server + objective + payout + deadline.
3. **Build a bounce route.** Drag IPs from the NetMap into your route stack. Each hop slows the active trace; later hops you control (you've cracked admin on them) slow it even more. Banks and Gov nodes trace hardest if used as a hop.
4. **Connect to the target.** A `ConnectionView` window opens — the target server's services as clickable tiles: `Console`, `File Server`, `Logs`, `Links`, `Admin`, plus sec layers (`Proxy`, `Firewall`, `Monitor`, `Auth`).
5. **Bypass / crack.** Drag installed software onto the matching service tile. PasswordCracker on Auth, FirewallBypass on Firewall, etc. Each takes CPU cycles (CPU budget) and RAM (run limit). Trace bar fills in real time.
6. **Do the deed.** Copy a file, delete a record, modify a database row, transfer money, frame a user, plant evidence, route through to a LAN…
7. **Scrub logs.** Open the target's `Logs` tile and `LogDeleter` your IP + bounce hops. Then disconnect and **repeat on the closest hops** before the passive trace catches up.
8. **Get paid.** Mission contact wires credits / crypto. Reputation ticks up. New tier unlocks.
9. **Upgrade.** Buy better CPU/RAM/Modem/Gateway/Security in HardwareManager. Buy new software in SoftwareStore. Repeat with bigger targets.

### Failure / consequence
- Active trace hits 100% while connected → Gateway seized, agent burned, game over (or modern: lose Gateway + part of wallet, get rerolled with downgraded rep).
- Passive trace completes after disconnect (because you didn't wipe enough logs) → agents kick down your door X in-game hours later.
- Repeated rule-breaks or detected fraud → escalating bounty, harder traces, NPC counter-hackers may strike back.

---

## 4. Domain Model

### Servers (`types/network.ts`)
```
ServerType    = isp | corporate | bank | government | academic | personal
              + 2026: cloud | iot | exchange | mesh | darknet
SecurityLevel = 1..5  (1 = trivial, 5 = mil-grade)
Server        = { id, name, ip, type, security, logs[], proxies, owner }
LogEntry      = { timestamp, sourceIp, action, deleted }
BounceRoute   = { nodes: serverId[] }
```

### Player (`types/player.ts`)
```
PlayerHardware = { cpuSlots, cpuLevel, ramGb, modemSpeed }
Software       = { id, name, version, cpuCost, category }
SoftwareCategory = cracker | proxy | log | trace | finance
                 + 2026: ai | wallet | social | lan | cloud
```

### Mission (planned)
```
MissionType = file_copy | file_delete | file_modify | bank_transfer
            | trace_hacker | frame_user | crash_server | plant_evidence
            + 2026: data_exfil | rug_pull | dox_target | jailbreak_iot
            | supply_chain | ransomware_deploy | wallet_drain
Mission      = { id, employer, targetServerId, type, payout, deadline,
                 reqRating, reqSoftware[], briefing, status }
```

### Trace (planned)
- `activeTrace`: 0..1, ticks up while connected, blocked/slowed by route depth + bypass software running, paused on disconnect.
- `passiveTrace`: 0..1, advances in background per in-game minute, only counters are scrubbed logs on hops.
- `heat`: persistent reputation-with-law-enforcement counter, decays slowly.

---

## 5. Gateway OS — UI Apps

Every gameplay action lives in a window. Apps are mounted on the Desktop, launched from a Taskbar icon or AppLauncher, draggable, focusable, minimizable.

| App | Purpose |
| --- | --- |
| **MissionBoard** | List contracts, filter by tier, accept / decline |
| **MailClient** | Story emails, contract handoffs, anonymous tips |
| **NetMap** | Spatial graph of known servers; drag-to-build bounce route, double-click to connect |
| **ConnectionView** | Per-target service tiles; drop software onto tiles to crack/bypass |
| **SoftwareStore** | Buy / upgrade tools (BlackMarket vendor list) |
| **HardwareManager** | Buy CPU / RAM / Modem / Gateway tier upgrades |
| **LogViewer** | Read & scrub server logs after a hack |
| **Bank** | Personal wallet + crypto exchange + account list |
| **IRC** | Underground chat, missions, lore drops, NPC banter |
| **Terminal** | Optional console. Atmosphere + power-user macros (`bounce add gw-7`, `crack auth`, etc.). Never required. |

### Persistent chrome (always visible, outside windows)

- **TraceHUD** (top-right): live active+passive bars, route depth indicator, current target IP.
- **RamMeter / CpuMeter** (taskbar): used vs available, blinks red when saturated.
- **Taskbar** (bottom): brand, open windows, in-game clock, credits/wallet, AppLauncher.

---

## 6. 2026 Modernizations (what makes this *not* just an Uplink remake)

These are the deltas from the 2001 original. Use them to keep the game feeling current.

1. **Crypto + DeFi layer.** Real (in-game) wallet, multiple chains, rug-pull jobs, mixer minigame, on-chain forensics for tracing. Banks still exist but coexist with exchanges.
2. **AI countermeasures.** Some targets defend with an AI sentinel that learns your bypass pattern; longer sessions = it adapts. Counter-tool: AI-Disrupter software, or social-engineer the maintainer.
3. **Modern attack surface.**
   - Cloud (S3-like buckets, leaky IAM)
   - IoT meshes (camera farms, smart cars)
   - Supply-chain compromises (poison a package, wait for the target to pull)
   - Social engineering (phishing minigame, deepfake VoIP)
4. **Tabbed windows + notifications.** Like a modern OS. Multiple connections in tabs, toast notifications from background processes.
5. **Episodic story arc.** Replace the linear Revelation/Faith endgame with branching seasons. Season 1: "Phantom Node" — your gateway is haunted by a previous owner's backdoor.
6. **Multiple agents + saves.** Roster of identities, each with own rep/wallet/hardware. Cloud sync optional.
7. **Async social.** Optional ghost data: leaderboards, anonymous trace logs from other players showing up on background servers.
8. **Accessibility.** Resolution-independent (the 2001 game was fixed 1024×768). Pointer + keyboard + (later) touch. Subtitle / colorblind / reduced-motion modes.
9. **Modern toolchain in-fiction.** Software vendor list includes: nmap-style scanner, ZAP-style web fuzzer, JWT cracker, container escape kit, ransomware-as-a-service rentable, browser-zero-day pack.
10. **Diegetic onboarding.** No tutorial pop-ups. A "trainer" NPC over IRC walks new agents through the first 3 jobs, in-character.

---

## 7. Visual & UX Principles

- **No box-shadows. No rounded corners. No bouncy easing.** Sharp, terminal-ish.
- **Information density is the aesthetic.** Show the IP, the tick, the RAM %, the bounce hop count. Hide nothing.
- **Mouse-first, but keyboard always works.** Drag-drop, click, double-click, right-click menu. Plus optional Terminal commands that mirror every UI action.
- **Every minute is in-game time.** 1 tick = 1 in-game minute = 0.5s real time (configurable later). Wall-clock pressure matters.
- **Sound is part of the game** (✅ implemented via procedural Web Audio in `engine/SoundEngine.ts`): typing clicks, modem dial, trace alarm rising tone, log-deletion chime, 60Hz ambient hum.
- **Glitch is reserved for danger.** `.glitch` text fires only when the trace passes 75% or when an NPC reveals a twist. Don't decorate with it.
- **Generated, not scripted.** Server pool, mission pool, NPC names all procgen'd from seeded RNG so each save feels unique.

---

## 8. Phase Roadmap

### Phase 1 — OS Shell ✅ DONE
Vite + React + TS + Tailwind. Theme tokens. Zustand `gameStore` + `playerStore`. Draggable `Window`, `Taskbar` with brand + clock + credits, `Desktop` with scanline. Placeholder Terminal / MailClient / MissionBoard. Game-clock ticks every 500ms.

### Phase 2 — Hacking Loop MVP ✅ DONE
- `data/servers.ts` with 24 hand-placed servers (gateway, ISP, academic, corporate, bank, government, darknet).
- `engine/TraceEngine.ts` + `engine/MissionEngine.ts` + `engine/SoundEngine.ts` (procedural Web Audio).
- `networkStore`: bounce-route builder, `HackSession` with phase machine (connecting → proxies → password → access → cleaning → complete), active trace + passive trace escalation.
- `NetMap` app: full SVG world graph, animated dashed route, particle flows along route segments, NPC agents with pulse rings, target badges, info panel.
- Four cinematic hack minigames: `Connecting`, `ProxyBreaker` (Space-boost), `PasswordCracker` (cycling charset, Enter to early-guess), `AccessTerminal` (mission-specific action), `LogDeleter` (D-prioritise + force-disconnect).
- Persistent `TraceHUD` (right) and scrolling `NewsTicker` (top). Player-caused headlines glow green.
- Full first loop: boot → accept → bounce → connect → proxy → password → access → scrub → cash out → news + payment mail + stock crash.

### Phase 3 — Economy & Progression ✅ DONE
- `SoftwareStore` app with category filters, owned/buy state, can't-afford red flash.
- `HardwareManager` with CPU slots/level, RAM, modem, encryption — exponential upgrade cost curve.
- `StockMarket` app — 6 tickers, prices drift each 30 ticks, target-company stocks crash 8–22% on successful hack.
- Reputation tiers gate missions (`MissionEngine.getAvailableMissions`).
- Mission speed bonus (1.5× under 50 ticks, 1.2× under 100).
- `GameOver` overlay with stats + initialize-new-identity reset.
- Procedural sound for every UI click, proxy bypass, password char lock-in, trace warning, credit gain, mission complete, gateway seizure, plus 60Hz ambient hum during sessions.

### Phase 4 — Story & NPCs (seeded) ✅ DONE
- Two-faction system (HELIX cyan / VANCE orange) live in mission data + mail; accepting a faction contract auto-aligns the player (`gameStore` faction set).
- Mail story beats gated on rating (HELIX hook, VANCE counter-offer, [REDACTED] conspiracy hint).
- NPC agents drift between nodes on the NetMap with pulse rings + hover tooltips (`GHOST_7`, `ECHO_3`, `SHARD`).
- Boot mail from previous gateway owner — sets the Phantom Node arc.
- Boot sequence with warnings about FSB trace AI and gateway signature.

### Phase 4.5 — Playability & Antagonist ✅ DONE (was "carry-over todos")
The Phase-4 game-critic review flagged the "watching bars" problem. All of it shipped except one polish item.
- ✅ **Skill-based PasswordCracker.** Continuous cursor sweep; player clicks [LOCK]/Space to freeze on the sweet-spot. Miss = +5% trace, escalating to +12% in lockout mode after 3 misses. Software version widens the sweet-spot and slows the cursor. (`components/hacking/PasswordCracker.tsx`)
- ✅ **Skill-based ProxyBreaker.** Each layer is a cipher; player clicks the 4-symbol sequence in order from a 6–10 symbol pool. Wrong click = +3% trace + reshuffle. Higher software version shrinks the pool and extends the timer. (`components/hacking/ProxyBreaker.tsx`)
- ✅ **Mission board refresh.** `MissionEngine.generateProcgen()` tops the board up to 3 fresh procgen contracts every 300 ticks whenever fewer than 4 are open, biased toward discovered servers. Hand-written `MISSIONS` are the lore-anchored set. Game can't run out. (`store/gameStore.ts` ~L232)
- ⚠️ **Modem-dial Connecting audio — PARTIAL.** The composed 2s sound exists (`SoundEngine.modemHandshake()`: crackle → arpeggio handshake → carrier-lock fade) and fires on mount, but it is **decoupled** from the on-screen text LINES — audio and visual tick independently. Remaining work: sync the LINES to the audio phases.
- ✅ **Sound palette pass.** Noise bursts, `keyThock`, `proxyCrunch` (sawtooth sweep), 60Hz + 300Hz sub-bass ambient hum, plus the full synthesized SFX set. No asset files. (`engine/SoundEngine.ts`)
- ✅ **Adversarial AI antagonist — GHOST_7 arc.** `nemesisStore` tracks a bounce-hop histogram + observed hacks. `Nemesis` ladder fires pattern-comment mail at stages 3/7, then counter-hacks that disable a tool for 60–110 ticks (stage 12) and 120 ticks (stage 18); stage 25 unlocks the finale mail. Full-screen `GhostInterrupt` intrusions when hostility ≥ 60. (`store/nemesisStore.ts`, `engine/Nemesis.ts`, `components/os/GhostInterrupt.tsx`)
- ✅ **Branching Phantom Node S1 finale.** `m-S1-finale` targets `gov-fsb` and only appears once a faction is set + rating ≥ 50. (`data/missions.ts`, `engine/MissionEngine.ts`)
- ✅ **World hardens after breach.** `hardenServer()` tightens a target's security/proxies after each completed mission up to a cap, then `decayHardening()` drifts it back toward baseline every 1500 ticks. `WorldEvents` fires stock shocks / news / mail on completion. (`store/gameStore.ts` ~L476, `engine/WorldEvents.ts`)

### Phase 5 — Modern Surface (partially built)
Original plan: Crypto wallet + exchange, IoT mesh missions, Cloud bucket leaks, social-engineering phishing minigame, AI-defender that adapts to bypass patterns, real LAN suite (Scan/Probe/Spoof/Force), IRC app.

**Already shipped ahead of schedule** (undocumented until now — audited 2026-07-01):
- **MasteryEngine** — two-path autopilot: OUTCLASS (tool version ≫ target security → zero trace penalty) and MASTERY (earned by hand-playing minigames perfectly → +5% trace per autopilot use). (`engine/MasteryEngine.ts`, `components/hacking/AutopilotButton.tsx`)
- **BrokerMarket** — 12 sectors with rolling demand; every 240 ticks one goes HOT (1.6×), three WARM (1.25×), rest COLD (0.55×). `WorldEvents` can spike a sector, triggering a SHARD broker mail with deadline. (`engine/BrokerMarket.ts`, `types/sector.ts`)
- **DiscoveryEngine** — scanner range L1–L5, ghost detection, probe ticks; masked/ghosted vs fully-discovered servers on the NetMap. (`engine/DiscoveryEngine.ts`)
- **LootForge + Vault** — procedurally forged stolen-asset contents (filename, fake owner, IBAN, amounts) held in a sellable/deliverable `Vault` inventory. Replaces the spec's "Bank" app. (`engine/LootForge.ts`, `components/apps/Vault.ts`, `types/loot.ts`)
- **Sector side-channels** — freelance actions in the AccessTerminal per sector (e.g. finance "SWEEP DORMANT", crypto "SKIM HOT WALLET") paying credits at a trace cost. (`types/sector.ts`)
- **Achievements** — first blood, veteran, liquid, respected, underground elite, ghosted, etc. (`engine/Achievements.ts`)
- **IRC relay app** ✅ (built 2026-07-01) — underground chat with channel rail (#uplink / #market / #underground + gated ~ghost DM). Ambient NPC banter, SHARD broker-demand posts on the 240-tick BrokerMarket window, GHOST_7 taunts once the nemesis makes contact. Player can type; ambient channels reply sometimes, GHOST_7 always. Chat is ephemeral (not persisted). Content pools in `data/irc.ts`, scheduling in `engine/IrcEngine.ts` (`tickIrc` from gameStore), state in `store/ircStore.ts`, UI in `components/apps/IRC.tsx`.
- **Diegetic trainer onboarding** ✅ (built 2026-07-01) — ECHO_3 walks new agents through the first three jobs in-character over #uplink, no tutorial popups. Beats fire on real milestones: first contract accepted (`trainerOnAccept` in `acceptMission`) teaches bounce routes; each of the first three completions (`trainerOnComplete` in `completeMission`, keyed off `completedMissions.length`) teaches trace/scrub/spend, then graduates and ties into the Phantom Node arc. Multi-line beats stagger like typing. Progress in `ircStore` (`trainerAcceptFired`/`trainerCompleteStep`), lines in `data/irc.ts`.

- **Phishing / Social-Engineering** ✅ (PRD #28, slices #29–#34, merged 2026-07-02) — a minigame *outside* the trace timer: read a mark's profile (role + tells), compose a lure (pretext / impersonated sender / channel / urgency), land it for a **credential** that pre-solves that server's PasswordCracker auth phase (quality tiers → graded pre-solve), or blow it and raise heat + an org warning + a burned-pretext flag. `MissionType 'phish'`, social-engineering mastery, approach-burn. Pure `engine/PhishingEngine.ts`; overlay `components/hacking/Phishing.tsx` reachable from a `[PHISH]` button on the NetMap target panel; credentials in `playerStore` (persisted).
- **LAN-Suite (Scan/Probe/Spoof/Force)** ✅ (PRD #35, slices #36–#41, merged 2026-07-02) — high-value targets (sec ≥ 4) open into a procedural internal network after auth (`LanEngine.hasLan`). Traverse a seeded graph (guaranteed entry→objective spine, dead-ends, honeypots) with four verbs under the same live trace: **Scan** (reveal), **Probe** (identify a node's lock), **Spoof** (quiet, opens spoof-locks), **Force** (loud, opens force-locks); wrong verb / honeypot spikes the trace. Verb cost scales with the `lan` software suite + `lan_infil` mastery. `MissionType 'lan_infil'` (procgen, sec≥4 only). Realised as an **access-phase variant** (like BankWash) — no new HackPhase enum. Pure `engine/LanEngine.ts`, UI `components/hacking/LanView.tsx`.
- **Adaptive Sentinel (AI-defender)** ✅ (PRD #54, slices #55–#60, merged 2026-07-02) — the in-session, per-target AI antagonist that reads *how* you break in and adapts live (the counterpart axis to GHOST_7, who tracks bounce-route reuse *across* jobs). Targets at sec ≥ 4 carry a `session.sentinel`; a **SENTINEL confidence bar** (in `HackOverlay`, every phase) climbs from **tells** — dwell, minigame fumbles, repeated LAN break-verbs — and at max fires a **telegraphed countermeasure** aimed at your dominant tell: `trace_surge` / `re_cipher` (ProxyBreaker pool +1) / `lock_harden` (`LanEngine.hardenOne`) / `tool_jam` (via GHOST_7's counter-strike channel). Every measure is telegraphed a tick ahead, capped, and cools down. Beaten three reinforcing ways: **vary your approach** (skill), **AI-Disrupter** deployed mid-hack (`deploySentinelDisrupt`, panic button w/ cooldown), or **phish the maintainer** first (`isMaintainerPhished` → blind-spot start). Orthogonal session-scoped overlay layer, **not** an access-phase variant. Pure `engine/SentinelEngine.ts`.

**Still genuinely remaining for Phase 5:**
- IoT mesh missions, Cloud bucket leaks.
- Crypto wallet + on-chain exchange proper (StockMarket + BrokerMarket are the stepping stones).

*(Also landed via parallel work, not in the original Phase-5 list: hardware GPU axis + `RequirementsEngine` gating tools on CPU/RAM/BW/GPU, `darknet_drop` free-tool world event, re-entry `backdoor`/footholds, a Mobile-Shell touch pass in progress — see git history / open Mobile issues.)*

### Phase 5.5 — Loop deepening (game-critic pass) ✅ DONE (2026-07-01)
A ruthless game-critic review said the loop was "four isolated skill-check tollbooths" and the meta-systems *simulated* decisions rather than creating them. Six fixes, each committed + unit-tested:
- **M1 — file-puzzle.** `steal_file` contracts want ONE specific document, identified by a "subject of record" embedded only in file *contents* (never the name). Player must `cat`/peek to find it; wrong file off the right host = `wrong_payload`. `FileSystemEngine.targetFileFor`, `StolenAsset.sourceFileName`, validated in `gameStore.sendReply`.
- **M2 — dynamic continuous trace.** Trace rate is recomputed every tick from live state: `TraceEngine.effectiveSpeed = base × dwellMultiplier(elapsed) × phaseFactor(phase)` (hottest mid-breach). `HackOverlay` shows the live `↑X/t · ⚠ ESCALATING` readout. Time is now the currency.
- **M3 — monitored hops.** Reused bounce hops (histogram ≥ `MONITOR_THRESHOLD`) speed the trace via `routeFamiliarityMultiplier` (in `nemesisStore`), folded into `startHack`; NetMap tags them `◉ WATCHED`. Forces route variation.
- **M4 — mastery repointed.** Removed the "get good → skip the minigame" path. `canAutopilot` only skips via OUTCLASS (software ≫ target). Mastery now widens the PasswordCracker sweet-spot (`sweetSpotBonus`, "muscle memory") — changes how you play, never whether.
- **M5 — persistent heat.** `playerStore.heat` (0..100, persisted) rises on forced disconnects (+18) and rejected payloads (+8), decays slowly, and adds up to +50% base trace (`TraceEngine.heatMultiplier`) across hacks. At heat ≥ 85 a forced disconnect burns your best tool (`burnBestSoftware`). Taskbar HEAT readout.
- **Stock market teeth.** Short-selling (`openShort`/`closeShort`, `shortPnl`) lets you profit from crashing a company you hack — but trading a stock you sabotage adds insider heat (ties to M5). Long cap ¢50k → ¢150k.

Test suite grew to **89 tests** (`rng`, `TraceEngine`, `MissionEngine`, `IrcEngine`, `FileSystemEngine`, `ShellEngine`, `MasteryEngine`, `nemesisStore`, `stocks`).

**Follow-ups — now also done (2026-07-01):**
- **ProxyBreaker is real deduction.** Each layer shows a substitution KEY (`engine/proxyCipher.buildKey`, cyclic → no fixed points) and a ciphered code; the player decodes and clicks the plaintext. The answer is never shown. Software version pre-decodes some positions (always ≥2 by hand); mastery pre-decodes one more from 75+ (`MasteryEngine.proxyPreSolveBonus`).
- **AccessTerminal verbs act on a specific record.** Generalised the file-puzzle to every record-targeted verb (delete/plant/trace/drain + copy): the contract names a target by its subject-of-record, the action happens on a chosen row, wrong record = penalty (immediate verbs) or `wrong_payload` at delivery (steal/trace/plant, validated in `sendReply`). Sabotage stays a whole-server verb. `LootForge.fromFile` now derives asset kind from the verb; autopilot auto-picks the correct record.

Test suite now at **170 tests** (adds `proxyCipher`, `LootForge`, and more `MasteryEngine`/`stocks` cases).

**Modem-dial audio — synced (2026-07-01).** `SoundEngine.MODEM_TIMELINE` is now the shared source of truth; the Connecting text lands on the arpeggio tones and the phase advances on the carrier lock. Phase 4.5 is fully closed.

**Still deferred:** In-hack minigame UIs (Connecting/ProxyBreaker/PasswordCracker/AccessTerminal) are unit-verified, not screenshot-verified — reaching a live hack phase needs playing the timed minigames, which don't script reliably.

### Phase 5.6 — Freedom to experiment + deferred log fallout ✅ DONE (2026-07-01)
Player feedback: the symbol/cipher minigame was too hard for the early time budget, and you couldn't bail a connection without a game-over. Fixed as a coherent set:
- **ProxyBreaker rebalanced to the TARGET, not just the tool.** Pool size + layer time now scale with `securityLevel` (`clamp(4 + sec − max(0,ver−2), 5, 10)` glyphs; more wall-clock on smaller pools). A rookie hitting a sec-1 proxy sees a 5-glyph pool, not the old flat 10. Deduction (≥2 hand-decoded positions, substitution key) is unchanged. (`components/hacking/ProxyBreaker.tsx`)
- **Disconnect in EVERY phase, never fatal.** New `networkStore.abandonHack()` — valid in any phase, bails straight to the desktop with no escalation/heat/tool-burn. Central `⏻ DISCONNECT [ESC]` control lives in `HackOverlay` (shared by all phases); LogDeleter's old penalised FORCE DISCONNECT is gone. **Game-over now happens only if the active trace hits 100% while you're still connected** — getting caught, never choosing to leave.
- **Deferred access-log consequences (activates the dormant `server.logs` system).** Bailing after a breach stamps a `player` `LogEntry` on the target (source = last bounce hop). It sits unnoticed for a while — `LogEngine.noticeAtTick` (harder hosts + nastier intrusions notice sooner). Once noticed: persistent heat (`LogEngine.heatFor`) + the host hardens + it **preloads trace on every future breach** (`LogEngine.preloadFor`, derived from `server.logs` so it survives saves) until scrubbed. `gameStore.tick → net.tickLogNotices`.
- **Reconnect-to-scrub via a new LogViewer app** (`components/apps/LogViewer.tsx`, `logscrub.exe`, taskbar `log` icon). Lists every host holding your prints, the T-minus until each is noticed, and the on-alert trace preload; `scrubServerLogs(id)` wipes them. Scrub before the notice fires = zero cost; after = heat's spent but the alert clears. The in-shell `logs`/`last` command now shows real footprints too (easter-egg/competition hook).
- Design choices locked with the user: consequence = **heat + trace-preload** (not a raid timer); scrub UX = **lightweight LogViewer reconnect** (no full re-breach). Pure math in `engine/LogEngine.ts`, unit-tested.

Test suite now at **182 tests** (adds `LogEngine`).

### Phase 5.7 — Footholds (re-hack a box you already own) ✅ DONE (2026-07-01)
Player feedback: *"hacking a server you already breached should — at least for a while — skip the minigame; you were already inside."* Shipped as a third, distinct skip axis alongside OUTCLASS (software ≫ target) and Mastery (play the minigame better):
- **Reaching access plants a foothold — even on jobs you bail.** Planted the moment `setPhase('access')` fires (a hacker's first move once inside), so it's left whether you finish, scrub-and-leave, or `abandonHack` mid-job. Guarded by the prior `accessGranted` so re-entering the phase doesn't keep bumping the expiry. Stored as `server.backdoor = { plantedTick, expiresTick }` (persists with `network.servers`). Pure math in `engine/BackdoorEngine.ts` (`PERSIST_TICKS = 500`, `isLive`, `remainingTicks`), unit-tested. `setPhase('access')` is the universal chokepoint — hand-play, OUTCLASS autopilot, and the foothold-skip path all pass through it.
- **Re-entry skips the front-door bypass only.** `startHack` sets `session.skipBypass = BackdoorEngine.isLive(...)`; `Connecting.tsx` then jumps `connecting → access` instead of `→ proxies`, skipping BOTH the ProxyBreaker and PasswordCracker. The AccessTerminal (the actual deed / record-puzzle) still runs — you were inside, but you still do the job. Skipping the hot mid-breach phases IS the trace discount; no extra math applied.
- **Front door vs back door — resolves the `hardenServer` conflict.** Hardening raises `proxies`/`passwordStrength` (the front door); the foothold is the back door and bypasses exactly those. So they coexist by design — hardening does NOT close a foothold.
- **What DOES close it (locked with the user, decided "in the spirit of the game"):** (1) time — `PERSIST_TICKS`; (2) **detection** — the moment your access logs are noticed (`tickLogNotices`) the host pulls the implant (`backdoor: undefined`), which makes the Phase-5.6 scrub loop matter more: *scrub your logs and the door stays warm*; (3) **GHOST_7** — her counter-strike (`Nemesis.firstStrike`) calls `net.closeAllBackdoors()` and burns every implant at once.
- **Telegraphed:** NetMap tags warm hosts `⌂ FOOTHOLD` (green, with T-minus tooltip); `startHack` fires a `FOOTHOLD ACTIVE` toast noting the remaining ticks + the "scrub to keep it" hint.

Test suite now at **204 tests** (adds `BackdoorEngine`).

### Phase 5.8 — Free-roam sessions + hybrid trace + resale sanity ✅ DONE (2026-07-02)
Player feedback after a real play session: (1) one action per box then a forced disconnect felt shallow; (2) the time-based trace punished *looking around* after a breach; (3) re-downloading files off a re-hacked box to resell was a money printer. Fixed as one coherent set (design forks locked with the user):
- **Free-roam access.** The deed no longer auto-advances to log-scrub. `AccessTerminal.deliverAsset` stays inside the host; the player copies/reads/deletes as many things as they like and leaves on their own via a new **⇥ SCRUB LOGS & DISCONNECT** button (→ `cleaning`) or the quick top **⏻ DISCONNECT** (`abandonHack`, leaves a footprint). Autopilot is now an explicit one-shot (deed → scrub → leave).
- **Deed-gated completion (`session.objectiveDone`).** Since reaching `access` no longer implies the job is done, completion gates on the actual deed: direct missions complete only if `objectiveDone`; deliverables only post the payload request if `objectiveDone`. Set the moment the contracted verb lands (`AccessTerminal`, `BankWash`). **Both** clean disconnect *and* a bail now bank a completed deed — bailing only differs by leaving an unscrubbed log (Phase 5.6 heat). Wired through `networkStore` `lastCompletion` → `gameStore.completeMissionFromHack`.
- **Hybrid trace (revises M2).** Post-breach the clock idles: `TraceEngine.effectiveSpeed` special-cases `access` to a flat `ACCESS_IDLE_FACTOR` (0.15) with **no dwell ramp** — reading is cheap. Pressure comes from discrete **`ACTION_TRACE_COST`** spikes (`download` +4%, `deed` +6%) applied in `deliverAsset`. Dwell escalation still bites during the front-door phases (proxies/password). "How much can I grab before the spikes catch me" replaces "the clock is always racing."
- **One-time payday per file (anti-grind).** `playerStore.exfiltratedFiles` (persisted) tracks `${serverId}:${fileName}`. Re-grabbing a file already pulled off a host forges a **flooded** asset (`LootForge.fromFile({flooded})` → `saleValue 0`, Vault shows `· flooded`) — the broker already has the leak. First grab still full value / contract-deliverable.
- **Freelance resale discount.** The broker desk pays `FREELANCE_RESALE_MULT` (0.6×) of raw value — dumping stolen data is a trickle, never a replacement for fulfilling a contract.
- **Freelance breach bonus is first-breach-only.** The +¢400 "cracked a fresh box" bonus (`completeMissionFromHack` else-branch) now requires `firstBreach`, so reconnecting through a foothold to a box you already own doesn't re-pay.

Test suite now at **246 tests** (TraceEngine access-idle + LootForge flooded cases; the old "access is hottest" assertions were rewritten to the new design).

### Phase 5.9 — LLM-authored file contents (offline pre-generated) ✅ DONE (2026-07-02)
The flat, hand-written file bodies (`FileSystemEngine` templates) were memorised after a few hacks, killing the "read the files" curiosity that Phase 5.8's free-roam loop depends on. Fixed by sourcing prose from an **offline, pre-generated** pool — deterministic, save-compatible, fully offline, no runtime API call, no key in the bundle:
- **Pool contract + engine** (`types/fileContent.ts`, `FileSystemEngine.substitutePlaceholders`): a placeholder-token whitelist (`{{SUBJECT}}`/`{{NAME}}`/`{{IBAN}}`/`{{AMOUNT}}`); `buildFiles` serves an LLM body for a (server type, template) when the pool has one, else falls back to the hand-written template. The `subject of record` stays **engine-injected**, so the M1 file-puzzle and `targetFileFor` are unchanged.
- **Generator** (`scripts/gen-file-contents.ts` + pure `engine/FileContentGen.ts`): Batch API, `claude-sonnet-4-6`, cached system prompt, structured outputs; a whitelist validator drops any body with a non-whitelisted placeholder. `custom_id` uses `-` (Batch pattern `^[a-zA-Z0-9_-]{1,64}$`). Dev-only, not bundled, run via `npm run gen:files`; committed pool in `src/data/fileContentPool.generated.ts`.
- **Runbook:** `docs/regenerating-file-contents.md` (Windows/PowerShell steps, cost ~2 USD, how to edit `data/contentSpecs.ts`, the placeholder rules).
- Shipped as PRD #47 → slices #49/#50/#51 → PR #52. Test suite at **260 tests** (adds `FileContentGen`; `FileSystemEngine` gains substitution + no-leftover-placeholder cases).

### Phase 5.10 — Escalation counterplay + bail warning ✅ DONE (2026-07-06)
Player feedback from a real mobile session: getting caught (active trace → 100% while connected) dumped you into the passive escalation with **no way to fight back** — the trace climbed to gateway-seizure on its own, the on-screen "CLEAN LOGS NOW" prompt pointed at the LogViewer (a *different*, deferred-notice system that was empty), and there was no telegraph before the point of no return. Fixed as a coherent pair (design forks locked with the user):
- **Back-Hack Hop — a real second chance.** During a live escalation (`trace.active`) the bounce session persists, so the player retreats through it and scrubs hops from the target-side inward. Each scrubbed hop drops the per-tick climb (`escalationStep = 3 × dirty hops`); clearing the whole route **shakes the trace off** — gateway safe, the +18 heat from the close call stays as the price. One click (or `[SPACE]`/`[ENTER]`) per hop: a pure reaction race against the bar, no skill-check, no per-hop trace cost. Pure helpers in `TraceEngine` (`backHackOrder`/`uncleanedHops`/`nextBackHackNode`/`escalationStep`); store action `networkStore.backHackHop`; `tickTraceEscalation` now stops at zero dirty hops instead of ticking forever. The old pointer-transparent `TraceEscalationOverlay` became an interactive back-hack console (shared Desktop + Mobile).
- **75% BAIL warning.** New one-shot `warnedBail` toast + tone the first time a live trace crosses 75% ("Bail now [ESC] — the trace is about to close"), so the forced-disconnect state is reached far less often. Resets with the other trace warnings on each `startHack`.
- Test suite now at **432 tests** (adds `TraceEngine` back-hack/escalation-step cases + a `networkStore.escalation` store test covering the climb, the slow-down, the shake-off, and the fully-scrubbed safety net).

### Phase 6+ — Polish & Live
Save/load: **localStorage persistence is live** (`engine/Persistence.ts`, `Persistence.load()` on boot) — IndexedDB migration still pending. Remaining: multiple agent slots, async ghost data, Steam/itch deploy, mobile/touch. (Achievements already exist, see Phase 5.)

### Known gaps / debt (updated 2026-07-02)
- **Test coverage is growing but partial.** Vitest (`npm test`, `vitest.config.ts`, node env) now has **246 tests** across `rng`, `TraceEngine`, `MissionEngine`, `IrcEngine`, `FileSystemEngine`, `ShellEngine`, `MasteryEngine`, `nemesisStore` (pure helpers), `stocks`, `proxyCipher`, `LootForge`, `LogEngine`, `BackdoorEngine`, and the `gameStore` delivery reducer. Still uncovered: NetworkEngine, the Nemesis ladder, BrokerMarket rotation, WorldEvents, most store reducers (incl. `abandonHack`/`tickLogNotices`/`completeMissionFromHack` and the new `objectiveDone`/`firstBreach` gating), and all components. Store-mutating engines need a store-reset harness before they're testable.
- **In-hack UI is not screenshot-verifiable** — reaching the access/trace phases needs playing the timed proxy/password minigames, which don't script reliably. M1–M4 are unit-verified; M5 (Taskbar HEAT) and the stock market ARE screenshot-verified from the desktop.
- **Modem-dial audio (Phase 4.5) not synced** to the Connecting text LINES.
- **Lint debt (pre-existing):** PasswordCracker/BankWash have exhaustive-deps warnings; WorldEvents has a useless-escape warning. (The AccessTerminal rules-of-hooks error was fixed during M1.)

---

## 8a. Architectural decisions made during Phase 2–4

These are decisions I made autonomously where the spec was ambiguous or could be improved.

1. **Hack minigames are full-screen cinematic overlays, not draggable windows.** The spec said "opens above NetMap, make it feel intense" — full-screen on dimmed/blurred desktop is more intense than another window. The TraceBar stays pinned to the overlay so the player never loses sight of it.
2. **Connecting phase added.** The spec went straight to `proxies` — I inserted a 5-line connection-handshake phase that auto-advances in ~1s. Buys atmosphere + gives the player a second to register what server they're attacking.
3. **Phase orchestrator (`HackSession.tsx`)** routes by `session.phase`. Each phase calls `setPhase()` when done. Keeps minigames independent and testable.
4. **Wrong AccessTerminal action = trace bump, not insta-fail.** Failing on a wrong-button click felt mean. Instead a wrong action adds 8% to the active trace and re-prompts. Same idea for failed PasswordCracker early-guesses (+6%).
5. **Stock crash on completion, not random.** Hacking corp-X drops its stock 8–22% next tick. Smart players buy short before hacking. Caps at ¢50,000 portfolio so it cannot replace mission income.
6. **Mission speed bonus** added because Uplink's flat reward feels static. Sub-50-tick completions get ×1.5, sub-100 get ×1.2.
7. **Seeded story mail.** Two pieces of inbox mail at boot — one from the previous gateway owner setting the Phantom Node arc, one from the broker network — instead of an empty inbox. Onboards via fiction, no tutorial popups.
8. **Faction colour identity:** HELIX = cyan (#00c8ff), VANCE = orange (#e0a020), Independent = green primary. Used consistently in mission cards, mail headers, and faction badges.
9. **News headlines feed back into atmosphere.** Player-caused headlines render in glowing green on the ticker; world headlines in muted grey. The ticker is the constant proof that the world reacts.
10. **Procedural Web Audio.** No asset pipeline. `SoundEngine` synthesises every sound on demand — keystrokes, proxy bypass two-tone, trace warning square-wave pulse, gateway seizure descending sawtooth, 60Hz ambient hum during sessions.
11. **TraceHUD reflects real session state**, not idle wobble. Pre-session it shows zeroes + the current selected-route hop count. In-session it shows the live trace + target IP. Escalation phase shows passive trace.
12. **NPC agents are visual-only this phase.** They drift between connected nodes every 8 ticks with a pulse-ring effect. No gameplay impact yet — they exist to make the network feel alive. Hover for handle.
13. **Boot sequence as a standalone overlay** with 11 lines + a progress bar, ~1.5s total. Sets tone before the desktop appears. Skip-on-bored players still get sound + warnings.

---

## 9. References & Inspiration

- **Uplink (Introversion, 2001)** — canonical. When in doubt, do what Uplink did, then ask "how would 2026 do it?"
- **Uplink OS mod** — proves modern UI on top of the same mechanics works.
- **Hacknet, else Heart.Break(), Quadrilateral Cowboy, Exapunks** — adjacent genre, study their UX.
- **Mr. Robot, Watch Dogs Legion, Cyberpunk 2077 netrunning** — visual & tonal references.
- Original kickstart prompt is preserved in `docs/kickstart.md` for posterity.

---

## 10. House Rules for Claude

- **Mouse-first.** Never make a feature only reachable via Terminal text input.
- **Engines are plain TS.** No React in `src/engine/*`. UI subscribes to stores; engines mutate stores.
- **One store per domain.** Don't put network state in `gameStore`.
- **Atmosphere is a feature.** Extra flavor lines, glitch flickers, and CRT effects beyond literal spec are welcome — see `memory/feedback_spec_atmosphere.md`.
- **Procgen with seeded RNG** (`mulberry32` or similar). Save the seed, not the output.
- **No third-party UI kits.** Build the OS chrome from Tailwind primitives — kits will fight the sharp-corner aesthetic.

---

## Agent skills

### Issue tracker

Issues and PRDs live in GitHub Issues on `toelpel/PhantomNode`, managed via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default triage vocabulary — `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
