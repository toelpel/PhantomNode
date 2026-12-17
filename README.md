# Phantom Node

**A mouse-driven cyberpunk hacking sim. A spiritual successor to *Uplink* (Introversion Software, 2001), rebuilt for the browser.**

You wake up on a stolen off-shore gateway. The previous owner left in a hurry, and something they left behind is still listening on the wire. Take contracts, route your connection through bounce hops, break in, scrub the logs and cash out before the trace lands.

![The Phantom Node desktop](docs/screenshots/desktop.png)

<p align="center">
  <a href="https://toelpel.github.io/PhantomNode/"><b>▶ Play in the browser</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/toelpel/PhantomNode/releases/latest"><b>⬇ Download for Windows</b></a>
</p>

> **Project status: finished, not maintained.**
> Phantom Node is complete and playable, and development has stopped. I won't be answering issues or reviewing pull requests. The code is open source under the GPL, so you're welcome to fork it, mod it or keep building on it.

---

## Playing

### In the browser

Open **<https://toelpel.github.io/PhantomNode/>**. It works in any current desktop browser and also offers a touch layout on phones. Your progress is saved in the browser's local storage. After the first visit the game also works offline, and you can install it as an app (PWA).

### On Windows

Download the latest release from the **[Releases page](https://github.com/toelpel/PhantomNode/releases/latest)**:

| File | What it is |
| --- | --- |
| `PhantomNode-v<version>-portable.exe` | A single executable. No installation; just run it. |
| `PhantomNode-v<version>-setup.exe` | An installer. It installs for the current user only, so it needs no admin rights, and adds a Start-menu entry. |
| `PhantomNode-v<version>-web.zip` | The static build, for any web server. |

- **SmartScreen warning:** the executables aren't code-signed, so Windows may show *"Windows protected your PC"*. Click **More info → Run anyway**.
- **Requirements:** Windows 10 or 11 with the Microsoft **WebView2** runtime. WebView2 ships with Windows 11 and current Windows 10. On older systems the installer downloads it for you.
- **Save games** are kept in `%LOCALAPPDATA%\io.github.toelpel.phantomnode\`. Browser saves and desktop saves are separate. To move a run from one to the other, use **Settings → EXPORT** and **IMPORT AS NEW SLOT**.

### Controls

Everything works with the mouse. The in-game **Terminal** is optional: it's there for atmosphere and for players who like to type. Press **`?`** in-game to see all hotkeys. The most useful ones are **`Esc`** (disconnect from a hack), **`Alt+Q`** (cycle windows) and **`Alt+1…7`** (jump to an app). The start menu also has a **Manual** that explains how the gateway works.

---

## The game

| | |
| --- | --- |
| ![NetMap with a bounce route](docs/screenshots/netmap.png) | ![Proxy cipher mid-hack](docs/screenshots/hack.png) |
| **NetMap**: build a bounce route hop by hop. Reusing the same hops gets them fingerprinted, other operators on the wire can give you cover, and hosts you hold a foothold on slow the trace. | **Breaking in**: proxy ciphers, a password cracker, LAN infiltration and record-level deeds, all played against a live trace. |
| ![Terminal](docs/screenshots/terminal.png) | ![Start menu](docs/screenshots/menu.png) |
| **Terminal**: a full optional shell that mirrors the UI, with more secrets in it than the help text lets on. | **Identities**: multiple save slots, and a graveyard that remembers every agent you've burned. |

**The loop:** accept a contract → build a bounce route → connect → bypass proxies and auth → do the deed → scrub your logs → get paid → upgrade your hardware and software → take on bigger targets.

**What's in it:**

- **A dynamic trace.** The trace speeds up the longer you dwell and with every loud action, and slows with each bounce hop. Persistent **heat** carries over between jobs. Logs you leave behind get noticed later and come back as bounties posted on the open board.
- **Skill-based breaches.** Substitution-cipher proxies, a timing-based password cracker, LAN networks with a roaming sysadmin, and an **adaptive AI sentinel** that learns how you break in.
- **Other ways in.** Phishing for credentials, a **Cold Approach** expert mode where you enumerate a captured disk image by hand, and footholds that let you walk back into a box you already own.
- **An economy.** Hardware and a darknet software market, a stock market you can short before you crash a company, a broker market for stolen data, and an underground standing that decides who will still sell to you.
- **A story.** *Season 1: Phantom Node.* Two factions, a nemesis (GHOST_7) who tracks your habits and counter-hacks you, and a branching finale.
- **Everything generated.** The world, the files on every host, missions and NPCs come from a seeded RNG, so every new identity deals a different world.
- **Sound.** Procedural Web Audio sound effects, plus a soundtrack composed at runtime that you collect as you play and hear through the sound card you buy, from FM synthesis up to a wavetable card.
- **Secrets.** Debug hooks the previous owner left in the machine, and a lot of shell easter eggs.

---

## Building from source

You need **Node.js 26** and npm.

```sh
npm ci
npm run dev          # dev server on http://localhost:5173
npm test             # Vitest unit tests
npm run lint         # oxlint
npm run typecheck    # tsc across all projects
npm run build        # static production build → dist/
```

The build uses a relative base path. The same `dist/` therefore works at a domain root, under a sub-path (as on GitHub Pages) and inside the desktop app. To host it yourself, serve `dist/` from any static web server, or use the included `Dockerfile` (nginx).

### Desktop build (Windows)

The Windows app is a thin [Tauri 2](https://tauri.app) shell around the same web build, in `src-tauri/`. It has no native code beyond the window itself. In addition to Node you need:

- [Rust](https://rustup.rs) (stable, MSVC toolchain)
- Visual Studio **Build Tools** with the *Desktop development with C++* workload

```sh
npm run desktop:dev      # run the desktop app against the dev server
npm run desktop:build    # → src-tauri/target/release/phantom-node.exe
                         #   + src-tauri/target/release/bundle/nsis/*-setup.exe
```

### Releases and deployment

The GitHub Actions workflows in `.github/workflows/`:

| Workflow | Trigger | What it does |
| --- | --- | --- |
| `ci.yml` | push / PR to `main` | Lint, typecheck, test, build |
| `pages.yml` | push to `main` | Deploys the browser build to GitHub Pages |
| `release.yml` | tag `v*` | Builds the Windows installer, the portable exe and a web zip, and publishes a release with `RELEASE_NOTES.md` |

To cut a release, bump `version` in `package.json`, update `RELEASE_NOTES.md`, then push a tag (`git tag v1.0.1 && git push origin v1.0.1`). To try the Windows build without releasing anything, push to a `release/**` branch or run the workflow manually; the files then appear as a workflow artifact.

### Optional: cloud save sync

`worker/` contains a small Cloudflare Worker for account-free save transfer between devices ("Node Transfer"). The released builds ship **without** it, and the feature hides itself when no Worker URL is configured. See [`worker/README.md`](worker/README.md) to run your own.

---

## Under the hood

Vite · React 19 · TypeScript · Tailwind CSS 4 · Zustand · framer-motion. Game logic lives in plain TypeScript engines under `src/engine/` with no React in them, and is covered by about 2,100 unit tests.

```
src/
  engine/       game systems: trace, missions, LAN, sentinel, music, shell, …
  store/        Zustand stores, one per domain
  components/   os/ (desktop shell) · apps/ · hacking/ (minigames) · mobile/ · ui/
  data/         servers, missions, software, story, IRC, easter eggs
  types/
src-tauri/      Windows desktop shell
worker/         optional cloud-save Worker
scripts/        content generation, screenshots, balance audits
docs/           ADRs, runbooks, screenshots
```

**[`CLAUDE.md`](CLAUDE.md) is the project bible.** It holds the design vision, the domain model and a detailed phase-by-phase log of what was built, how and why, including the mistakes. Start there if you want to understand or extend the game. Architectural decisions are in [`docs/adr/`](docs/adr/).

---

## Credits

- **Inspiration:** *Uplink* by Introversion Software. Phantom Node is an independent fan project, not affiliated with or endorsed by Introversion, and it uses none of Uplink's code or assets.
- **SoundFont:** [GeneralUser GS](https://www.schristiancollins.com/generaluser) by S. Christian Collins. See [`public/audio/SOUNDFONT-LICENSE.md`](public/audio/SOUNDFONT-LICENSE.md).
- **Synth:** [SpessaSynth](https://github.com/spessasus/SpessaSynth) (Apache-2.0) and [MidiWriterJS](https://github.com/grimmdude/MidiWriterJS) (MIT).
- **Fonts:** [JetBrains Mono](https://www.jetbrains.com/lp/mono/) and [Space Grotesk](https://floriankarsten.github.io/space-grotesk/) (SIL Open Font License), self-hosted via Fontsource.
- **File contents** on hacked hosts were pre-generated offline with Claude (Anthropic). See [`docs/regenerating-file-contents.md`](docs/regenerating-file-contents.md).
- Developed with the help of [Claude Code](https://claude.com/claude-code).

## License

Copyright © 2026 Christian Margadant.

Phantom Node is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License** as published by the Free Software Foundation, either **version 3** of the License or (at your option) any later version. See [`LICENSE`](LICENSE).

Third-party components keep their own licenses. See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
