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

This block documented the pre-GHOST-TERMINAL palette long after the code had moved on, and stale hexes copied from here were still sitting in `Window.tsx` and `ToastStack.tsx` when Phase 5.12 found them. **`tailwind.config.ts` + the `:root` block in `index.css` are the source of truth** — keep this table in sync with them, and never hard-code a hex that has a token.

```
background     #07090c   surface       #0e1116   surface-raised #151a21
border         #232b38   border-hot    #2f3d4f
primary        #33ff99   primary-dim   #0f8f5a   primary-ghost  #0a4d33
text           #c8d4cc   muted         #74857b
accent         #00c8ff   danger        #ff2d55   trace-warm     #ffb020
helix          #00c8ff   vance         #e0a020   darknet        #6644cc
font.mono      JetBrains Mono, Fira Code, monospace   (data + body)
font.display   Space Grotesk                          (headings + numerals)
borderRadius   all 0
```

The green is a **luminance ramp, not one colour**: saturated `primary` is reserved for interactive/active affordances, `text` carries idle body copy, `primary-dim`/`primary-ghost` carry structure. Type roles (`.type-display-xl` … `.type-micro`) and the `.elev-*` / `.desk-*` / CRT utilities all live in `index.css`.

### Project layout

```
src/
  main.tsx, App.tsx, index.css
  types/        game.ts | network.ts | player.ts | mission.ts | trace.ts
  store/        gameStore | networkStore | playerStore | traceStore | missionStore
  engine/       TraceEngine | NetworkEngine | MissionEngine | SecurityEngine | HackEngine
  components/
    os/         Desktop | DesktopSubstrate | Window | Taskbar | TraceHUD
                TraceFrame | NewsTicker | ToastStack | StartMenu | layout.ts
    apps/       Terminal | NetMap | MissionBoard | MailClient | SoftwareStore
                HardwareManager | ConnectionView | LogViewer | Bank | IRC
    hacking/    ProxyBreaker | PasswordCracker | LogDeleter | FirewallBypass
                MonitorBypass | VoiceImprint | LANSuite
    ui/         AppHeader | Icon | Sigil | Wordmark | TraceBar | GlitchText
  data/         servers.ts | missions.ts | software.ts | hardware.ts | story.ts
```

---

## 3. Core Gameplay Loop (Uplink, modernized)

1. **Wake up on the Gateway** — your stolen, off-shore Linux box. Boot screen: Mail icon blinks, MissionBoard has 3 fresh contracts, NetMap shows your current bounce route, Trace HUD reads `00.0%`.
2. **Pick a contract** from the MissionBoard (or accept via email, or get pulled into a story beat). Target server + objective + payout + deadline.
3. **Build a bounce route.** Click nodes on the NetMap to add hops (click again to drop one). Each hop slows the active trace; hops you still hold a live foothold on slow it even more (see Phase 5.12). Banks and Gov nodes trace hardest if used as a hop.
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
| **NetMap** | Spatial graph of known servers; click-to-toggle bounce hops, drag nodes to arrange your own layout, connect from the route summary. Reads out route wear, cover traffic, and per-host world state |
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

- **No rounded corners. No bouncy easing. No *soft* shadows.** Sharp, terminal-ish. Amended in Phase 5.12: a **hard, zero-blur offset silhouette** is the one sanctioned shadow — it is how a brutalist/terminal UI expresses z-order, it keeps every edge sharp, and without it a stack of windows reads as one flat collage. Decorative glow shadows stay banned. Use the `.elev-*` utilities in `index.css`; never invent a blurred one.
- **Depth is earned by recession, not transparency.** An unfocused surface dims and desaturates via `filter`. Never via `opacity` — a translucent window shows the windows *underneath* it, which reads as a rendering fault rather than as depth.
- **Information density is the aesthetic.** Show the IP, the tick, the RAM %, the bounce hop count. Hide nothing.
- **Mouse-first, but keyboard always works.** Drag-drop, click, double-click, right-click menu. Plus optional Terminal commands that mirror every UI action.
- **Every minute is in-game time.** 1 tick = 1 in-game minute = 0.5s real time (configurable later). Wall-clock pressure matters.
- **Sound is part of the game.** Two layers, deliberately separate. **SFX** are procedural Web Audio in `engine/SoundEngine.ts` — typing clicks, modem dial, trace alarm rising tone, log-deletion chime, 60Hz ambient hum — and stay that way. **Music** is a runtime-composed soundtrack rendered through MIDI + SoundFont (Phase 5.13), the project's one scoped exception to "no asset files"; see **ADR-0001**. They never share a renderer, and the music sits on its own sub-bus so it can duck without touching a single SFX.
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

