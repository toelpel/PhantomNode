import { describe, it, expect } from 'vitest';
import {
  pickAmbient,
  brokerHeadline,
  pickReply,
  trainerBeatsToFire,
  pickFresh,
  recentCapFor,
  castExchange,
  typingMsFor,
  classifyIntent,
  replyForIntent,
  conditionMet,
  eligibleExchanges,
  crossed,
} from './IrcEngine';
import type { CastLine, IrcWorldContext } from './IrcEngine';
import {
  AMBIENT_LINES,
  EXCHANGES,
  INTENT_REPLIES,
  PERSONAS,
  REACTIONS,
  REPLY_LINES,
  TRAINER_COMPLETE_BEATS,
  colorForHandle,
  personasIn,
} from '../data/irc';
import type { IrcExchange } from '../data/irc';
import { NPC_COLORS } from '../data/npc';

const first = () => 0;

const CTX_ZERO: IrcWorldContext = {
  rating: 0,
  heat: 0,
  hacks: 0,
  ghostContacted: false,
  ethics: 0,
};

describe('pickAmbient', () => {
  it('returns a line from the requested channel pool', () => {
    expect(pickAmbient('uplink', first)).toBe(AMBIENT_LINES.uplink[0]);
  });

  it('returns undefined for an unknown channel', () => {
    expect(pickAmbient('does-not-exist', first)).toBeUndefined();
  });
});

describe('brokerHeadline', () => {
  it('flags a HOT sector with its premium percentage', () => {
    const line = brokerHeadline('finance', 1.6);
    expect(line).toContain('HOT');
    expect(line).toContain('+60%');
  });

  it('describes a warm sector', () => {
    expect(brokerHeadline('crypto', 1.25).toLowerCase()).toContain('warm');
  });

  it('describes a cooling sector', () => {
    expect(brokerHeadline('media', 0.55).toLowerCase()).toContain('cooling');
  });
});

describe('pickReply', () => {
  it('is drawn from the canned reply pool', () => {
    expect(REPLY_LINES).toContain(pickReply(first));
  });
});

describe('trainerBeatsToFire', () => {
  it('fires no beat when no new job is done', () => {
    expect(trainerBeatsToFire(0, 0)).toEqual([]);
    expect(trainerBeatsToFire(1, 1)).toEqual([]); // already fired step 0
  });

  it('fires the next beat on a completion', () => {
    expect(trainerBeatsToFire(0, 1)).toEqual([0]);
    expect(trainerBeatsToFire(2, 3)).toEqual([2]);
  });

  it('catches up without skipping when the count jumps', () => {
    expect(trainerBeatsToFire(0, 3)).toEqual([0, 1, 2]);
  });

  it('never fires beyond the defined beats (graduation is terminal)', () => {
    expect(trainerBeatsToFire(0, 99)).toEqual([0, 1, 2]);
    expect(trainerBeatsToFire(TRAINER_COMPLETE_BEATS.length, 99)).toEqual([]);
  });

  it('has three completion beats, each with content', () => {
    expect(TRAINER_COMPLETE_BEATS).toHaveLength(3);
    for (const beat of TRAINER_COMPLETE_BEATS) {
      expect(beat.length).toBeGreaterThan(0);
    }
  });
});

describe('colorForHandle', () => {
  it('gives well-known handles a stable colour', () => {
    expect(colorForHandle('GHOST_7')).toBe('#ff3355');
    expect(colorForHandle('SHARD')).toBe('rgb(var(--color-accent))');
  });

  it('hashes unknown handles into the NPC palette deterministically', () => {
    const a = colorForHandle('RANDO_9');
    expect(colorForHandle('RANDO_9')).toBe(a);
    expect(NPC_COLORS).toContain(a);
  });
});

// ---------------------------------------------------------------------------
// No-repeat memory
// ---------------------------------------------------------------------------

describe('recentCapFor', () => {
  it('never remembers so much it forces a strict cycle', () => {
    for (let n = 2; n <= 40; n++) {
      expect(recentCapFor(n)).toBeLessThan(n);
      expect(recentCapFor(n)).toBeGreaterThanOrEqual(1);
    }
  });

  it('remembers nothing for a trivial pool', () => {
    expect(recentCapFor(1)).toBe(0);
    expect(recentCapFor(0)).toBe(0);
  });

  it('remembers most of a real pool', () => {
    // 17 uplink ambient lines → should walk most of them before repeating.
    expect(recentCapFor(17)).toBeGreaterThanOrEqual(10);
  });
});

