/**
 * Two releases arrive by mail in the early game.
 *
 * A collection that starts empty is a feature you have to be told about; one
 * that starts with something in it is a feature you discover. But handing
 * tracks over at boot would bury them under the eleven other things a new
 * agent is reading, so both beats fire on real milestones instead.
 *
 * The pairing with the existing trainer arc is deliberate. ECHO_3 gives you
 * one after your first job — the way someone who likes you passes along
 * something they made. The previous owner's own recording arrives on your
 * third, in the same beat where ECHO_3 signs off with *"the previous owner of
 * your gateway left something behind. you will find out."* That line has been
 * in the game with nothing behind it; now there is.
 *
 * Idempotency comes free: both tracks are `origin: 'mail'`, so the mail is
 * their only source, and "already in the collection" is a persisted fact. No
 * extra flag to save, and no beat can re-fire across a reload.
 */

import type { MailItem } from '../types/game';

export interface MusicMailBeat {
  /** Completed-mission count that triggers it. */
  afterCompletions: number;
  trackId: string;
  mail: Pick<MailItem, 'from' | 'subject' | 'body' | 'faction'>;
}

export const MUSIC_MAIL_BEATS: readonly MusicMailBeat[] = [
  {
    afterCompletions: 1,
    trackId: 'hex-bloom',
    mail: {
      from: 'ECHO_3',
      subject: 'for the quiet part',
      faction: 'independent',
      body: `saw the payment clear. nice work for a first job.

something nobody tells new agents: most of this work is waiting. the trace bar does not move faster because you are watching it, and the four minutes after a clean exit are the longest four minutes there are.

so — attached. i make these between jobs. HEX BLOOM, mine, not very good, do not care. it will sit in tracker.exe until you have something to play it on.

you probably do not. the stock board ships with no audio device at all — the last owner either stripped it or never fitted one. an OPL-2 is ¢1,200 in gateway.exe and it sounds like 1989, which is the correct amount of money for something that sounds like 1989. the wavetable cards are where it gets serious.

get one before you get a better cracker. i am aware that is bad advice.

— ECHO_3
[attachment saved to tracker.exe on open]`,
    },
  },
  {
    afterCompletions: 3,
    trackId: 'phantom-carrier',
    mail: {
      from: '[previous_owner]',
      subject: 'scheduled: +90d',
      faction: 'neutral',
      body: `This went out on a timer. If you are reading it, the timer ran out, which means I did not come back to reset it. You know what that means as well as I do.

There is one file on that gateway I never told you about, because it is not worth anything and I did not want it sold with the hardware. It is attached now.

PHANTOM CARRIER. Never released it, never sent it to anyone. The figure that runs through it is the modem my father owned — the sound it made when it locked on. I sampled it from memory, so it is wrong, and I kept it wrong, because the memory is what I wanted and not the modem.

It does not fade out at the end. It stops in the middle of the figure. That was not a mistake either.

Play it loud enough that the room is not quiet. That box is a bad place to sit in silence, and I would know.

— [previous_owner]
ps. you will find others out there. people leave releases on hosts the way they used to carve names into things. take them. they are the only thing on any of those machines that nobody is counting.
[attachment saved to tracker.exe on open]`,
    },
  },
];

/**
 * Which beat (if any) should fire at this completion count.
 *
 * Pure, so the schedule is testable without touching the mail store. `has`
 * reports whether the player already holds a track — the caller passes
 * `playerStore.hasTrack`.
 */
export function beatFor(
  completedCount: number,
  has: (trackId: string) => boolean,
): MusicMailBeat | null {
  // Scan in order and take the first unfired beat that is due, so a player who
  // somehow jumps two completions at once still gets both, one per event,
  // rather than silently skipping the earlier one.
  for (const beat of MUSIC_MAIL_BEATS) {
    if (completedCount >= beat.afterCompletions && !has(beat.trackId)) {
      return beat;
    }
  }
  return null;
}
