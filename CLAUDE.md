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
- **Sound is part of the game** (not yet implemented): typing clicks, modem dial, trace alarm rising tone, log-deletion chime.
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

### Phase 4 — Story & NPCs (seeded)
- Two-faction system (HELIX cyan / VANCE orange) live in mission data + mail.
- Mail story beats at rating 20 (HELIX hook), 40 (VANCE counter-offer), 60 ([REDACTED] conspiracy hint).
- NPC agents drift between nodes on the NetMap with pulse rings + hover tooltips (`GHOST_7`, `ECHO_3`, `SHARD`).
- Boot mail from previous gateway owner — sets the Phantom Node arc.
- Boot sequence with warnings about FSB trace AI and gateway signature.

### Phase 5 — Modern Surface (planned)
Crypto wallet + exchange (the StockMarket is the stepping stone). IoT mesh missions. Cloud bucket leaks. Social-engineering phishing minigame. AI-defender enemy that adapts to bypass patterns. Real LAN suite (Scan/Probe/Spoof/Force). IRC app for live broker / NPC chat.

**Carry-over todos from the Phase 4 game-critic review** (do these before Phase 5 surface work; they fix the "watching bars" problem):
- **Skill-based PasswordCracker.** Replace auto-tick with clickable char-lock: every 600ms cycling row freezes for 800ms on the correct char surrounded by 2 decoys. Player clicks the right glyph to lock it. Higher cracker version = longer freeze window. Wrong click = +6% trace.
- **Skill-based ProxyBreaker.** Drop the auto-tick. Each layer = 4-symbol cipher; player clicks symbols in order from a pool. Software version reduces pool size 8 → 6 → 4. Time-pressured under continuous trace.
- **Mission board refresh.** `MissionEngine.generateRandom(rating)` factory spawns 3 fresh procgen missions every ~300 ticks. Hand-written `MISSIONS` const becomes lore-anchored set, the rest is procgen with seeded RNG. Game can't end at mission 15.
- **Modem-dial Connecting phase audio.** Replace the 5 hardcoded `LINES` with a 2-second composed sound: white-noise crackle → two-tone handshake → carrier lock. The visual lines stay; sound carries the moment.
- **Sound palette pass.** `SoundEngine` is all sine/square at six fixed frequencies. Add: modem dial-up arpeggio, key-thock layer, proxy-bypass crunch. Make the gateway hum sub-bass (60Hz too quiet at gain 0.012).
- **Adversarial AI antagonist — GHOST_7 arc.** Add `nemesisStore` tracking the player's preferred bounce hops (rolling histogram). After mission 5, GHOST_7 mails comments on patterns ("you always pivot through isp-alpha, don't you?"). After mission 10, breaching her decoy spawns a counter-hack: 60-tick window where one of your software tools fails. Pays off the seed-mail tease.
- **Branching Phantom Node S1 finale.** Three of the 12 missions become story-flagged: m-003 sets `faction='helix'` and locks m-004/m-008. Add mission `m-S1-finale` that only spawns when faction set + rep ≥ 50, target gov-fsb, payload = previous owner's identity. Pays off mail-001 cliffhanger.
- **World hardens after breach.** Hacking a corp adds +1 proxy + 1 sec next time. Banks freeze accounts so the next bank_transfer rewards less. Academic nodes go offline for a week. Right now topology is static — every player takes the same paths.

### Phase 6+ — Polish & Live
Save/load to IndexedDB, multiple agent slots, async ghost data, achievements, Steam/itch deploy, mobile/touch.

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
