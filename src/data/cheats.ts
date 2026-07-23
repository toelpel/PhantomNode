/**
 * The hook catalog.
 *
 * Data, not code: adding a hook is one entry here and nothing else changes.
 * The engine resolves against it, the store dispatches its effect descriptor,
 * and the collection tab renders it.
 *
 * Two rules are enforced by test rather than by convention, because both are
 * the kind of thing a well-meaning future edit breaks:
 *
 *   1. No `code` may collide with an existing shell command. The shell already
 *      answers `matrix`, `hack`, `ping` and `konami`, and a hook shadowing one
 *      would silently eat it. This is why the Konami entry's code is the
 *      sequence rather than the word — the word stays a hint.
 *   2. No `hint` may contain the code it hints at. The remembering is the
 *      puzzle. A hint that spells out its answer has deleted the feature it
 *      belongs to.
 *
 * Origin notes are paraphrased prose written for this game. Nothing is quoted
 * from source material, and no logo, image or trademark ships (§10).
 */

import type { CheatDef } from '../types/cheat';

export const CHEATS: readonly CheatDef[] = [
  {
    id: 'xyzzy',
    code: 'xyzzy',
    class: 'cosmetic',
    title: 'the magic word',
    effect: { kind: 'cosmetic' },
    origin: {
      game: 'Colossal Cave Adventure',
      year: 1977,
      studio: 'Will Crowther & Don Woods',
      note: 'The oldest magic word in computing. In the cave it teleported you between two rooms; everywhere since it has been a greeting between people who know. Dozens of games answer it, most of them with a joke, and answering it at all became the way a program signalled that someone thoughtful had written it.',
    },
    response: [
      'nothing happens.',
      '',
      'it never does. that was always the joke — but the hook',
      'is real, and now it knows you said it.',
    ],
    hints: [
      'a word from a cave with two rooms in it. the oldest thing anyone ever typed at a machine just to find out whether it was listening.',
    ],
  },
  {
    id: 'rosebud',
    code: 'rosebud',
    class: 'comfort',
    title: 'small change',
    effect: { kind: 'credits', amount: 1000 },
    origin: {
      game: 'The Sims',
      year: 2000,
      studio: 'Maxis',
      note: "Named for the last word of a dying newspaper magnate in a 1941 film, which turns out to be a sled. It paid out a modest §1,000 — but players found you could chain an exclamation mark and a semicolon onto the end of it over and over, and the modest payout stopped being modest. The sequel replaced it with something blunter.",
    },
    response: [
      'hook fired. small one — he used it for testing.',
      '',
      'the man liked things that were named after other things.',
    ],
    hints: [
      'a sled. a newspaperman. a last word before the lights went out — and, much later, the first thing anyone typed to make a simulated family solvent.',
    ],
  },
  {
    id: 'motherlode',
    code: 'motherlode',
    class: 'god',
    title: 'the blunt instrument',
    effect: { kind: 'credits', amount: 50000 },
    origin: {
      game: 'The Sims 2',
      year: 2004,
      studio: 'Maxis',
      note: 'The sequel to the sled, and an admission. Where the first game made you chain punctuation to get rich, this one just handed over §50,000 and stopped pretending. It is a prospector\'s word for the seam that ends the search, which is exactly the right name for the code that ends the grind.',
    },
    response: [
      'hook fired. this is the loud one.',
      '',
      'he wrote in the margin: "if you are using this, you have',
      'already decided what kind of run this is. fine. no lecture."',
    ],
    hints: [
      'what a prospector shouts when the seam finally opens. the suburb game stopped making you chain punctuation and just paid out.',
    ],
  },
];

/** Lookup by id — the collection tab and the store both need it. */
export function cheatById(id: string): CheatDef | undefined {
  return CHEATS.find((c) => c.id === id);
}