describe('pickFresh', () => {
  it('never returns a recently-used item while a fresh one exists', () => {
    const pool = ['a', 'b', 'c'];
    for (let i = 0; i < 50; i++) {
      const got = pickFresh(pool, ['a', 'b'], () => Math.random());
      expect(got).toBe('c');
    }
  });

  it('falls back to the full pool when everything is recent', () => {
    const pool = ['a', 'b'];
    const got = pickFresh(pool, ['a', 'b'], first);
    expect(pool).toContain(got);
  });

  it('returns undefined for an empty pool', () => {
    expect(pickFresh([], [])).toBeUndefined();
  });

  it('avoids near-term repeats when a cap-sized ring feeds it', () => {
    // Simulate the drawing loop: remember every pick up to the cap, then check
    // that no draw collides with anything still inside the ring window.
    const pool = ['a', 'b', 'c', 'd', 'e'];
    const cap = recentCapFor(pool.length);
    const ring: string[] = [];
    let rng = 0.137;
    const rand = () => (rng = (rng * 9301 + 49297) % 233280 / 233280);
    for (let i = 0; i < 200; i++) {
      const got = pickFresh(pool, ring, rand)!;
      // A draw may only repeat something the ring has already forgotten.
      expect(ring.includes(got)).toBe(false);
      ring.push(got);
      while (ring.length > cap) ring.shift();
    }
  });
});

// ---------------------------------------------------------------------------
// Casting
// ---------------------------------------------------------------------------

