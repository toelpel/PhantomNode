import { describe, it, expect } from 'vitest';
import {
  pickAmbient,
  brokerHeadline,
  pickReply,
  trainerBeatsToFire,
} from './IrcEngine';
import {
  AMBIENT_LINES,
  REPLY_LINES,
  TRAINER_COMPLETE_BEATS,
  colorForHandle,
} from '../data/irc';
import { NPC_COLORS } from '../data/npc';

const first = () => 0;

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
    expect(colorForHandle('SHARD')).toBe('#00c8ff');
  });

  it('hashes unknown handles into the NPC palette deterministically', () => {
    const a = colorForHandle('RANDO_9');
    expect(colorForHandle('RANDO_9')).toBe(a);
    expect(NPC_COLORS).toContain(a);
  });
});
