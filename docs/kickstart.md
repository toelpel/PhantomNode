# Phantom Node — Original Kickstart Prompt (archived)

Preserved for posterity. The live project bible is `CLAUDE.md` at repo root. This file is the
prompt that bootstrapped Phase 1 (the OS shell). Do not treat it as current spec.

---

## PROMPT ZUM EINFÜGEN:

```
Read CLAUDE.md fully before doing anything else. This is the project bible.

Your first task is to scaffold the PhantomNode project from scratch. Do everything autonomously — don't ask for confirmation between steps.

## Step 1: Initialize the project

Run these commands:
- npm create vite@latest . -- --template react-ts
- npm install
- npm install zustand framer-motion
- npm install -D tailwindcss postcss autoprefixer @types/node
- npx tailwindcss init -p

## Step 2: Configure Tailwind

Update tailwind.config.ts to scan src/**/*.{ts,tsx} and add custom theme tokens:
- Colors: background #0a0c0f, surface #111318, border #1e2430, primary #00ff88, accent #00c8ff, danger #ff3355, muted #4a5568
- Font family "mono": ["JetBrains Mono", "Fira Code", "monospace"]
- All border-radius set to 0 (sharp corners only)

Add to src/index.css:
- @import url for JetBrains Mono from Google Fonts (or use system monospace fallback)
- CSS variables matching the Tailwind tokens
- A .scanline class: full-screen pseudo-element with repeating-linear-gradient creating subtle CRT line effect (opacity ~0.03)
- A .glitch keyframe animation for text flicker effects

## Step 3: Create the type system

Create src/types/game.ts with these TypeScript interfaces:
- GameClock { tick: number, speed: number, paused: boolean }
- Credits { amount: number }
- PlayerIdentity { handle: string, rating: number, gatewayId: string }
- WindowState { id: string, title: string, app: AppType, x: number, y: number, width: number, height: number, zIndex: number, minimized: boolean }
- AppType = 'terminal' | 'mail' | 'missions' | 'netmap' | 'store' | 'hardware'

Create src/types/network.ts:
- ServerType = 'isp' | 'corporate' | 'bank' | 'government' | 'academic' | 'personal'
- SecurityLevel = 1 | 2 | 3 | 4 | 5
- Server { id: string, name: string, ip: string, type: ServerType, security: SecurityLevel, logs: LogEntry[], proxies: number, owner: string }
- LogEntry { timestamp: number, sourceIp: string, action: string, deleted: boolean }
- BounceRoute { nodes: string[] } (array of server IDs)

Create src/types/player.ts:
- HardwareSlot { type: 'cpu' | 'ram' | 'modem', level: number, slots: number }
- Software { id: string, name: string, version: number, cpuCost: number, category: 'cracker' | 'proxy' | 'log' | 'trace' | 'finance' }
- PlayerHardware { cpuSlots: number, cpuLevel: number, ramGb: number, modemSpeed: number }

## Step 4: Create the Zustand stores

Create src/store/gameStore.ts:
- State: clock (GameClock), credits (number starting at 5000), identity (PlayerIdentity), windows (WindowState[]), activeApp (string | null)
- Actions: tick(), setSpeed(), openWindow(app, title), closeWindow(id), focusWindow(id), moveWindow(id, x, y), addCredits(n), deductCredits(n)
- The clock ticks every 500ms real-time via a setInterval started in an initGameClock() action

Create src/store/playerStore.ts:
- State: hardware (PlayerHardware defaults: 2 cpu slots level 1, 4gb ram, 56k modem), software (Software[]), rating (1)
- Actions: upgradeCpu(), upgradeRam(), upgradeModem(), installSoftware(s), uninstallSoftware(id)

## Step 5: Build the base OS UI

Create src/components/os/Window.tsx:
- A draggable panel using framer-motion drag
- Props: windowState (WindowState), onClose, onFocus, children
- Style: bg-surface border border-border, title bar in a darker shade with the window title left-aligned in text-primary font-mono text-xs
- Close button top-right: a small [X] text button in text-danger
- No box-shadow. No border-radius anywhere.
- Clicking anywhere on the window calls onFocus

Create src/components/os/Taskbar.tsx:
- Fixed bottom bar, full width, height 32px, bg-surface border-t border-border
- Left: PHANTOM NODE text in text-primary font-mono font-bold text-sm
- Center: running app buttons (one per open window), clicking toggles minimize
- Right: in-game clock display (HH:MM format based on game tick), credits display (¢ amount)

Create src/components/os/Desktop.tsx:
- Full screen div, bg-background, relative positioning for absolute-positioned windows
- Renders the .scanline overlay pseudo-element
- Maps over windows from gameStore and renders Window components
- Renders Taskbar at bottom

## Step 6: Create placeholder apps

Create src/components/apps/MailClient.tsx — just a shell with "Inbox empty" for now
Create src/components/apps/MissionBoard.tsx — just a shell with "No contracts available" for now
Create src/components/apps/Terminal.tsx — a basic read-only terminal showing "PHANTOM NODE OS v0.1 — Connection established." with a blinking cursor

## Step 7: Wire up App.tsx

- Render Desktop.tsx
- On mount, call gameStore.initGameClock()
- Open Terminal window by default at position (80, 60), size 600x400
- Open MailClient at (720, 80), size 480x360

## Step 8: Verify

Run npm run typecheck — fix all TypeScript errors before finishing.
Run npm run dev and confirm the game renders: dark desktop, CRT scanline, two draggable windows, taskbar with clock.

When done, give me a brief summary of what was created and what's next (Phase 2: NetMap + hacking loop).
```