### Phase 5.11 — NetMap as an instrument ✅ DONE (2026-07-22)
Player feedback on a desktop session, worked through as one pass: the map flickered while building a route, it looked flat and dark, the server sigils read as random scribbles, nodes were fixed in place, the info row didn't report what the cards showed, and the other operators on the wire were anonymous purple dots with nothing to do about them. The through-line: the NetMap had become the place where routing decisions are made, but it still rendered like a decoration.
- **Hover flicker killed.** The info panel swapped `RouteSummary` (RECON + LoadoutPicker, ~200px) for `ServerInfo` (~60px) on hover. The panel sits in normal flow above a `flex-1` map, so the swap resized the SVG viewport; with a fixed `viewBox` + `xMidYMid meet` the whole map rescaled and slid the node out from under the cursor → `mouseleave` → panel grew back → `mouseenter` → oscillation. The hover readout is now an absolutely-positioned overlay, so the panel height is constant. (Shipped separately as `074c443`.)
- **Node cards rebuilt as mini windows.** 112×40 world units — deliberately under the map's 120-unit minimum node spacing (and 40-unit row gap) so neighbours can't collide. Full-height icon rail on the left with the sigil **inside** the card (it used to hang outside on the left and run straight through the link lines), title row with the name, body with the IP, and a full-width 5-segment security bar. Sector accent as a left edge bar; only route/target/hovered cards carry a full-strength border. Paint order sorts hovered → route → target last, so a highlighted card is never half-covered. Background gained a radial depth gradient + a coarse 200-unit grid; link lines went from `#1a2030` to `#26344a`, and the links of the hovered node light up cyan. Route legs got a translucent underlay glow and **hop-order chips** (`GW`, `1`, `2`, …), which the map never showed before. ISP nodes were `#2a3a4a` — so dark the card read as switched off — now `#7d94ad`.
- **Sigils redesigned from noise into emblems.** `buildInterior` placed `security` vertices at random angle+radius and connected random pairs, so every mark was a scribble. Now five geometric, centre-symmetric motif families (`ring`, `star`, `cross`, `nested`, `bars`); family, rotation (snapped to 1/12 turns) and scale come from the id seed, while **security drives density** — a sec-5 host wears a visibly tighter weave than a sec-1, and the family stays stable as a host hardens. Strokes 0.9→1.7; line-only motifs suppress the per-vertex dots. ISP `chevron-stack` and government `triangle-lattice` both fell through to the polygon default and rendered as *the same triangle* — now real stacked chevrons and a hexagram. Tests moved off "sec N → N vertices" onto what actually makes a mark good: centroid ≈ centre, monotone density over sec 1–5, bounds, edge integrity, stable family.
- **Draggable nodes (`vis.js`-style).** Positions live in `networkStore.layout` (`Record<id, {x,y}>`), never in the world data — verified first that no engine reads coordinates, so this stays cosmetic by construction and `[RESET LAYOUT]` is trivial. Pointer capture on the node group; a 4px threshold keeps a press a click, so click-to-route is untouched; a dashed anchor frame + tether shows where the node came from; the live position is local state and only commits to the store (and the autosave) on release. Persisted as `network.layout`; pre-layout saves load with the stock arrangement.
- **The info row now says what the card says.** It showed SEC/PROXY/owner and nothing else, so a card flagged `✚ HARDENED` while the dossier stayed silent. Added `⌁ BREACHED` / `✚ HARDENED · proxy 1→2 · sec 1→2` / `⌂ FOOTHOLD · Nt` / `◉ WATCHED` badges, and the SEC/PROXY meters render the notches **hardening added** in amber instead of accent, so the current-vs-baseline delta is legible in the meter itself.
- **Route toggle.** Clicking a node already in the chain used to keep it and truncate the tail. It now *deselects* it and the chain closes up around it (`[gw,A,B,C]` − B → `[gw,A,C]`) — a bounce route is an ordered relay list, not a walk along graph edges, so the tail never depended on the removed hop. (The mobile RouteBar's `removeHop` still truncates.)

**Wear made visible (completes M3).** Reusing hops has sped the trace since Phase 5.5, but it was invisible until a hop crossed `MONITOR_THRESHOLD` and flipped to a binary `◉ WATCHED` chip with no number on it.
- New pure helpers in `nemesisStore`: `hopWear` (uses / threshold), `hopTracePenalty` (that hop's share of the multiplier), plus a **`linkHistogram`** recording every *leg* of every route (`linkKey`, direction-agnostic) with `linkWear`.
- Nodes now run warm from the first reuse — an offset frame that blends amber→red with wear, plus a second pulsing frame once fingerprinted — and worn legs of wire glow. So the warning arrives *before* the penalty instead of ambushing at the threshold. The link histogram is deliberately pure telemetry: the trace penalty stays on the node, the wire just shows your habits.
- Numbers everywhere they matter: `◉ WATCHED +32%` on the card, `◉ WATCHED · 9× · +32% trace` / `◐ USED · 2/3×` in the dossier, and `⚠ TRACE ×1.54` (or `✓ FRESH ROUTE`) quoted in the route summary next to `[CONNECT]` — the exact multiplier `startHack` will apply.

**Cover traffic — the other operators become a resource (`engine/AgentEngine.ts`).** NPC agents drifted between nodes as anonymous dots; §8a.12 called them "visual-only" and, apart from rivals racing contracts, they still were. Redrawn as directional arrowheads with a three-mark wake, a handle label, colour by stance (neutral cyan / rival amber with a dashed lead line to its contract **and ETA** / GHOST_7 red + pulse), and `pointer-events: none` so they never eat a click on the card beneath.
- **Neutral operator parked on a hop = cover.** Route through them for **−8% trace per covered hop** (floored at −20%) and — the part that matters — that hop takes **no fingerprint wear**: the FSB logs *their* session. It's the only way to use a favourite hop without heating it, and it ties the new wear system to the agents.
- **A rival racing you is the inverse:** brushing past one costs **+12% trace**, and a rival on a node cancels the cover there (you can't hide inside a hunter).
- Perishable by design — agents move every 8 ticks, so the opportunity exists only at the moment you build the route. Telegraphed as `◈ COVER · <handle>` / `⚠ <handle>` chips on the card, a badge in the dossier, and `◈ COVER ×0.92` in the route summary.
- Pure math, wired at exactly two points: `startHack` folds `coverMultiplier` into the trace speed and freezes `session.coveredHops` (the agents have wandered off by disconnect), and completion passes them to `observeHack`, which skips them when fingerprinting. The *leg* still counts — that's your habit, and it stays visible.
- Test suite now at **476 tests** (adds `AgentEngine` in full, the wear helpers + link histogram + masking, `networkStore` route-toggle and layout reducers, and a layout save/load round-trip).

### Phase 5.12 — The shell itself ✅ DONE (2026-07-22)
Phase 5.11 made the NetMap an instrument; a screenshot audit of the *desktop around it* found the OS chrome had never had the same pass. The through-line: every app had been polished individually, so the shell had become a collection of well-made panels floating on nothing, in three visual dialects, with three separate modules inventing their own screen geometry.
- **The desktop had no wallpaper.** `Desktop.tsx` was a flat `bg-background` fill, so windows read as divs on void rather than panels on a machine. New `components/os/DesktopSubstrate.tsx`: ambient wash (cold uplink glow bleeding from the top edge, warm gateway core low-centre, deep corner falloff), a blueprint lattice (32px minors inside 160px majors, radially masked so it frames rather than tiles), a huge near-invisible concentric-diamond watermark giving the empty lower screen a subject, two hairline horizon rules, and drifting luminance grain. All gradients/SVG — no assets, resolution-independent. **The passive trace bleeds a danger wash into it**, so the room reacts before any HUD does. Reused by the StartMenu, so power-on and play are visibly the same machine.
- **Windows had no z-order.** The only focus signal was `inset 0 0 0 1px rgba(0,255,136,0.20)` — 20% alpha on 1px, in a green that wasn't even the current palette token. Now: hard offset silhouette (`.elev-raised` / `.elev-flat`), unfocused windows recede via `filter: saturate/brightness`, a 2px primary focus rail across the active title bar, and a `window-open` unfold on mount. The macOS traffic lights — the last piece of borrowed OS grammar in the shell — became `–` / `×` glyphs, and the redundant 3-letter app tag that collided with the centred title is gone.
- **Snap zones + edge resize.** Drag a title bar into a screen edge for halves / quarters / maximise with a live `.snap-ghost` preview; double-click the title bar to maximise-restore; resize from the E and S edges, not just the corner.
- **One geometry module (`components/os/layout.ts`).** `App.tsx` hard-coded the boot cockpit at 1600×900 literals, `TraceHUD` parked itself at `vw - 216`, and `Window` clamped against its own constants. Consequence: **the HUD overlapped the contracts window by ~200px on every single boot**, and any screen above the design reference just grew a black margin. Cockpit geometry is now derived from the viewport with the HUD strip reserved, and `openWindow` cascades launcher-opened windows (they used to land on identical coordinates, so opening a fourth app looked like nothing happened).
- **Two HEAT numbers on screen at once.** `TraceHUD` showed `Math.floor(tick / 200)` — a fake — while the Taskbar showed the real persisted `playerStore.heat`. They diverged from tick 200. HUD now reads the real value, and gained hairline fill meters (a 3% move is invisible as digits alone).
- **Taskbar rebuilt.** Twelve undifferentiated 15px glyphs in a row were genuinely unscannable. Now three labelled clusters (`OPS` / `ECON` / `INTEL`), 17px icons, the focused app as a **solid filled block**, an unread-mail badge, and a `value-up`/`value-down` pulse on credits/rep/heat so the numbers react. The window strip switches to compact chips past five windows — with a distinct `APP_CODE` per app, because `app.slice(0,3)` wasn't injective (`store` and `stocks` both rendered "STO").
- **One masthead grammar (`components/ui/AppHeader.tsx`).** Each app had grown its own header, so three open windows showed three dialects. Rolled out to Contracts, NetMap, Market, Gateway, Darknet Market and LogViewer.
- **Market Terminal got its chart.** Six rows of bare numbers made the decision the app exists for — *is this sliding, should I short it before I hack it* — invisible. Inline SVG sparklines per ticker (normalised to their own min/max, dashed opening-price baseline, tinted by net direction), a dedicated position column, and semantically coloured actions instead of four identical grey boxes. Needed `StockTicker.history` (`PRICE_HISTORY_MAX = 40`, seeded on first write so a loaded save draws immediately).
- **NetMap fit + wire visibility.** The camera opened on a fixed `CORE_BOX` and fitted to *every placed server*, so on a fresh save the four known nodes were shoved into a corner while the camera dutifully framed invisible hosts. Now aspect-corrected fit to **visible** nodes on first paint and on `[FIT]`. Known↔known links were `#26344a` at 1px — sub-pixel grey on a fitted camera, which made the graph read as floating cards with no network at all.
- **News ticker** guillotined headlines mid-letter at both viewport edges — gradient mask + a `WIRE` feed tag to anchor the strip.
- **CRT is now a stack, not a stripe.** `.scanline` (raster) + `.crt-glass` (corner vignette + specular sheen) + `.crt-bleed` (a refresh band drifting down the tube). Plus keyboard focus rings (previously invisible everywhere), terminal-styled scrollbars, and toast colours pulled back onto the current palette tokens.

**Scheduler bug found while verifying the sparklines.** The clock advances by `speed`, not by 1, but every schedule tested `tick % N === 0`. At 4× the tick went 28 → 32, so **every 30-tick event was skipped entirely** — stock prices drifted at half the intended rate, as did the 10-tick schedule and IRC's 6-tick ambient chatter. All seven `gameStore.tick` schedules and all three in `IrcEngine` now share one helper, `IrcEngine.crossed(prevTick, tick, period)`; `tickIrc` takes `prevTick` (defaulted to `tick - 1`, so it degrades to the old 1× behaviour if a caller omits it).

**`layout.ts` is unit-tested (18 cases) — and the tests were themselves mutation-checked.** Reintroducing four real defects (rail ignoring the HUD strip, a 1px seam between snapped halves on odd widths, an uncapped rail width, corners losing precedence to edges) each turned the suite red. A fifth — reverting `HUD_HEIGHT` to the buggy 72 — did **not**, because the cockpit's `railTop` is derived from that same constant, so both sides of the assertion move together. That gap is closed by construction instead: `TraceHUD` now renders at exactly `HUD_HEIGHT`, so extra rows overflow their own box visibly rather than silently overlapping a window. The snap-zone maths moved out of `Window` into `layout.ts` on the way, per §8a.16.

Otherwise verified by Playwright screenshot at 1920×1080 across menu, cockpit, six-window stack, taskbar, sparklines and the snap preview — the remaining shell components have no render tests (see debt below).

### Phase 5.12 — Stats that mean something ✅ DONE (2026-07-22)
Once sightings became worth credits (cover traffic, Phase 5.11), free omniscience stopped making sense — so seeing the wire became hardware you buy. Auditing that axis turned up several stats the HardwareManager sold and the engines ignored.
- **`sensor` — Passive Traffic Monitor (new axis, L0–L4, `engine/SensorEngine.ts`).** Gates the *information* about other operators, never the effect: cover traffic masks your hop whether or not you can see it, you just can't plan around what you can't read. Two axes grow together — **range** in hops from your gateway (L0/L1: 1, L2: 2, L3: 3, L4: the whole connected map) and **resolution**: `blip` → `handle` → `stance` (the gate that makes cover traffic usable, since neutral-vs-rival is the whole decision) → `intent` (a rival's target + ETA). L0 is the board the previous owner left you: it picks up the boxes wired directly to your gateway, as anonymous blips, so the wire never looks dead. The accept-time "RIVAL INBOUND" toast still fires at any level — the *employer* tells you the job is contested — but the ETA is a reading, and needs `intent`.
- **`encryption` was a dead purchase.** The HardwareManager has advertised "TRACE RESIST +20%/level" since Phase 3 and **nothing read `hardware.encryption`** — up to ¢5000×2^n for nothing, and the quoted +160% at L8 was meaningless anyway. Now `TraceEngine.encryptionMitigation(level)` (L1 = 1.0, −5%/level, floored at ×0.65) multiplies both the live trace speed in `startHack` *and* the post-disconnect escalation step — the latter is literally the trace against your own gateway, which is what the part claims to resist. The UI quotes the number the engine applies.
- **`nemesisStore` now persists** (`blob.nemesis`): hop + link histograms, hostility, observed hacks, the whole GHOST_7 ladder, the active counter-strike and the pending one-shot trace mult. Route wear used to reset on every reload, which quietly disarmed M3 and the cover mechanic that plays against it; ladder beats could also re-fire. Pre-nemesis saves load a clean slate rather than inheriting the outgoing run's grudge.
- **Two HardwareManager readouts were fiction and are now derived from the engines:** "Hack speed +N%" was computed from `cpuLevel × modemSpeed` and read by nothing (no minigame runs faster for a better CPU) → replaced by the real compute budget (`RequirementsEngine.capacity`), which is what those axes actually gate. "Tool capacity = ramGb/4" contradicted the real loadout cap (`LoadoutEngine.capFor`, driven by CPU slots) → now quotes it.
- **`recordTraceEscape()` was never called**, so `totalTraceEscapes` sat at 0 forever and the **"Ghosted" achievement was unobtainable**. Shaking a live trace off by back-hacking every hop (Phase 5.10) is exactly that event, and now records it.
- Test suite at **521 tests** (adds `SensorEngine` in full — ladder, BFS ranges, per-level resolution — `TraceEngine.encryptionMitigation` + `modemTransferFactor`, the controlled-hop mitigation, and two nemesis-persistence round-trips).

**The three balance items the audit surfaced — all now resolved:**
- **Controlled hops are live footholds.** `routeMitigation`'s `+15% per hop you control` had never paid out: it was fed from `server.owned`, which is only ever your gateway, and the gateway is excluded from the hop slice. It now counts hops carrying a **live foothold** (`BackdoorEngine.isLive`), which finally makes good on §3's "later hops you control slow it even more". Deliberately *not* `hacked`: that flag is permanent, so every box ever cracked would discount every future route forever — a one-way ratchet that also fights M3, which pushes you to vary routes. A foothold expires, dies when your prints are noticed, and is already telegraphed on the map — so **today's target becomes tomorrow's relay**, and the discount comes and goes with it. Shown as `⌂ CONTROLLED ×N` in the route summary and `⌂ N held` on the mobile RouteBar.
- **The modem got a real job.** It fed exactly one gate (`bandwidth`) that exactly one tool asked for. Now `TraceEngine.modemTransferFactor(level)` scales the **`download` trace spike** (Phase 5.8): −14%/level, floored at ×0.5, so a maxed modem roughly doubles what you can pull out of a box before the bar catches you — it answers a question the free-roam loop already asks. Bandwidth also became a real gate: the tools that *move data or hold a live channel* (`copy-2`, `lan-2/3`, `bank-2`, `ai-2`) now declare `bwCost`, while compute-bound crackers stay on cpu/ram/gpu.
- **`PlayerIdentity.rating` deleted.** A second authority for reputation that nothing read — and it already disagreed with the real one (1 at boot vs `playerStore.rating`'s 4). Per-identity reputation for the Phase-6 roster belongs on the save slot, where `SlotMeta.rating` already derives it from playerStore.

### Phase 5.13 — Gateway sound card + the tracker ✅ DONE (2026-07-22)
Every reward in the game was money. Phase 5.8's free-roam access phase and Phase 5.9's authored file contents both exist to make *reading the box* interesting, and both paid out in credits — so curiosity had no payoff that wasn't a payday. And nothing you could buy changed how the machine felt to sit in front of; every hardware axis was a combat stat. This phase adds a soundtrack you collect, and a hardware axis you *hear*.
- **The card ladder is the real history of PC audio, not a fidelity slider.** Tier 0 is no audio device at all (the stolen board shipped without one). **Tier 1 `OPL-2 FM`** is genuine two-operator FM synthesis on raw oscillators — deliberately cheap, and **it downloads nothing**. **Tiers 2–4 (`WAVE-16` / `WAVE-32` / `AURA-64`)** are wavetable cards rendering the *same* music through sampled instruments. The 1→2 step is a generation change you hear rather than a percentage you read. ¢1,200 base on the existing 2.0 curve — the cheapest axis in the game, because it buys atmosphere and must never compete with a cracker for the same credits.
- **Composer is pure and is the tested seam.** `MusicComposer` is an absolute-tick scheduling API (`note`/`chord`/`arp`/`phrase`/`drum` + per-channel program and mix) that tracks compose against; a cursor model makes counter-melodies an exercise in rewinding. Pitches are addressed as **scale degrees** (`c.d`/`c.tri`/`c.sev`), so a track is in its own key *by construction* — and `c.third()` walks the scale rather than adding a fixed interval, because a constant +4 is a major third on every degree and wrong on most of them. Both renderers eat its `ScheduledNote[]`, so one musical assertion covers both paths.
- **Two renderers, one input, neither making musical decisions.** `FmRenderer` (Web Audio, look-ahead scheduler, one fixed patch per channel role + a noise/pitch-swept percussion voice) and `SoundFontRenderer` (builds a Standard MIDI File via `midi-writer-js`, plays it through SpessaSynth). `MusicEngine` picks from the profile; nothing upstream knows which is live.
- **The 8 MB wavetable is fetched on purchase of a tier-2+ card, never at boot**, and the whole SoundFont path is **code-split** — bundling it would have made every player pay for a card they may never buy (entry chunk 886 → 948 kB for 14 tracks; the wavetable path is a separate 96 kB gzip chunk).
- **14 releases, 8 factory (3/+2/+2/+1 across tiers) · 2 mailed · 4 found.** Each has a real arrangement (intro/A/B/A2/outro) with per-section progressions, and the A2 pass is never a copy of A — the test suite asserts that across the *entire* catalogue, not a sample.
- **Two arrive by mail in the early game, not at boot.** `MusicMail`: ECHO_3 sends one after your **first** completed job; the **previous owner's own recording** lands on your **third** — in the same beat where ECHO_3 signs off with *"the previous owner of your gateway left something behind. you will find out."* That line had nothing behind it until now. Opening the mail is what saves the attachment. Idempotency is free: both tracks are mail-only, so "already collected" is a persisted, reload-proof record that the beat fired — no new save field.
- **Found releases are the first non-money reward.** Rare `.mod` files sit among the documents (~12% of hosts, biased to darknet/academic), carrying an NFO you can `cat` before spending trace. The grab path branches **before** `LootForge`: no Vault entry, no sale value, no `exfiltratedFiles`, never the contracted verb. It still costs the normal download spike — taking costs, and a collectible is no exception. Structurally excluded from `targetFileFor` (no `subject`), asserted directly because it is load-bearing.
- **Ducking is one gain change on the music bus** (`duckGainFor`: 1.0 idle · 0.35 in a hack · 0.15 past the 75% bail warning), so it behaves identically whichever renderer is live and the trace alarm always cuts through. `MusicController` is headless and mounted in both shells — closing `tracker.exe` stops the interface, not the music.
- Test suite at **755 tests** (adds `MusicComposer` across all 14 tracks, `SoundcardEngine`, `MusicLibrary`, `musicStore`, `MusicMail`, the gameStore mail path, `playerStore` collection + card, plus world-drop and persistence cases).

**Mix pass — the audit the music could not get by ear (`npm run audit:music`).** The soundtrack cannot be listened to in CI, but most of what makes procedural music sound *bad* is measurable from the score. `scripts/audit-music.ts` reports register maps, low-register mud, sustained clashes, dynamic range, polyphony, stereo balance, loop seams and what the cheapest card actually plays. First run: **11 high, 52 medium**. After the pass: **0 high, 3 medium, 2 low**, with 10 of 14 tracks fully clean.
- **Closed triads below C3 were the catastrophe** — `[E2 G2 B2]` on eleven of fourteen tracks, which is the textbook way an arrangement turns to porridge on real speakers. `spreadVoicing` now opens any chord sitting on a note under the mud line until every low interval is at least a fifth, and `triad`/`seventh` route through it, so the rule is applied once and holds everywhere. It keys off the **lower** note of each pair: an interval straddling the line (A2 + C3) is just as muddy, and the first version of the rule let those through.
- **Flat velocity everywhere.** `ARP` had 576 notes spanning zero velocity. Shaping now lives in `Composer.chord`/`arp`/`phrase` and in `shape()`, all drawing from the track's seeded RNG — humanised performance, identical every playthrough. A melody is the last place flat velocity survives and the first place the ear notices it, so `phrase()` also leans into the opening note and lifts held ones.
- **Parts doubling each other in one register.** Pads, strings and comps were playing the same chord in the same octave — one thicker pad, not two parts. `sustainChords` gained an octave shift and an `'upper'` voicing (drop the root); comps go through `comp()`, which lifts until it *clears* the layer beneath rather than by a flat octave, because a seventh chord holds a tone a semitone under its own octave.
- **The FM card was under-modelled AND gutting the music.** A real OPL2 drove nine voices; the cap was four, which cut 56–72% of every arrangement — a thinner render is the goal, a different and worse song is not. Now 6/8/10/16 across the tiers, and tier 1 loses ~2–17%.
- **Two audit thresholds were wrong and were fixed rather than obeyed:** unison doubling is orchestration, not a defect (only a sustained *semitone* is), and note density only crowds a mix when it is *simultaneous* — flagging onsets alone punished the 172bpm track for being drum'n'bass.
- The findings that survive are all 8–9% sustained semitones between a melody and an inner voice, which is ordinary harmonic friction. `MusicComposer.test.ts` now carries the mud, dynamics, tier-1-survivability and pan-balance rules as regressions.

**Musicality pass — a second audit layer.** The mix pass asked whether anything was *broken*; this asks whether each track is *doing* anything. `audit-music.ts` gained checks for build (does A2 outweigh A?), section contrast, bass movement, melodic contour, drum-bar repetition and section transitions. Result **0 high, 3 medium, 7 low** across the catalogue.
- **Six tracks had byte-identical drum bars** — up to 100%. Velocity wobble does not fix this, because the ear hears the *figure* first: a pattern that repeats unchanged from bar 1 to bar 24 reads as a loop no matter how much moves above it. `fourOnFloor` / `halfTime` / `pulseKit` now carry ghost notes, per-bar pattern variation, a `drumFill` every eighth bar and a crash on the eight-bar line; the hand-written brushed and bossa kits got the same treatment (the bossa clave now alternates across the bar pair rather than playing one half of itself forever).
- **`hex-bloom`'s climax was thinner than its exposition** — the A section ran a sixteenth arpeggio and A2 only an eighth, so the track peaked in its first third and coasted. Swapped: first pass establishes, second pass fills out.
- **A third audit threshold was wrong and got fixed rather than obeyed:** a transition is also marked by a change in *dynamics*, not only in note count — demanding a crash cymbal in the middle of a jazz ballad is the detector being wrong, not the arrangement.
- The three surviving mediums are the same 8–9% harmonic friction as before. Regressions added for drum repetition, A2-outweighs-A, and melodic range.

### Phase 5.13 — Inside the windows ✅ DONE (2026-07-23)
5.12 fixed the shell *around* the apps; a second screenshot audit went through each app's interior and found the polish had stopped at the window frame. Plus two real interaction defects in the chrome, both measured in the DOM rather than guessed at.
- **The TraceHUD was translucent, and it ate clicks.** `bg-surface/92` + `backdrop-blur` meant the contracts window behind it bled straight through the readout — the same transparency-instead-of-dimming mistake that made unfocused windows look broken in 5.12, made a second time in the HUD's own panel. Now opaque. Separately, the HUD carried `pointer-events: auto` across its whole 208×94 footprint, so it swallowed clicks on whatever sat beneath: `elementFromPoint` confirmed a maximised window's **own close button was unclickable**. Only the 18px drag rail takes input now.
- **Snap and maximise ignored the HUD reservation.** `layout.ts` reserved the strip for the boot cockpit only; `desktopRect` — which `Window` resolved snap zones against — spans the full width, so maximising ran a window under the HUD every time. New `contentRectFor(vw, vh)` is the placement area (desktop minus HUD strip): zones still *arm* against the full desktop edge, because that is where the pointer goes, but *resolve* against the content rect. Guarded by new cases in `layout.test.ts` covering all seven zones at nine viewports.
- **The HUD collapses when idle.** It sat at full height showing five zeroes (`--.--.--.--`, `00%`, `00%`, `0/8`, `00`) at the most valuable point on the screen. Idle is now a single 20px rail reading `TRACE · IDLE`; arming a route or connecting unfolds it, which also gives the connection a moment of theatre.
- **One way to draw a level (`components/ui/Meter.tsx`).** The same idea had three renderings: `'■'.repeat(n) + '□'.repeat(5-n)` as *text* (HardwareManager, MissionBoard security), drawn segment bars on NetMap cards, hairline rails in the HUD. The Unicode variant renders with uneven gaps in the mono face and was tinted accent-cyan, which the colour roles reserve for money. `SegmentMeter` caps drawn notches via `scale` — RAM's cap is 256, and one notch per unit flooded the row and overlapped its own label (caught in review, not shipped).
- **Designed empty states (`components/ui/EmptyState.tsx`).** Half the apps open on nothing in the first hour and all of them said so with one grey sentence at the top of a 500px void — the screen a new player sees most. Now a hairline schematic (same 45°/orthogonal grammar as the icon set, drawn large and at 18% opacity), a line of in-fiction voice, and a button that jumps to wherever the emptiness gets solved. Wired into Vault, LogViewer and Investigation. An empty Vault used to render **two** empty states side by side — a cramped one in the 210px rail plus "No asset selected." — and now collapses to one full-width state.
- **Darknet Market.** Two-line rows instead of three (the version was printed twice: `[PROXY v1] Proxy-Bypass v1`), a category rail that turns the flat list into scannable bands, and requirement chips that say `CPU 3 ▸ have 2` instead of `CPU 3/2`, which parses as a fraction. Gateway capacity — the reference for every red chip and previously the faintest line in the window — is now a bordered instrument strip. `BUY` is green, matching the Market Terminal; the same verb had two colour languages in the two shops.
- **Hotkeys overlay was wrong, not just ugly.** It documented "Force Disconnect leaves logs" — a mechanic removed in Phase 5.6 — and its fixed 80px key column was exactly as wide as its longest key, so `[Alt+1..7]` touched its own description with a 0px gutter. Rebuilt: grouped by *when* you need a key (IN A HACK / THE GATEWAY), bindings re-read from `WindowSwitcher` rather than trusted, a MOUSE section for the gestures nothing labels in place, and field notes covering wear, cover traffic, footholds and log scrubbing.
- **Trophy case, Vault, IRC, taskbar.** Earned trophies get an illuminated card and the first locked non-hidden one is tagged `▸ NEXT UP` (the catalog is authored in difficulty order; per-achievement progress is not something the engine exposes). Vault stopped calling itself three names (`VAULT.EXE` → `BROKER DESK` → `VAULT`) and the HOT sector chip is filled rather than merely a different hue from the three WARM ones at ×1.25. IRC message bodies moved off saturated `primary` onto `text` — it is the longest running text surface in the game. Taskbar group labels were `border-hot` on the bar: **≈1.8:1 contrast**, effectively invisible, now `text-muted` (4.85:1).
- **Last soft glows removed** from `HotkeysOverlay` and `WindowSwitcher` (`GameOver` and the trophy progress rail keep theirs — that is light from an event, not a depth shadow, see §8a.14). `.desk-horizon` was rendering at 1px/13% alpha and was measurably present but visibly absent; it now carries a real line plus a gradient haze.

Test suite at **758 tests across 51 files** (+3 layout cases for the content rect and snap placement). Verified by DOM measurement before and after — `closeBtnCovered: true → false`, `hudOverlapsMaximisedWindow: true → false`, HUD panel background `rgba(0,0,0,0.92) → rgb(14,17,22)` — plus a screenshot pass over every app.

### Phase 5.15 — The previous owner's debug hooks (cheat codes) ✅ DONE (2026-07-23)
The game gestured at cheat culture and never joined it. The shell has answered `konami` with *"↑ ↑ ↓ ↓ ← → ← → B A / 30 lives granted. you have 1."* since Phase 2; the easter-egg pool holds a `wopr_backdoor.log` opening with `LOGON: JOSHUA` and a `passwords_LEAKED.txt` listing `hunter2`. All jokes that went nowhere — a player who recognised them typed the obvious thing and got `command not found`. Meanwhile Season 1 is *"your gateway is haunted by the previous owner's backdoor"* and `.phantom` says PHANTOM is still running — the player is told repeatedly that there are undocumented hooks in the machine, and there were none.
- **They are not developer cheats, they are his debug hooks.** Never called "cheats" in a player-facing string. He put a door in every box he ever owned and named it after something, because he was sentimental at 4am; the naming is the part he liked, and it is arguably the habit that got him caught. 17 hooks spanning Colossal Cave Adventure through Skyrim, plus `joshua` from *WarGames* — not a game code at all, but the oldest thing in the collection that hackers actually say to each other.
- **Resolution runs against the WHOLE normalised line, before the shell tokenises.** Not a detail: `impulse 101` and `show me the money` are codes with spaces in them, and a tokenising resolver reads the first as the command `impulse` and never finds it. Hence one call at the top of `ShellEngine.run`, above its switch. A miss returns null and falls through, so an unrecognised code gets the ordinary `command not found` and a near-miss cannot be told apart from nonsense.
- **Tab completion can never leak a code, by construction.** Completion reads `GATEWAY_COMMANDS`/`REMOTE_COMMANDS` and nothing else, and hooks are not in them. Asserted anyway over every prefix of every code, because a future edit that "helpfully" registers them hands a player the whole catalogue in thirty seconds.
- **Three classes price them.** Cosmetic is free; comfort marks the save `ASSISTED`; god marks it `COMPROMISED`. The mark escalates, never walks back, and is **soft** — nothing is disabled, no trophy withheld. Asserted, not promised: a compromised run still unlocks `first_blood` and `veteran`. Stated in four places (every slot list, the trophy case, `status`), because one screen is a place a player does not look.
- **GHOST_7 notices the god hooks, once.** The gateway was hers first. `provoke` moves hostility **without** touching `observedHacks`, which her story ladder keys on — so she gets louder and can cross the intrusion threshold, but no beat of her arc is ever skipped.
- **The PHANTOM DEBUG BOARD arrives by mail on the first hook and installs itself on open** — unobtainable at any price, by design. Idempotency is free, exactly as it was for the music beats: the mail is the board's only source, so the persisted install flag *is* the record that the beat fired. It gates the collection UI and nothing else; a player who never opens the mail still gets every hook they type.
- **The collection is a second tab on the trophy case**, absent entirely until the board is in — a greyed-out tab is a spoiler with extra steps. Found hooks show the code, the effect and the origin (game, year, studio, and the story); the rest are redacted blocks showing only their class and its cost. That redaction is his stated preference, not a mechanic: *"Somebody handed me a list once and it ruined the whole thing for a year."*
- **Hints never contain a code.** Rare files (~7% of hosts — somebody else's scratch notes, not his) and a 900-tick `#underground` window, both drawing only from hooks not yet found via a module snapshot the store publishes (the file system must not reach into `cheatStore` → `gameStore` → back into the file system; same pattern `settings.ts` uses). Hint files ride the easter-egg flag, so they inherit exclusion from `targetFileFor` for free — load-bearing, therefore asserted directly.
- **The Konami code is entered with arrow keys** on the desktop (typed form for mobile), matched with a rolling window rather than reset-on-mismatch, so one nervous extra press does not force a restart. Its shell egg is untouched and becomes the hint — and its punchline is finally true. That one is a genuine free hint because a shell command is always available; the **`wopr_backdoor.log` / `JOSHUA` pairing is NOT**, and the audit is what caught it: only 8 of the easter-egg pool's 19 entries are dealt to a host under the seeded placement, and WOPR is not among them. `joshua` carries its own hint through the notes-and-IRC channel like every other hook, so nothing depends on that lottery. **Since fixed — see the world seed below**, which makes the WOPR egg (and twelve others) reachable again; the hint layer still does not depend on it.
**The world seed — found by auditing a claim, not the code (2026-07-23).** Verifying the "two hints already ship" line above turned up something bigger: `buildFiles` seeded its RNG on `hashString(server.id)` alone, so **every save of every copy of the game dealt the identical shelf on every host**. Only **6** of the authored easter eggs were reachable — the same 6, forever — and thirteen more were written and unreachable. That is not rare content, it is dead content, and it contradicted §7's "generated, not scripted … so each save feels unique", which had quietly never applied to file contents.
- `networkStore.worldSeed` is now mixed into `buildFiles`, persisted with the save, and **rolled on `hardReset`** — the single entry point for a new identity, so every real path into a fresh world gets a fresh one. Pre-seed saves load as seed 0 and keep the exact shelves they were played with.
- Published to `FileSystemEngine` as a **snapshot with a setter**, not imported: the engine is reached *by* the stores, and importing one back would close a cycle through `gameStore`. Same pattern `settings.ts` uses, and the same one the hook hints use for `getUndiscoveredHooks`. Adopting a seed clears the built-file cache — restoring a save sets it through the store action for exactly that reason, since writing the field alone would leave the outgoing run's world cached under the incoming save.
- Measured: **6 authored eggs reachable before, 19 after**, while a single run still shows only 6–14 (avg 9) — scarcity is the point, sameness was the bug. Guarded by `WorldSeed.test.ts`, including a case naming the WOPR egg specifically.

- Test suite at **887 tests across 58 files**. Verified end-to-end in the browser: near-miss → `command not found`, `motherlode` → ¢50k + `COMPROMISED` + board mail, multi-word code lands, `Tab` on `mother` completes nothing, opening the mail installs the board, tab reads `2 / 17 FOUND` — and the "Liquid" trophy fires *after* the mark, which is what soft means.

### Phase 5.16 — The shell answers with the screen ✅ DONE (2026-07-23)
The Terminal had answered `matrix` with three lines of Neo quotes since Phase 2, and so did `sudo`, `hack the planet`, `konami`, `rm -rf /` and `exit`. This is the same failure Phase 5.15 diagnosed and fixed for a *different* system — *"jokes that went nowhere"* — left standing for the jokes that were already there, because `ShellResult` could carry `lines / clear / download / disconnect` and nothing else. There was no channel by which typing a command could affect the screen it was typed on.
- **The FX bus is one pure engine and one dumb layer.** `FxEngine` owns the three rules that are easy to break and impossible to notice once broken: nothing draws during a breach (**dropped**, never queued — an effect that fires four minutes later with no memory of why is worse than one that never fires), reduced motion costs the theatre and never the content, and durations are **wall-clock milliseconds** rather than ticks, because a cue measured in ticks gets shorter the moment a player presses 4×. `fxStore` holds a single slot; `FxLayer` renders it, is pointer-transparent (§8a.18), and makes no decisions.
- **26 eggs, one catalog, data not code.** Nine existing commands upgraded from paragraphs into events, seventeen new. `data/shellEggs.ts` follows `data/cheats.ts` exactly. Resolution runs against the whole normalised line *before* the shell tokenises — `cat /dev/urandom`, `hack the planet` and `whois phantom` are triggers with spaces in them, and a tokenising resolver reads the first as the command `cat` and never finds it. Hooks resolve first, so a test asserts no egg trigger can collide with a hook code and be eaten in silence.
- **Three eggs go somewhere; twenty-three deliberately do not.** `matrix` surfaces a host out of the fog and lights `follow_the_white_rabbit` in the rain; `ping` puts a `ttl=0` address on the map; `elbereth` makes GHOST_7's next intrusion turn around, once. Each applies its consequence at *trigger* time and announces it in a toast, so an interrupted cue can never swallow a mechanic (§8a.15). The other twenty-three stay jokes — the value of `degauss` is that it is *only* a degauss. Three is enough to teach that any of them *might* go somewhere.
- **`discoverable` means single-token and Tab-completable, in both directions, by test.** Nine ordinary commands (`sl`, `top`, `defrag`, `cowsay`, `fortune`, `coffee`, `degauss`, `htop`, `kill`) joined the completion list on purpose; the secret half (`hunter2`, `elbereth`, `plugh`, `tempest`, `tron`, `nuke`, `atdt`, `whois phantom`) is asserted absent from every prefix of its own trigger. The Phase 5.15 no-hook-leak test is re-asserted, because adding nine entries to `GATEWAY_COMMANDS` is exactly the edit that would have broken it.
- **A third tab, with the opposite redaction policy — and that is the point.** `SHELL` sits beside `TROPHIES` and `DEBUG HOOKS`, ungated from first boot. Found eggs render in full; undiscovered ones render as **nothing**, with the count in the header and a footer saying how many of the missing ones Tab can reach. The hook board redacts per entry because his codes are unguessable and he said in fiction that he liked them that way; half of these are in Tab-completion already, so a grid of black boxes would be a lie the shell contradicts on the next keypress. `eggStore` is its own store, **not** a slice of `cheatStore` — that store's `applyCheat` escalates the honesty mark, provokes GHOST_7 and delivers board mail on every call, and a shell joke must do none of those. Asserted, not promised.
- **The hooks got a picture for the price of one optional field.** `CheatDef.fx`, nine retrofits (`xyzzy`'s one-pixel lurch, `joshua`'s WOPR screen, `black sheep wall`'s fog lift, `idkfa`'s arsenal, `iddqd`/`power overwhelming`'s frozen trace). Pricing, mark, provocation and board mail untouched.
- **`sudo` finally reports the incident.** Root mails back `reported.` The third attempt is answered by somebody who is not root, because she took the mail spool off this box years ago — routed through `provoke`, so she gets louder without touching the hack count her story ladder keys on.

**Four defects the browser found that no unit test could.** All were verified by driving the real app and measuring, not by reading the code.
- **Every cue died 3ms after it fired.** Almost every cue is triggered by a keypress; React flushes that state update during the same discrete event, so `FxLayer`'s interrupt listener — attached synchronously in an effect — was in place before the very `keydown` that caused the cue had finished bubbling to `window`, and cancelled it instantly. Arming on the next animation frame encodes the honest rule anyway: **you cannot interrupt an effect you have not been shown yet.** The listener also moved to the capture phase and consumes the event, because Escape was both ending the cue *and* opening the pause menu.
- **The palette flip barely showed up.** `hack the planet` re-pointed the `--color-*` custom properties — and Tailwind here is configured with **literal hexes**, so every `text-primary` and `bg-surface` in the shell compiles to a hard-coded colour and never reads the variable. Only the few places using `var(--color-…)` directly changed, which read as a half-broken theme. Rewritten as a hue rotation, which catches every element regardless of how its colour was authored; +160° puts the shell's green at magenta and its amber at cyan, which is the two-colour palette that film is remembered for. (Re-pointing Tailwind at the variables would need channel-triplet vars across the whole app to keep `/60` opacity modifiers working — a large regression surface for one egg. Noted, not taken.)
- **`nuke` drew node markers as slabs.** A square viewBox with `preserveAspectRatio="none"` stretched the coordinate space until a 2×2 marker became 38×21 and the arcs bowed; `slice` then cropped most of the map off screen. A 16:9 viewBox fixes both. Its arc generator also indexed one array with two strides and produced three arcs on a five-node map — now every ordered pair, capped.
- **`1UP` was illegible.** Drawn straight onto the desktop, it landed on the console's own scrollback: two layers of monospace, same colour, same size. It is a cabinet panel now. `wopr` had the opposite problem — 12px in the corner of a 1080p screen with a vignette that measured present and looked absent.

**A second screenshot audit, over every cue this time.** The first pass had only eyeballed eleven of them; the rest turned out to share one defect and one outright failure.
- **`tempest` drew nothing at all.** It tried to render an offset ghost copy of the shell with two `backdrop-filter` sheets — but a backdrop filter always samples what is *directly* behind the element, so translating the element moves the sampling window with it. There is no way to get a displaced copy of the page out of CSS. Rebuilt as what a van Eck receiver actually sees: a monochrome reconstruction on canvas, rolling because the recovered sync is a fraction off, torn per line, with a dark sync bar creeping down the picture. Better than the original idea — the fiction was never that the van gets a clean copy.
- **Four cues put words straight onto the desktop** and landed on whatever window was beneath: two layers of monospace, same colour, same size, neither readable. `1UP` was caught in the first pass; `idkfa`, `operation cwal`, `black sheep wall` and `iddqd` had it too. One shared `CuePanel` now backs every cue that says something, which is the lesson stated once instead of relearned per cue.
- **`urandom` tinted politely** where it should have lost horizontal lock — now channel tearing at 22 offset bands. **`motherlode`** dropped 44 identical glyphs down 44 identical columns and read as a loading spinner; now 120, varied in size and brightness. **`tron`** was a still photograph of a grid — the lattice now runs toward the camera, looping on its own 48px tile.

**The payoff was invisible, and one of them never drew at all.** `matrix` applies its reveal on the cue's *first* frame — deliberately, so an interrupted cue cannot swallow the mechanic — and then covers the entire screen for six seconds. By the time the rain cleared, the arrival was six seconds old and the map looked exactly as it had. Worse: `ping` claimed the `ttl=0` address was "on the map" and **nothing rendered it** — the state existed, the tick cleanup existed, the shell quoted it, and no component ever drew it.
- Both now leave a `networkStore.mapMark` that **outlives the cue by design** — 150 ticks, versus the six seconds of rain that created it. The consequence still lands at trigger time; only the *presentation* is decoupled, which is the correct split.
- Drawn on the NetMap as a chip (`◈ WHITE RABBIT` / `⌁ ttl=0`, pushed to the front of the chip row because the player just asked a question and this is the answer) plus two expanding frames, so the node catches the eye from across the map before anything is read.
- **The camera goes and looks.** Being told to look at something you cannot see is worse than not being told, and the rain surfaces a host anywhere on the wire. Panning is guarded twice: only on a *new* mark, and only when the node is genuinely off-screen — moving the map under somebody who is already looking at the right thing is its own small insult.

**A play-test pass on pacing and legibility.** Every finding here was somebody watching the cues rather than reading the code, and most of them were the same mistake: an effect that is *technically* correct and over before it registers.
- **`rm -rf /` had no scare in it.** The paths scrolled past faster than they could be read and the reprieve arrived before anyone had time to wonder — the cue performed a bluff without ever bluffing. Now 9.5s, twenty paths, and the shape that matters: read → collapse → **1.5s of a genuinely dead tube** → a centred panel holding the reprieve for 2.3s. The silence is the effect; everything else is setup.
- **`ping` printed its replies all at once**, which turns a build-up into a paragraph. New terminal-scoped `ping_stream` cue reveals them one at a time on widening gaps that match the latencies the lines themselves quote, so the `ttl=0` reply lands after the longest wait of all — and answers instantly.
- **`exit` worked and nobody could tell.** Measured: all eight window controls do go to `opacity: 0`. At 5px in the corner of a title bar, for 1.3s, that reads as nothing at all. Now a red frame snaps around every open window and a `⛔ THERE IS NO LOGOUT` panel says why — the point is *felt* rather than technically performed.
- **`tron` tilted a grid instead of flying over one.** A high vanishing point (`transformOrigin` 22%), a faster seamless scroll and a final state that stays tilted, so the last thing seen is the perspective rather than its removal.
- **`man` started mid-screen**; the wall now climbs the entire desktop bottom-to-top. **`defrag`**'s completed board held for 1.3s and now holds 2.5s. **`plugh`**'s single blink read as a glitch — five blinks now, from moving positions, because a thing that keeps opening its eyes somewhere new is *out there with you*.
- **Only three eggs ever confirmed a find**, because only `matrix`/`ping`/`elbereth` toasted, and those toasts were about their *consequence*. A player whose first find was one of those saw an announcement and then nothing for the next twenty — which is exactly what it looked like. Every first discovery now gets a terse receipt (`SHELL RESPONSE ▸ <title> · N / 26 found`), pushed *before* any consequence toast so it reads "found it → here's what it did". A collection you cannot see fill up is not a collection.

Test suite at **1016 tests across 63 files** (adds `FxEngine`, `EggEngine` + catalog invariants, `ShellEngine.eggs`, `eggStore`, `fxStore`, plus Persistence round-trips for the collection, the sudo counter and the ward). Verified end-to-end in the browser at 1920×1080 across every cue, with the fxStore subscribed and its transitions timed — which is how the 3ms lifetime was found — plus DOM measurement that the typewriter genuinely holds the keyboard, releases it at the cap, and leaves the shell usable.

### Phase 5.17 — The Cold Approach (expert path) ✅ DONE (2026-07-23)

The four in-hack minigames are skill checks — sweep-and-click timing, symbol deduction, verb selection, record identification. They are the correct default (mouse-first, legible in seconds, playable under a live trace on a phone) and they are not *hacking*. A player who knows the subject matter recognises the vocabulary the game already uses — `nmap`, proxies, SUID, the shell that has answered `ls`/`cat`/`ps` since Phase 2 — and finds nothing behind any of it. For the audience closest to the fiction, the game was least like the thing it depicts.

The obvious fix ("let expert players hack via the command line instead of the minigame") is wrong three ways, and the shape of the feature is the resolution of all three:
- **The trace timer.** An enumeration puzzle takes tens of minutes; the active trace is seconds. So the expert layer sits **before** the session, not inside it — the shape `PhishingEngine` already established: a puzzle *outside* the trace timer whose reward is a `Credential` that pre-solves that server's auth phase. **No new hack phase, no new pre-solve path, no new consume site.** It adds a door; it changes nothing about the break-in.
- **House Rule #1.** Met by construction rather than by exemption: the window is a file/proc/port/user **browser beside the shell**, and every click *issues the command it is equivalent to* into the same scrollback. One interface, not two — which also teaches the verbs to anyone who starts out clicking.
- **§7 "generated, not scripted."** Solved by generating the *system*, never the puzzle. A library of twelve real flaw primitives (exposed VCS, `.env` in the webroot, pre-rotation config backup, `.bash_history` + `history -c`, key in a service config, DEBUG dumping frame locals, world-writable root cron, SUID binary, a leaver's `authorized_keys`, unauthenticated debug listener, `no_root_squash` export, credential reuse) is composed into a chain by the seed, and every concrete artifact — paths, users, internal hosts, versions, key material, passphrases — is procgen. What the player memorises across playthroughs is the **vocabulary**, which is the actual skill being depicted.

**The chain is a deduction, and it is solvable by construction.** Link 0 is always a *surface* flaw the host advertises itself (a service banner naming the webroot, a process command line, a plain listing); each artifact's body carries the token the previous one handed you, so `grep <token>` always reaches the next. That guarantee is the counterpart to `LanEngine`'s entry→objective spine and is asserted the same way — 40 seeds × 5 archetypes × security 1–5, walked end to end by the test harness through the same query API the shell uses.

**Banking is order-free; the *scoring* is what protects the chain.** There is deliberately no ordering lock — a lucky sweep that turns up the last artifact has read it, and pretending otherwise is the hidden state this mode exists to avoid. Instead `outcomeFor` counts flaws held, so shortcutting straight to the credential is one link out of five and scores `fail`. Half the chain is a lesser account (`quality 0.5`, partial pre-solve); the whole chain is the privileged login.

**Noise is the only pressure in a room with no trace bar — and the first version of it was wrong.** Listing is free (punishing someone for looking around teaches them not to explore); reading costs; a whole-tree `grep` is the loudest single command. Crossing a threshold costs heat, and the ceiling **burns the image**, taking the logged evidence with it. Flat per-read pricing was measured against a real sec-5 bank in the browser and it failed outright: nineteen files at three apiece handed over the *entire* chain for 57 noise and 7 heat, so hammering every file beat deduction and the mode's central choice evaporated. Reads now escalate with the count already made against that image — which is also the more honest model, since what lights up an IDS is not any single read but a scraper working steadily through the disk. Re-measured: the same sweep now burns at read 16 of 19, holding **2 of 5** flaws, heat 3 → 27. A clean deductive walk of a sec-5 chain comes in around 29 and never crosses the first threshold. Brute force stays *possible* — that is the honest answer — and is no longer the cheaper one.

**Everything else is reuse.** `ShellMode` gained a third member (`'gateway' | 'remote' | 'cold'`), so the tokeniser, `ShellResult`, Tab completion and the existing three-file shell suite all carry over rather than being built a second time. Debug hooks and shell eggs deliberately never resolve in cold mode — the gateway's jokes are the gateway's, and this is somebody else's machine — asserted over the whole catalog, along with a re-assertion that adding a third command list has not leaked a hook into completion (precisely the edit that would have broken the Phase 5.15 guarantee). The save stores only the player's *standing* against an image — found links, noise, reads — because the image regenerates from (server id, world seed), per §10 "save the seed, not the output". Heat, credential rotation and the maintainer-phished Sentinel blind spot all come along for free.

**Opt-in, and off by default** (`settings.coldApproach`, its own axis rather than a difficulty bracket — wanting to enumerate a host by hand is a taste). A player who never turns it on plays exactly the game they already had; turning it on adds one `[ ENUM ]` button beside `[ PHISH ]` and toasts where to find it. Every host but your own gateway can be imaged. The first cut gated this on the archetype and excluded `legacy` — which was wrong twice: `isp` and `darknet` both default to `legacy`, so the button vanished from every target a new agent can actually reach, and `legacy` is the *read-the-files* archetype, making it the best fit for this mode rather than the worst. `securityLevel` already scales the chain, so a soft box is a short read rather than a forbidden one.

**The viewport-unit trap, found by measuring rather than by looking.** The overlay was sized `h-[86vh]` and rendered 1114px tall inside a 900px layout viewport, overflowing the screen at both ends. `useScreenZoom` puts a `zoom` on `<html>` (1.2 at 1080p, 2.4 at 4K) to fit a 1600×900 design reference — and **`vh`/`vw` resolve against the *unzoomed* viewport**, so every viewport unit in this app is off by the zoom factor. Percentages resolve against the parent and are correct at every zoom. Verified fitting at 1600×900, 1920×1080, 2560×1440 and ultrawide 2560×1080. `Phishing` has the same latent `max-w-[94vw]`; it never binds at 660px, so it has never shown.

Test suite at **1107 tests across 66 files** (adds `ColdEngine` — the solvability matrix, seed stability, cross-seed variety, chain resolution, the noise ladder including the brute-force-burns case — `ShellEngine.cold`, `playerStore.cold`, Persistence round-trips, and the settings default). Verified end to end in the browser: image pulled, chain walked by deduction, `[ EXPLOIT ]` clicked from the browser panel, credential banked at `quality 1` with the image discarded and the overlay closed — plus the burn path driven to completion.

### Phase 5.18 — Cold Approach part 2: the flaw you end on decides the door ✅ DONE (2026-07-24)

Part 1 shipped the Cold Approach with one payout: every chain ended in a login, and the login pre-solved the auth phase. Two problems followed from the single ending — the twelve flaw primitives were decoration (an exposed `.git`, a world-writable cron and a debug port all resolved to the same reward, so recognising *which* misconfiguration you had gained nothing), and a play-tester who built a FULL exploit, connected, and was handed the ProxyBreaker anyway asked what the offline work had bought them. (PRD #141, slices #144–#146.)

**The last flaw in the chain now decides what the exploit opens.** `ColdEngine` binds every `FlawKind` to one of three `PayoutKind`s in a single table (the only place a flaw is tied to a door), and chain composition *chooses* the terminal flaw deliberately instead of taking the tail of a shuffle:
- **`auth`** (credential-shaped flaws) — a login, pre-solving the password phase. Unchanged from part 1.
- **`proxy`** (perimeter-shaped: debug port, served VCS) — a foldout that pre-decodes ProxyBreaker positions.
- **`file`** (data-shaped: verbose error, config backup, key-in-config) — the name of the record the contract wants, so the live hack skips the read-the-files-under-trace search (M1).

Each door lands on machinery that already existed — no new hack phase, no new consume path. The proxy foldout is a third term in the ProxyBreaker's existing `preSolved` sum, capped by the same `MAX_PRESOLVE` that already guarantees ≥2 positions stay hand-solved (so even a full foldout never auto-passes the layer, M4-consistent). The file answer is derived live from `FileSystemEngine.targetFileFor(target, activeMission.id)` — the authority — so the revealed record and the contract can never disagree.

**One image opens exactly one door, and it is enforced twice over.** `bankColdExploit` is the single bank; banking any cold door for a server first clears every other cold door it held (a *phished* credential survives — the rule is scoped to cold doors). But the deeper guarantee is structural: a server's chain, and therefore its door, is **fixed for the whole run** (derived from the seeded `worldSeed ^ server.id`), so generation cannot even produce two kinds for one server — you do not choose the door, the machine you captured has one. The bank-level exclusion is the belt-and-suspenders guard, asserted directly.

**The door is a derived property, never persisted** (recomputable from the seed, carried on `SystemImage` so the shell and browser read it without re-deriving). The non-login doors are new persisted `playerStore.coldPayouts` state, keyed by server, rotating on the credential clock (pruned in `gameStore.tick`) and consumed only when the deed actually lands — a bailed hack keeps the door, exactly like the auth credential. Every consuming surface names the source ("cold-approach exploit"), the same `credSourceLabel` fix already applied to the auth readout.

Archetype tilts the odds via one bias table — a fortress more often yields the login that skips its hard front door, a maze more often opens its perimeter — but every door stays reachable on every archetype (asserted from generated output over 120 seeds per archetype, the WorldSeed discipline, not assumed from the RNG). The masthead, evidence list and shell all name the door before you commit to `exploit`; you never build blind.

Test suite at **1128 tests across 67 files** (+20): payout-kind maps to the terminal flaw across seeds × archetype × security; the distribution reaches all three doors on every archetype; the archetype bias tilts it in the stated direction; the one-door rule and phished-credential survival; consume; rotation; and Persistence round-trips both ways. Verified end-to-end in the browser per slice: all three doors generate and render (masthead chip + shell line agree); a full proxy foldout mounts the ProxyBreaker with two positions pre-decoded and the label shown, leaving two to solve; a file door names and marks the wanted record in the AccessTerminal with its subject shown unpeeked while the other records stay unread.

### Phase 5.19 — Cold Approach part 3: where the image comes from, and why it is never the whole disk ✅ DONE (2026-07-24)

Part 1 handed you a complete, byte-perfect image on a single click, for free — a fiction that could not be defended (you cannot scrape a live hardened host in full, trace-free) and an advantage that was unearned and un-scaling. PRD #143 answers both: **you never scrape the live target; your rig reconstructs a partial image from what leaks, and how much it reconstructs is a function of your hardware.** Slices #148 (partial capture), #149 (timed, scanner-gated reconstruction job), #150 (found dumps as a fuller loot source).

**Slice 1 (#148) — partial capture.** `ColdEngine.completenessForScanner` (monotone, bounded) maps the `scanner` level to how much of the disk your rig reconstructs, and `capturedView` narrows the ground-truth image to a **contiguous depth-prefix of the chain**: the surface (services/procs/users) is always fully present; the FILES of links beyond the captured depth are removed, so you cannot read — or bank — what your rig never reconstructed. The `chain` array stays whole, so the reward still tiers against the real length, which means a partial capture yields a partial reward through the **existing** `outcomeFor` tiers with no new machinery — completeness → reachable depth → quality tier. The underused `scanner` axis finally gates something worth having, and the "too shallow" fallback is a better scanner (or a fuller dump), **never** a live-enumeration path (which would reintroduce the trace-timed reading the mode exists to avoid). Completeness rides in the persisted `ColdImage`; part-1 images and pre-part-3 saves have no field and read as a full disk. The **part-1 solvability invariant is refined, not broken**: a full capture is walkable end to end (unchanged), and any partial capture is walkable up to its depth — you are never handed an unreadable fragment. Verified in the browser: an L1 scanner reconstructs 2/5 of a sec-5 bank's chain (capture 40%, dashed beyond-depth segments), an L5 scanner the full disk.

**Slice 2 (#149) — the reconstruction is a timed, scanner-gated job.** `[ ENUM ]` stops handing over an image; it starts a reconstruction (persisted `coldJobs`) that assembles over ticks, from a source the fiction can defend — your rig piecing a picture together from what leaks, never touching the live target, so it stays trace-free *by construction*. `startColdJob` charges the image-pull heat ONCE at start and sets duration + completeness from the scanner (`reconstructionTicksFor`, monotone — a better rig is faster, and it caps the queue at `COLD_JOB_CAP = 3` so you can image a night's targets ahead); `tickColdJobs` (in `gameStore.tick`, never touching the trace) completes finished jobs and banks their image with no further heat. The NetMap `[ ENUM ]` control is now stateful: `[ RECON ]` starts a scan, `[ RECON Nt ]` shows the T-minus, `[ ENUM N ]` opens the ready capture; the window no longer pulls anything. The single click to *try* the mode is preserved — only what the click starts changed, from a free instant grant to a scaling, sourced, time-and-heat-costed job.

**Slice 3 (#150) — found dumps.** Some hosts carry a leaked full-disk dump of a peer they sync with — a real backup, not your rig's reconstruction, so it images that peer at full completeness. The reward for planning over reconstructing on the spot, and the other half of the fiction: *you found the backup.* A rare `.img` drops on breached hosts (`FileSystemEngine.dumpFileFor`, naming a peer from the host's `connections`, no `subject` so it can never be a contract's target file — the same exclusion tracks rely on, asserted directly); grabbing it (branching before `LootForge` like a track) banks a `cold_dump` Vault asset, held until the Vault's **APPLY → FULL IMAGE** action (gated on the setting) calls `applyFoundDump` — a completeness-1 image that replaces a shallower held capture *keeping its found flaws + noise*, never downgrades a fuller one, and cancels any reconstruction in flight for it. The dump roll is deliberately **last** in `buildFiles` so it draws from the seeded rng only after every other placement — adding it does not shift the egg / release / hint-note streams that `CheatHints` and the file-content tests pin (a bug caught in test: inserting an rng consumer mid-stream reshuffled the downstream deals).

Test suite at **1154 tests across 67 files** (+26 over part 2). Verified end-to-end in the browser per slice: L1 vs L5 partial/full capture; `[ RECON ]` → `[ RECON Nt ]` → `[ ENUM ]` with heat charged once; a `cold_dump` rendering in the Vault as `[DUMP]`, APPLY banking a full image and marking the asset USED.

### Phase 5.21 — Captured Intel: a dossier of what you've seen ✅ DONE (2026-07-24)

The game already modelled a coherent, deterministic four-database identity graph (`IdentityEngine`: civil/criminal/academic/financial, back-dated transfer trails, a query DSL, a mutation overlay) and a deducible Cold Approach flaw chain — but everything a player *read* was thrown away on disconnect. The only retention was blunt (steal the whole file into the Vault) or lossy (the mechanical credential kept "auth pre-solved" and discarded the actual `user : secret` you deduced). This adds the surfacing layer the built graph was waiting for. (PRD #199, slices #203/#204/#205.)

- **Capture the KEYS, re-derive the content.** New persisted `playerStore.capturedIntel` — a seen set of (identityId, kind, host, first-seen tick), idempotent by (identityId, kind). The dossier is re-derived from `IdentityEngine` at render (so an overlay-edited record reads back edited), never a stored snapshot — the same "save the seed, not the output" discipline as the record-mutation overlay. Automatic capture is hooked where the player already reads: peeking or stealing a `.rec` in `AccessTerminal`.
- **The Intel app** (`intel` AppType, INTEL taskbar cluster) has two tabs. **PEOPLE**: a new pure `IntelEngine.dossiersFrom` threads a person by `identityId` across the databases actually visited, attaching only the kinds seen and naming the ones not yet read; it never browses the whole population, only what was observed. **FACTS**: the discrete non-person things learned — Cold Approach logins (the one the game used to throw away, kept as `user : secret`), internal hosts and tokens, grouped by host, with each host marked ◈ CRED ACTIVE / ◌ CRED ROTATED. Facts store the value *as learned* (a note you took; a deduced login is a historical fact, not a live window), whereas person records re-derive live — the deliberate distinction.
- **The dossier is an investigation surface.** A financial record's transfer trail resolves each counterparty: one whose record you've read shows a green, clickable name that jumps to their dossier; one you haven't stays a raw id (go hack them). A captured person with a matching-`identityId` stolen asset links to it in the Vault ("stolen file held → Vault"). A record-kind filter joins the name/host/value search.
- Persisted both ways (records + facts); a pre-Intel save loads empty and fills as you read; a new identity clears it. `identityId` on both `ServerFile` and `StolenAsset` is the ready-made join key that made this cheap.

The whole feature stands on already-built machinery — the cost was the capture hooks, one pure assembly engine and one app. It also quietly fixes the Cold Approach's worst indignity: deducing a credential through real work and never seeing it again. Distinct from the Vault (#197): the Vault holds *things you took*, Intel holds *things you learned* — they link by `identityId` but never merge.

Verified in the browser across all three slices: two people assembled into dossiers with only-seen-kinds + a live transfer trail; the FACTS tab showing a kept LOGIN/HOST/TOKEN with CRED ACTIVE; and a counterparty resolving to a clickable dossier plus a "stolen file held → Vault" link. Test suite at **1323 tests** (IntelEngine assembly, store capture idempotency for records + facts, Persistence round-trips).

### Phase 6+ — Polish & Live
Save/load: **localStorage persistence is live** (`engine/Persistence.ts`, `Persistence.load()` on boot) — IndexedDB migration still pending. Remaining: multiple agent slots, async ghost data, Steam/itch deploy, mobile/touch. (Achievements already exist, see Phase 5.)

### Known gaps / debt (updated 2026-07-22)
- **Typecheck the app, not the solution stub.** `tsc --noEmit -p tsconfig.json` checks *nothing* — the root config is a references-only file. Use `npm run typecheck` (`tsc -b --noEmit`) or `-p tsconfig.app.json`, or you will report a clean build over real type errors.
- **Verification harness gotcha.** Playwright scripts that inject state via `import('/src/store/x.ts')` get a **second, unrelated store instance** — Vite serves the app's copy with a `?v=` query. Resolve the real URL from `performance.getEntriesByType('resource')` first, and always cross-check an injected value against the DOM before trusting a screenshot.
- **Tick schedules must not use `%` — this is a rule, not a gap.** The clock advances by `speed`, not by 1, so `tick % N === 0` silently drops every schedule whose period isn't divisible by the current speed (at 4× the tick goes 28 → 32 and a 30-tick event never fires). Both known sites are fixed: `gameStore.tick` and `engine/IrcEngine.ts` now share `IrcEngine.crossed(prevTick, tick, period)`. **Any new schedule must take `prevTick` and use it** — grep for `tick % ` before adding one.
- **The OS shell has almost no automated coverage.** `components/os/layout.ts` — pure, viewport-in/rects-out arithmetic — now has a unit suite, which is what guards the cockpit/HUD geometry that regressed into the boot-time overlap it exists to prevent. Everything around it (`Window`, `Taskbar`, `TraceHUD`, `DesktopSubstrate`, `AppHeader`) is still verified by screenshot only; there are no React component tests in the repo.
- **`HUD_HEIGHT` is self-enforcing, and deliberately not measured at runtime.** `TraceHUD` renders at exactly `HUD_HEIGHT` (verified: 94 CSS px box, 92px content, no overflow), so the number the cockpit reserves against *is* the number drawn. Add a row to the instrument and it overflows its own box **visibly and locally**, instead of silently growing over the contracts window — which is precisely how the pre-5.12 overlap went unnoticed. A `ResizeObserver` was considered and rejected: it turns a constant that changes maybe twice a year into a runtime dependency with layout-thrash risk, and the boot cockpit needs the value *before* the HUD's first paint anyway. **Know the limit:** no pure test can catch a wrong `HUD_HEIGHT`, because `cockpitLayoutFor`'s `railTop` is derived from the same constant — both sides move together, so such an assertion is tautological. Confirmed by mutation-testing `layout.test.ts` (reverting the constant to the buggy 72 left all 18 cases green). The render pin is the guard; the suite covers everything else.
- **Test coverage is broad but has named holes.** Vitest (`npm test`, `vitest.config.ts`, node env) runs **1016 tests across 63 files** — every pure engine except the ones listed below, plus store suites for `nemesisStore`, `networkStore` (route / layout / escalation / rival / cheats), `fxStore`, `eggStore`, `playerStore` (loadout / credentials / vault / sentinel / music), `gameStore` (delivery / leads / rival / data-as-key / music mail / cheat mail), `cheatStore`, `musicStore`, `Persistence`, `CloudSync`, `settings`, and — the one piece of UI code that is pure enough to unit-test — `components/os/layout` (desktop/cockpit/HUD/snap geometry). **Still uncovered:** `NetworkEngine`, the `Nemesis` ladder, `BrokerMarket` rotation, `WorldEvents`, `DiscoveryEngine`, `Achievements`, `SoundEngine` (no audio context in node), and every React component. Store-mutating engines need a store-reset harness before they're testable.
- **In-hack UI is not screenshot-verifiable** — reaching the access/trace phases needs playing the timed proxy/password minigames, which don't script reliably. M1–M4 are unit-verified; M5 (Taskbar HEAT) and the stock market ARE screenshot-verified from the desktop.
- **Viewport units (`vh`/`vw`) are wrong in this app — use percentages.** `useScreenZoom` sets `zoom` on `<html>` (1.2 at 1080p, 2.4 at 4K) to fit a 1600×900 design reference, and viewport units resolve against the UNZOOMED viewport. So `h-[86vh]` renders 86% of 1080 device px inside a layout viewport only 900 CSS px tall, and overflows the screen at both ends. Percentages resolve against the parent and are correct at every zoom; `components/os/layout.ts` divides the zoom out for anything needing real numbers. One latent instance remains in `Phishing` (`max-w-[94vw]`, never binding at 660px).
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
12. ~~**NPC agents are visual-only this phase.**~~ *Superseded.* They still drift every 8 ticks, but they now carry real weight: rivals race you to contracts (`RivalEngine`), and since Phase 5.11 a neutral operator parked on a hop is **cover traffic** you can route through while a rival on a hop is a tip-off (`engine/AgentEngine.ts`). Drawn as directional marks with handles, not dots.
13. **Boot sequence as a standalone overlay** with 11 lines + a progress bar, ~1.5s total. Sets tone before the desktop appears. Skip-on-bored players still get sound + warnings.
14. **Hard offset shadows are allowed; soft ones are not.** (Phase 5.12, amends §7.) The "no box-shadows" rule was written against decorative neon glow, but taken literally it left the window manager with no way to express z-order at all. A zero-blur silhouette keeps every edge sharp and is the terminal-native answer. Codified as `.elev-raised` / `.elev-pop` / `.elev-flat` so it can't drift into blur.
15. **The substrate may never be the only channel for a signal.** `DesktopSubstrate` is a designed surface, not a colour, and it does carry world state — the passive trace bleeds a danger wash into it, so the room darkens before the player looks at the HUD. But it is **covered by windows, thinned under `prefers-reduced-motion`, and absent entirely on mobile**. Anything expressed there must therefore be *redundant reinforcement* of something the HUD, a toast or a badge already states outright. Atmosphere first, never sole carrier.
16. **One module owns screen geometry.** `components/os/layout.ts` is the single source for the desktop rect, the reserved HUD strip and the boot cockpit. Three modules independently inventing viewport maths is what produced a HUD/window overlap on every boot. New chrome derives from it or extends it — it never re-derives the viewport locally.
17. **Placement geometry is not drag geometry.** `desktopRect` is where the player may *drag* a window; `contentRect` (desktop minus the TraceHUD strip) is where the shell may *place* one. Snap zones arm against the first and resolve against the second. Conflating them is what let a maximised window slide under the HUD and lose its own close button.
18. **Persistent chrome must be pointer-transparent by default.** Anything `position: fixed` over the desktop — HUD, frame, ticker — takes `pointer-events: none`, and re-enables it only on the specific element that needs input (a drag rail, a button). A full-footprint hit area on a read-only instrument is invisible to look at and impossible to debug from a screenshot.
19. **Depth via `filter`, opacity never — including for the HUD.** Stated for windows in 5.12 and then broken in the TraceHUD's own panel (`bg-surface/92` + `backdrop-blur`), where the window behind bled through the readout. A translucent instrument cannot be read at a glance. Backdrop blur does not rescue it.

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
- **No asset files — with exactly one scoped exception.** Every *sound effect* is synthesised on demand. The single wavetable bank the music renderer uses is the one exception, argued and bounded in **ADR-0001**; do not treat it as precedent for a second asset.

---

## Agent skills

### Issue tracker

Issues and PRDs live in GitHub Issues on `toelpel/PhantomNode`, managed via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default triage vocabulary — `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
