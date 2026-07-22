import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';
import { usePlayerStore } from './playerStore';
import { MUSIC_MAIL_BEATS } from '../engine/MusicMail';

/**
 * The early-game release mails, end to end through the store.
 *
 * The pure schedule is covered in `MusicMail.test.ts`; what matters here is the
 * wiring: a beat posts a real mail, and OPENING that mail is what puts the
 * track in the collection. The body promises "attachment saved on open", so if
 * this ever regresses the game is lying to the player in prose.
 */
describe('deliverMusicMail', () => {
  beforeEach(() => {
    useGameStore.getState().hardReset();
    usePlayerStore.getState().resetAll();
  });

  const inbox = () => useGameStore.getState().mail.filter((m) => !m.outgoing);
  const withAttachment = () => inbox().filter((m) => m.attachmentTrackId);

  it('stays quiet before the first job is done', () => {
    useGameStore.getState().deliverMusicMail();
    expect(withAttachment()).toHaveLength(0);
  });

  it('posts the first beat once a job is complete', () => {
    usePlayerStore.getState().markMissionCompleted('m-1');
    useGameStore.getState().deliverMusicMail();

    const mails = withAttachment();
    expect(mails).toHaveLength(1);
    expect(mails[0]!.attachmentTrackId).toBe(MUSIC_MAIL_BEATS[0]!.trackId);
    expect(mails[0]!.from).toBe(MUSIC_MAIL_BEATS[0]!.mail.from);
    expect(mails[0]!.read).toBe(false);
  });

  it('does not hand the track over until the mail is opened', () => {
    usePlayerStore.getState().markMissionCompleted('m-1');
    useGameStore.getState().deliverMusicMail();
    expect(usePlayerStore.getState().unlockedTrackIds).toEqual([]);

    const mail = withAttachment()[0]!;
    useGameStore.getState().markMailRead(mail.id);
    expect(usePlayerStore.getState().unlockedTrackIds).toEqual([
      MUSIC_MAIL_BEATS[0]!.trackId,
    ]);
  });

  it('re-reading a mail does not duplicate the track', () => {
    usePlayerStore.getState().markMissionCompleted('m-1');
    useGameStore.getState().deliverMusicMail();
    const mail = withAttachment()[0]!;
    useGameStore.getState().markMailRead(mail.id);
    useGameStore.getState().markMailRead(mail.id);
    expect(usePlayerStore.getState().unlockedTrackIds).toHaveLength(1);
  });

  it('will not re-post a beat whose track is already collected', () => {
    // The collection IS the fired-flag, and it is persisted — which is what
    // stops the beat re-firing on every reload without a second thing to save.
    usePlayerStore.getState().markMissionCompleted('m-1');
    usePlayerStore.getState().unlockTrack(MUSIC_MAIL_BEATS[0]!.trackId);
    useGameStore.getState().deliverMusicMail();
    expect(withAttachment()).toHaveLength(0);
  });

  it('walks the beats in order as jobs pile up', () => {
    const seen: string[] = [];
    for (let done = 1; done <= 4; done++) {
      usePlayerStore.getState().markMissionCompleted(`m-${done}`);
      useGameStore.getState().deliverMusicMail();
      for (const m of withAttachment()) {
        if (!seen.includes(m.attachmentTrackId!)) {
          seen.push(m.attachmentTrackId!);
          useGameStore.getState().markMailRead(m.id);
        }
      }
    }
    expect(seen).toEqual(MUSIC_MAIL_BEATS.map((b) => b.trackId));
  });

  it('runs dry once both releases have been sent', () => {
    for (const beat of MUSIC_MAIL_BEATS) {
      usePlayerStore.getState().unlockTrack(beat.trackId);
    }
    usePlayerStore.getState().markMissionCompleted('m-1');
    useGameStore.getState().deliverMusicMail();
    expect(withAttachment()).toHaveLength(0);
  });
});
