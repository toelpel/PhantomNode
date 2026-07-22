import { describe, it, expect } from 'vitest';
import { MUSIC_MAIL_BEATS, beatFor } from './MusicMail';
import { TRACKS } from '../data/tracks';

const never = () => false;
const always = () => true;

describe('MUSIC_MAIL_BEATS', () => {
  it('delivers only mail-origin releases', () => {
    // A beat that hands over a factory track would be giving away something
    // the player is meant to buy; one that hands over a drop would make a
    // world release un-findable.
    for (const beat of MUSIC_MAIL_BEATS) {
      const track = TRACKS.find((t) => t.id === beat.trackId);
      expect(track, `${beat.trackId} must exist`).toBeDefined();
      expect(track!.origin).toBe('mail');
    }
  });

  it('covers every mail-origin release exactly once', () => {
    const mailed = TRACKS.filter((t) => t.origin === 'mail').map((t) => t.id);
    const delivered = MUSIC_MAIL_BEATS.map((b) => b.trackId);
    expect([...delivered].sort()).toEqual([...mailed].sort());
  });

  it('does not fire at boot', () => {
    // The brief was explicit: early game, not the opening minute. A release
    // handed over at boot is buried under everything else a new agent reads.
    for (const beat of MUSIC_MAIL_BEATS) {
      expect(beat.afterCompletions).toBeGreaterThanOrEqual(1);
    }
  });

  it('is ordered by when it fires', () => {
    const at = MUSIC_MAIL_BEATS.map((b) => b.afterCompletions);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it('writes a mail worth opening', () => {
    for (const beat of MUSIC_MAIL_BEATS) {
      expect(beat.mail.from.length).toBeGreaterThan(2);
      expect(beat.mail.subject.length).toBeGreaterThan(3);
      expect(beat.mail.body.length).toBeGreaterThan(200);
    }
  });
});

describe('beatFor', () => {
  it('stays quiet before the first job lands', () => {
    expect(beatFor(0, never)).toBeNull();
  });

  it('fires the first beat on the first completion', () => {
    expect(beatFor(1, never)?.trackId).toBe(MUSIC_MAIL_BEATS[0]!.trackId);
  });

  it('never re-fires a beat the player already holds', () => {
    // Idempotency comes from the collection itself: both tracks are mail-only,
    // so "already owned" is a persisted, reload-proof record that it fired.
    expect(beatFor(99, always)).toBeNull();
  });

  it('does not skip an earlier beat when completions jump', () => {
    // A player who finishes two jobs between checks still gets both, one per
    // event, rather than silently losing the first.
    const first = beatFor(5, never);
    expect(first?.trackId).toBe(MUSIC_MAIL_BEATS[0]!.trackId);
    const held = new Set([first!.trackId]);
    const second = beatFor(5, (id) => held.has(id));
    expect(second?.trackId).toBe(MUSIC_MAIL_BEATS[1]!.trackId);
  });

  it('runs dry once every beat has fired', () => {
    const held = new Set<string>();
    for (let i = 0; i < MUSIC_MAIL_BEATS.length; i++) {
      const beat = beatFor(99, (id) => held.has(id));
      expect(beat).not.toBeNull();
      held.add(beat!.trackId);
    }
    expect(beatFor(99, (id) => held.has(id))).toBeNull();
  });
});
