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
    fx: 'one_pixel',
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
    fx: 'payday',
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
  {
    id: 'joshua',
    fx: 'wopr',
    code: 'joshua',
    class: 'cosmetic',
    title: 'shall we play a game',
    effect: { kind: 'cosmetic' },
    origin: {
      game: 'WarGames',
      year: 1983,
      studio: 'MGM/UA (film)',
      note: 'Not a cheat code and not from a game — a password from a film, the name of a dead boy, and the back door a scientist left in a machine that ran nuclear war simulations. It is the oldest thing in this collection that hackers actually say to each other, and the reason a generation went looking for back doors in the first place.',
    },
    response: [
      'GREETINGS PROFESSOR FALKEN.',
      '',
      'he did not write this one. it was already in the firmware',
      'when he bought the box. make of that what you like.',
    ],
    hints: [
      'a dead boy\'s name, used as a back door by the man who built the machine. the film taught a generation that the only winning move is not to play — and taught them to go looking anyway.',
    ],
  },
  {
    id: 'thereisnocowlevel',
    code: 'thereisnocowlevel',
    class: 'cosmetic',
    title: 'the denial',
    effect: { kind: 'cosmetic' },
    origin: {
      game: 'Diablo II',
      year: 2000,
      studio: 'Blizzard North',
      note: 'A rumour spread that the first game hid a secret level full of cows. It did not. The developers got asked so often that they put a denial in the sequel as a chat command — and then, in the same sequel, built the level for real. The lie became true because enough people believed it, which is the most 1999 thing that ever happened.',
    },
    response: [
      'denied.',
      '',
      'the hook exists. the thing it denies also exists.',
      'he thought that was funny. he was right.',
    ],
    hints: [
      'a rumour about a secret pasture that was never real, until so many people insisted on it that the sequel built one and put the denial in anyway.',
    ],
  },
  {
    id: 'justin-bailey',
    code: 'justin bailey',
    class: 'cosmetic',
    title: 'the name that was not a name',
    effect: { kind: 'cosmetic' },
    origin: {
      game: 'Metroid',
      year: 1986,
      studio: 'Nintendo',
      note: 'A password that started you well-equipped and out of the armoured suit. Because it read like a person, players spent years insisting it was a developer, a play-tester, someone\'s brother. It was almost certainly a coincidence of the password encoding — a random string that happened to spell a name, and a myth that outlived every attempt to correct it.',
    },
    response: [
      'suit off.',
      '',
      'a string of characters that happened to look like a person.',
      'people believed in him for twenty years.',
    ],
    hints: [
      'a password that looked so much like somebody\'s name that players spent two decades arguing about who he was. nobody ever found him, because there was never anyone to find.',
    ],
  },
  {
    id: 'impulse-101',
    code: 'impulse 101',
    class: 'god',
    title: 'the one that was never a cheat',
    effect: { kind: 'credits', amount: 100000 },
    origin: {
      game: 'Half-Life',
      year: 1998,
      studio: 'Valve',
      note: 'The best-known code in the game is not a cheat at all. Impulses are ordinary console commands — numbered messages the engine sends to a player entity — and 101 happened to be the one that hands over the full arsenal. It works exactly like the impulse that switches your flashlight on. Everyone remembers it as a secret; it was documented plumbing.',
    },
    response: [
      'hook fired. full arsenal, in the local currency.',
      '',
      'note in the margin: "not a cheat. never was. it is just',
      'a numbered message the engine already knew how to send."',
    ],
    hints: [
      'the crowbar game\'s famous secret was never a secret. it is an ordinary numbered console message, the same kind that toggles your flashlight — and it just happens to hand over everything.',
    ],
  },
  {
    id: 'idkfa',
    fx: 'arsenal',
    code: 'idkfa',
    class: 'god',
    title: 'keys, full ammo',
    effect: { kind: 'full_loadout' },
    origin: {
      game: 'Doom',
      year: 1993,
      studio: 'id Software',
      note: 'The prefix is the studio; the rest is the payload — Keys, Full Ammo. Its sibling that grants invulnerability is named after a programmer\'s initials and a high-score boast, which tells you everything about how these were made: not designed, just typed in by whoever needed to skip to the part they were debugging.',
    },
    response: [
      'hook fired. every tool in the catalogue, at once.',
      '',
      'four letters: the studio, then what you get. they did not',
      'agonise over the naming. they were trying to test a level.',
    ],
    hints: [
      'four letters on a marine\'s console: two for the studio that shipped it, two for what lands in your hands. keys and ammunition, and not a single one of them earned.',
    ],
  },
  {
    id: 'hesoyam',
    code: 'hesoyam',
    class: 'god',
    title: 'health, armour, money',
    effect: { kind: 'heat_wipe', amount: 25000 },
    origin: {
      game: 'Grand Theft Auto: San Andreas',
      year: 2004,
      studio: 'Rockstar North',
      note: 'Health, armour and $250,000 in one word, and the most-typed string in the game by a wide margin. Players have argued for two decades about what it means — a phonetic reading, an acronym, an inside joke — and no explanation has ever been confirmed. It is a nonsense word that a million people can still spell from memory.',
    },
    response: [
      'hook fired. patched up, paid, and the heat comes off.',
      '',
      'nobody has ever agreed on what the word means. a million',
      'people can still spell it without looking.',
    ],
    hints: [
      'seven letters that meant health, armour and a quarter of a million at once. two decades of arguing about what the word means, and still nobody can say — but everyone can spell it.',
    ],
  },
  {
    id: 'show-me-the-money',
    code: 'show me the money',
    class: 'god',
    title: 'minerals and gas',
    effect: { kind: 'credits', amount: 10000 },
    origin: {
      game: 'StarCraft',
      year: 1998,
      studio: 'Blizzard Entertainment',
      note: 'Ten thousand of each resource, named after a line shouted down a phone in a 1996 sports film. The studio\'s house style was to name every code after a piece of pop culture or an internal joke, which is why its cheat list reads less like a debug menu and more like a diary of what the office was quoting that year.',
    },
    response: [
      'hook fired. minerals and gas, in the only currency this',
      'box understands.',
      '',
      'their whole cheat list reads like a record of what the',
      'office was quoting that year.',
    ],
    hints: [
      'a line shouted down a telephone in a sports film, borrowed by a strategy game to mean ten thousand of everything you were about to spend an hour mining.',
    ],
  },
  {
    id: 'black-sheep-wall',
    fx: 'fog_lift',
    code: 'black sheep wall',
    class: 'comfort',
    title: 'the fog comes off',
    effect: { kind: 'reveal_map' },
    origin: {
      game: 'StarCraft',
      year: 1998,
      studio: 'Blizzard Entertainment',
      note: 'Lifts the fog of war off the entire map. The phrase is a line from a 1927 poem about a wall that hides what is behind it — a genuinely literary reference sitting in a list that otherwise quotes sports films and office in-jokes.',
    },
    response: [
      'hook fired. the fog comes off. every host on the wire,',
      'whether or not your scanner can reach it.',
      '',
      'he left a note: "the map was always there. you were the',
      'thing that was missing."',
    ],
    hints: [
      'a line lifted from a 1927 poem about something built to hide what stands behind it — repurposed by a strategy game to do the exact opposite, and take the fog off everything at once.',
    ],
  },
  {
    id: 'operation-cwal',
    fx: 'clock_spin',
    code: 'operation cwal',
    class: 'comfort',
    title: 'cannot wait any longer',
    effect: { kind: 'clock_speed', speed: 4 },
    origin: {
      game: 'StarCraft',
      year: 1998,
      studio: 'Blizzard Entertainment',
      note: 'It removes build times, and the name is an acronym for "Can\'t Wait Any Longer" — what the QA team kept saying to the engineers while waiting on builds during a long, slipping development. The joke made it into the shipped game, so every player who ever typed it was quoting a tired tester\'s complaint without knowing.',
    },
    response: [
      'hook fired. the clock runs hot.',
      '',
      'named after what the test team kept saying to the',
      'engineers. they shipped the complaint.',
    ],
    hints: [
      'the build-time cheat is an acronym, and the words behind it are what the exhausted test team kept saying to the engineers while a deadline slipped past them.',
    ],
  },
  {
    id: 'greedisgood',
    code: 'greedisgood',
    class: 'god',
    title: 'gold and lumber',
    effect: { kind: 'credits', amount: 25000 },
    origin: {
      game: 'Warcraft III',
      year: 2002,
      studio: 'Blizzard Entertainment',
      note: 'Gold and lumber on demand, named after a line from a 1987 film about a corporate raider — delivered in that film as a defence of avarice to a room of shareholders, and repurposed here as a defence of not wanting to spend forty minutes chopping trees.',
    },
    response: [
      'hook fired. gold and lumber, so to speak.',
      '',
      'the line came from a man in a film explaining to a room',
      'of shareholders why wanting more is a virtue.',
    ],
    hints: [
      'a corporate raider stands in front of shareholders in a 1987 film and defends avarice as a virtue. fifteen years later his line was how you skipped chopping trees.',
    ],
  },
  {
    id: 'iddqd',
    fx: 'trace_freeze',
    code: 'iddqd',
    class: 'god',
    title: 'degreelessness mode',
    // 600 ticks ≈ 5 real minutes at 1×. Measured against an actual breach: the
    // proxy phase alone eats ~140, and the Terminal is unreachable behind the
    // hack overlay, so the window has to be armed BEFORE connecting and cover
    // the whole job. A god-class hook that expires mid-breach is the worst of
    // both worlds — the player pays the mark and the hostility for nothing.
    effect: { kind: 'trace_immunity', ticks: 600 },
    origin: {
      game: 'Doom',
      year: 1993,
      studio: 'id Software',
      note: 'The most famous invulnerability code ever shipped, and it is named after a running joke: the studio prefix, then the initials of a programmer\'s high-score boast from a game the team played before this one. The in-game message calls it "degreelessness mode", which was itself a joke about a colleague\'s missing degree. Nothing about it was designed. It has outlived nearly everything that was.',
    },
    response: [
      'hook fired. the trace stops climbing.',
      '',
      'the most famous four letters in this business, and they',
      'started as a joke about somebody\'s high score.',
    ],
    hints: [
      'four letters a marine typed to stop dying. the last two are a programmer\'s initials from a high-score boast in an earlier game — nothing about it was designed, and it outlived nearly everything that was.',
    ],
  },
  {
    id: 'power-overwhelming',
    fx: 'trace_freeze',
    code: 'power overwhelming',
    class: 'god',
    title: 'invulnerable',
    // Shorter than IDDQD's — it is the second invulnerability code in the
    // catalogue and should not simply duplicate the first — but still long
    // enough to cover a breach rather than a phase of one.
    effect: { kind: 'trace_immunity', ticks: 400 },
    origin: {
      game: 'StarCraft',
      year: 1998,
      studio: 'Blizzard Entertainment',
      note: 'Invulnerability, named after a line spoken by the game\'s own villain — one of the few codes in that list that quotes the game it lives in rather than a film. It became the standard way to say "I have stopped playing fairly" in a generation of LAN parties, usually said out loud, usually to groaning.',
    },
    response: [
      'hook fired. nothing on this wire can touch you for a while.',
      '',
      'said out loud at a thousand LAN parties, always to groaning.',
    ],
    hints: [
      'the strategy game\'s invulnerability code is one of the few that quotes itself rather than a film — it is a line its own villain says. a generation announced it out loud, and everyone else groaned.',
    ],
  },
  {
    id: 'noclip',
    code: 'noclip',
    class: 'comfort',
    title: 'through the wall',
    effect: { kind: 'skip_layer' },
    origin: {
      game: 'Quake',
      year: 1996,
      studio: 'id Software',
      note: 'Turns off collision so you walk through walls. The name is literal engine vocabulary — "clipping" is the geometry test that stops you passing through solids — which is why it spread to almost every engine since while the studio\'s four-letter codes stayed put. It is the one cheat that became a technical term.',
    },
    response: [
      'hook fired. one layer of the next front door is not there.',
      '',
      'the only one of these that turned into a real word. it',
      'means what it says: the test that stops you is switched off.',
    ],
    hints: [
      'the geometry test that stops you walking through a solid wall has a name, and switching it off has the same name. it is the one cheat that graduated into an actual engineering term.',
    ],
  },
  {
    id: 'konami',
    fx: 'one_up',
    // Typed form of the sequence, for the mobile shell — the desktop listens
    // for the actual arrow keys. One hook, two ways in.
    code: 'uuddlrlrba',
    class: 'comfort',
    title: 'thirty lives',
    effect: { kind: 'extra_life' },
    origin: {
      game: 'Gradius / Contra',
      year: 1985,
      studio: 'Konami',
      note: 'A programmer porting a shooter to the home console could not beat his own game while testing it, so he added a sequence that made it survivable and meant to remove it before shipping. He forgot. Three years later another game used it to grant thirty lives and made it the most widely known input in the medium — a piece of forgotten debug code that became a handshake.',
    },
    response: [
      'hook fired. one life banked.',
      '',
      'a man porting a shooter could not beat his own game, so he',
      'wrote himself a way through and forgot to take it out.',
      'thirty years later everyone still knows it by heart.',
    ],
    hints: [
      'a tester could not beat the game he was porting, so he wrote himself a way through and meant to delete it before release. he forgot, and it became the most widely known input anyone has ever typed. try it the way it was meant to be entered.',
    ],
  },
];

/** Lookup by id — the collection tab and the store both need it. */
export function cheatById(id: string): CheatDef | undefined {
  return CHEATS.find((c) => c.id === id);
}
