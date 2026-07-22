# ADR-0001 — MIDI + SoundFont rendering for music, oscillators for SFX

- **Status:** Accepted
- **Date:** 2026-07-22
- **Relates to:** PRD #100 (Gateway sound card + tracker music player)

## Context

§7 of the project bible says *"Sound is part of the game"* and the House Rules say *no asset files* — every sound in the game is synthesised on demand by `SoundEngine` from raw Web Audio oscillators and noise buffers. That decision has served the SFX layer well: keystrokes, the modem handshake, the proxy crunch, the trace alarm and the ambient hum are all a few lines of code each, cost nothing in bundle size, and never needed an asset pipeline.

PRD #100 adds a **soundtrack** — 14 multi-minute pieces the player collects and listens to for long stretches. The original plan extended the existing approach: author track definitions as data, expand them with a pure composer, and render the resulting notes with the same oscillator vocabulary the SFX use.

A sibling project in the same workspace (`VibeScraper`) built exactly that and then replaced it. Its `tracks.ts` header records the verdict plainly:

> *"…so we get real sampled instruments (piano, strings, sax, drum kit, etc.) instead of the saw-wave synthesis we had before."*

Its music now builds a Standard MIDI File at runtime and plays it through a General MIDI SoundFont. The composition layer either side of that change was comparable; the perceived quality was not. That is direct evidence, from a build we can read, that oscillator rendering does not clear the bar this feature exists to clear — a soundtrack you would voluntarily leave running.

The cost of the better renderer is real:

- A **SoundFont is an asset file** — the reference GeneralUser GS bank is ~8 MB compressed. The bible says there are none, and the game promises "no install, runs in any browser".
- It needs **two dependencies** (a MIDI file writer and a SoundFont synth) where today there are none in the audio path.

An eight-megabyte download imposed on every player — most of whom have not bought a sound card and cannot hear music at all — would be indefensible.

## Decision

**Music renders through MIDI + SoundFont. SFX stay on raw oscillators. The two never share a renderer.**

Concretely:

1. **The composer stays pure and stays the tested seam.** It schedules notes on an absolute-tick timeline and emits an intermediate representation — scheduled notes plus per-channel configuration. It performs no audio work and knows nothing about either renderer. Every musical property worth asserting (key adherence, arrangement length, event ordering, seeded determinism, section variation) is asserted here.

2. **Two renderers consume that same representation.** A **FM renderer** built from Web Audio oscillators, and a **SoundFont renderer** that serialises to a Standard MIDI File and plays it through a SoundFont synth. Both are thin, both are impure, neither makes musical decisions.

3. **The sound card tier selects the renderer**, and the ladder mirrors the real history of PC audio:

   | tier | card | renderer | asset download |
   |---|---|---|---|
   | 0 | *(none)* | — | none |
   | 1 | OPL-2 FM | FM oscillators | **none** |
   | 2–4 | WAVE-16 / WAVE-32 / AURA-64 | SoundFont | on purchase |

   Tier 1 sounds cheap because it *is* cheap — the same class of synthesis an AdLib card did. That is the point: the jump to tier 2 is a generation change the player hears, not a parameter tweak.

4. **The SoundFont is fetched on purchase of a wavetable card, never at boot.** A player who never buys one never downloads it. Diegetically the card ships with its wavetable ROM; technically the purchase is the user gesture that triggers the fetch.

5. **`SoundEngine` and the SFX path are untouched.** No SFX gains a sample; the "no asset files" rule continues to hold for every sound that is not music.

## Consequences

**Good**

- The soundtrack can use instruments — pads, electric piano, filtered bass, a real drum kit — that oscillator synthesis cannot convincingly produce, which is the whole premise of shipping one.
- The composer remains pure, deterministic and node-testable, so the test plan in PRD #100 survives the change nearly unaltered. Swapping renderers later touches no musical code.
- The bundle cost lands only on players who bought the thing the download is for, and arrives at a moment where a short load is diegetically correct.
- The tier ladder gains real meaning. A fidelity axis that was going to be "bitcrush 0.60 → 0" becomes FM-versus-wavetable, which is both audibly larger and thematically native to the genre this game lives in.

**Bad / accepted**

- **The game now has an asset file.** This is a genuine, deliberate exception to a House Rule, scoped to exactly one file for exactly one feature. The rule stands everywhere else, and the SFX layer is explicitly excluded from the exception.
- **Two new dependencies in the audio path**, where the project has so far preferred writing the 150 lines itself. Accepted because a SoundFont synth is not a weekend project, and because the alternative is the outcome VibeScraper already rejected.
- **Two renderers to maintain.** Mitigated by keeping both thin and by giving them one shared input; a bug in musical output is a composer bug in either path.
- **The SoundFont's licence governs redistribution.** It must be checked and recorded before the bank is committed, and credited in-game — the tracker's NFO panel is the natural place.
- **Tier 1 must be tuned to sound cheap but not bad.** "Deliberately lo-fi" and "broken" are adjacent; if tier 1 reads as a bug rather than a period-correct FM card, the ladder backfires.

## Alternatives considered

- **Stay on oscillators everywhere.** Cheapest, keeps the bible intact, and was the original plan — rejected because the same approach was built and abandoned in a sibling project for the reason this feature cares most about.
- **Ship recorded audio (mp3/ogg) per track.** Best possible fidelity, but it is a real asset pipeline with per-track licensing, and it cannot be composed or varied at runtime. Explicitly out of scope in PRD #100.
- **SoundFont for every tier including tier 1.** Simpler — one renderer — but it pins the 8 MB download to the first, cheapest card and leaves the tier ladder as a parameter tweak, which is the weaker version of the mechanic.
- **Trim a custom, much smaller SoundFont** containing only the instruments the 14 tracks use. Attractive and still open as a later optimisation; deferred because it is a size optimisation, not an architectural decision, and the lazy fetch already removes the urgency.