describe('castExchange', () => {
  const pool = ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA'];

  it('assigns a distinct handle to every speaker slot', () => {
    const ex: IrcExchange = {
      id: 't',
      channel: 'x',
      lines: [
        { who: 0, text: 'one' },
        { who: 1, text: 'two' },
        { who: 0, text: 'again' },
      ],
    };
    const cast = castExchange(ex, pool)!;
    expect(cast).toHaveLength(3);
    // Slot 0 is the same person on both of their lines.
    expect(cast[0]!.from).toBe(cast[2]!.from);
    // Two distinct slots → two distinct handles.
    expect(cast[0]!.from).not.toBe(cast[1]!.from);
  });

  it('honours pinned cast entries', () => {
    const ex: IrcExchange = {
      id: 't',
      channel: 'x',
      cast: ['SHARD', null],
      lines: [
        { who: 0, text: 'quote' },
        { who: 1, text: 'reply' },
      ],
    };
    const cast = castExchange(ex, pool)!;
    expect(cast[0]!.from).toBe('SHARD');
    expect(cast[1]!.from).not.toBe('SHARD');
  });

  it('returns null when the channel cannot field enough distinct speakers', () => {
    const ex: IrcExchange = {
      id: 't',
      channel: 'x',
      lines: [
        { who: 0, text: 'a' },
        { who: 1, text: 'b' },
        { who: 2, text: 'c' },
      ],
    };
    expect(castExchange(ex, ['ONLY_ONE'])).toBeNull();
  });

  it('carries the reply flag through', () => {
    const ex: IrcExchange = {
      id: 't',
      channel: 'x',
      lines: [
        { who: 0, text: 'a' },
        { who: 1, text: 'b', at: true },
      ],
    };
    const cast = castExchange(ex, pool)! as CastLine[];
    expect(cast[1]!.at).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Pacing
// ---------------------------------------------------------------------------

describe('typingMsFor', () => {
  it('scales with length', () => {
    expect(typingMsFor('mm.')).toBeLessThan(
      typingMsFor('a much longer sentence that takes a moment to compose'),
    );
  });

  it('clamps to a readable floor and ceiling', () => {
    expect(typingMsFor('a')).toBeGreaterThanOrEqual(650);
    expect(typingMsFor('x'.repeat(500))).toBeLessThanOrEqual(3400);
  });

  it('a terse persona lands lines faster than a rambler', () => {
    const line = 'the same line from two different people';
    expect(typingMsFor(line, 0.5)).toBeLessThan(typingMsFor(line, 1.3));
  });
});

// ---------------------------------------------------------------------------
// Reading the player
// ---------------------------------------------------------------------------

describe('classifyIntent', () => {
  it('routes topics to their intent', () => {
    expect(classifyIntent('how many hops should my route have?')).toBe('route');
    expect(classifyIntent('i keep getting traced')).toBe('trace');
    expect(classifyIntent('where do i scrub logs')).toBe('logs');
    expect(classifyIntent('how do i make more credits')).toBe('money');
    expect(classifyIntent('which cracker should i buy')).toBe('tools');
    expect(classifyIntent('hello everyone')).toBe('greeting');
    expect(classifyIntent('thanks a lot')).toBe('thanks');
  });

  it('treats a bare question mark as a question', () => {
    expect(classifyIntent('is that even possible?')).toBe('question');
  });

  it('falls back to idle for unclassifiable chatter', () => {
    expect(classifyIntent('the weather is nice')).toBe('idle');
  });

  it('does not choke on punctuation or casing', () => {
    expect(classifyIntent('GHOST_7?!?!')).toBe('ghost');
  });
});

describe('replyForIntent', () => {
  it('draws from the matching intent pool', () => {
    const r = replyForIntent('route', first);
    expect(INTENT_REPLIES.route).toContain(r);
  });

  it('every intent has at least one reply', () => {
    for (const key of Object.keys(INTENT_REPLIES) as (keyof typeof INTENT_REPLIES)[]) {
      expect(INTENT_REPLIES[key].length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// World conditions
// ---------------------------------------------------------------------------

describe('conditionMet', () => {
  it('an ungated exchange is always eligible', () => {
    expect(conditionMet(undefined, CTX_ZERO)).toBe(true);
  });

  it('gates on each floor independently', () => {
    expect(conditionMet({ minRating: 20 }, CTX_ZERO)).toBe(false);
    expect(conditionMet({ minRating: 20 }, { ...CTX_ZERO, rating: 20 })).toBe(true);
    expect(conditionMet({ minHeat: 35 }, { ...CTX_ZERO, heat: 40 })).toBe(true);
    expect(conditionMet({ minHacks: 3 }, { ...CTX_ZERO, hacks: 2 })).toBe(false);
    expect(conditionMet({ ghost: true }, CTX_ZERO)).toBe(false);
    expect(conditionMet({ ghost: true }, { ...CTX_ZERO, ghostContacted: true, ethics: 0 })).toBe(true);
  });
});

describe('eligibleExchanges', () => {
  it('a fresh run only sees the ungated exchanges', () => {
    const early = eligibleExchanges('uplink', CTX_ZERO);
    expect(early.every((e) => conditionMet(e.when, CTX_ZERO))).toBe(true);
    const veteran = eligibleExchanges('uplink', {
      rating: 99,
      heat: 99,
      hacks: 99,
      ghostContacted: true,
      ethics: 0,
    });
    // A seasoned player unlocks strictly more to talk about.
    expect(veteran.length).toBeGreaterThan(early.length);
  });

  it('every channel with regulars has at least one ungated exchange to open on', () => {
    for (const ch of ['uplink', 'market', 'underground']) {
      expect(eligibleExchanges(ch, CTX_ZERO).length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// Content integrity
// ---------------------------------------------------------------------------

describe('exchange catalog', () => {
  it('every exchange can be cast from its own channel roster', () => {
    for (const ex of EXCHANGES) {
      const roster = personasIn(ex.channel).map((p) => p.handle);
      const cast = castExchange(ex, roster);
      expect(cast, `exchange ${ex.id} in #${ex.channel} cannot be cast`).not.toBeNull();
    }
  });

  it('every pinned handle actually idles in the exchange channel', () => {
    for (const ex of EXCHANGES) {
      const roster = new Set(personasIn(ex.channel).map((p) => p.handle));
      for (const pin of ex.cast ?? []) {
        if (pin) {
          expect(roster.has(pin), `${pin} pinned in #${ex.channel} but not a regular there`).toBe(
            true,
          );
        }
      }
    }
  });

  it('exchange ids are unique', () => {
    const ids = EXCHANGES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every reaction beat targets a channel with enough regulars for its lines', () => {
    for (const beats of Object.values(REACTIONS)) {
      for (const beat of beats) {
        const roster = personasIn(beat.channel);
        expect(
          roster.length,
          `reaction in #${beat.channel} needs ${beat.lines.length} voices`,
        ).toBeGreaterThanOrEqual(Math.min(beat.lines.length, 2));
      }
    }
  });

  it('every persona idles in at least one real channel', () => {
    for (const p of PERSONAS) {
      expect(p.channels.length).toBeGreaterThan(0);
    }
  });
});

describe('crossed', () => {
  it('is speed-independent — fires once per boundary regardless of step', () => {
    // 1× step across a 6-boundary.
    expect(crossed(5, 6, 6)).toBe(true);
    // 4× step that jumps clean over the boundary still fires.
    expect(crossed(28, 32, 30)).toBe(true);
    // No boundary crossed → no fire.
    expect(crossed(31, 34, 30)).toBe(false);
  });
});
