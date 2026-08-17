/**
 * What the scene says when your standing crosses a rung (#327).
 *
 * A player must never discover their standing only after it has hardened. The
 * audit for #320 measured somebody who accepts every contract on the board
 * landing at the bottom of the ladder — the correct answer for having done that
 * work, but it happened in total silence, so the first they learned of it was a
 * vendor refusing to deal, and by then the climb back is long.
 *
 * Every other consequence system in this game telegraphs: the Sentinel
 * announces a countermeasure a tick ahead, the legal ladder names each stage
 * before it bites, the trace warns at 75%. This is standing's channel.
 *
 * ## Rules these lines are written to
 *
 * - **Somebody noticed, nobody filed a report.** These are handles off the
 *   relay writing to you, not a system notification with a coloured badge. A
 *   downward message should read like being talked about.
 * - **The name, never the number** (#321). `{rung}` is substituted with what the
 *   scene now calls you and `{was}` with what it called you before; no beat may
 *   contain a digit, and a test asserts it.
 * - **One per crossing, and they rotate.** The store hands over how many times
 *   it has remarked on you; crossing the same boundary twice must not replay
 *   the same words, or the channel becomes wallpaper.
 */

export interface StandingBeat {
  /** The handle writing to you — a face from the relay, never a system. */
  from: string;
  subject: string;
  /** `{rung}` → what you are called now; `{was}` → what you were called. */
  body: string;
}

/** Somebody noticed you climbing. A climb nobody mentions did not happen. */
export const STANDING_UP: StandingBeat[] = [
  {
    from: 'NOVAKAIN',
    subject: 'people are saying your name',
    body:
      "somebody asked about you in a channel you are not in. that is how i know it is going well.\n\nthe read on you moved from {was} to {rung}. i have been here long enough to tell you that is not nothing — most handles never move at all, they just accumulate jobs until something accumulates them back.\n\ndo not get sentimental about it. it moves the other way just as easily.",
  },
  {
    from: 'SHARD',
    subject: 're: you',
    body:
      "i keep a column for who i will deal with and a column for who i will deal with reluctantly. you changed columns.\n\n{was} → {rung}. i do not congratulate people. i am telling you because it affects my prices, and i would rather you heard it from me than worked it out from an invoice.",
  },
  {
    from: 'TZAR',
    subject: 'you came up in conversation',
    body:
      "two people were arguing about a job last night and one of them used you as the example of how it should be done. i did not correct them.\n\nthe wire has you at {rung} now. it had you at {was}.\n\nthis is the part where most people start taking work they would have turned down last month, because they can afford to now. watch for that.",
  },
  {
    from: 'SABLE',
    subject: 'from the other side of the fence',
    body:
      "when i was blue team we kept a list. not of names — of shapes. how somebody works tells you who they work for.\n\nyour shape reads {rung} now, where it read {was}. that means the corporate side has stopped filing you as an asset and started filing you as weather.\n\ntake the compliment. it is the only one you will get from me.",
  },
];

/** Somebody noticed you sinking. This is the half that has to arrive early. */
export const STANDING_DOWN: StandingBeat[] = [
  {
    from: 'TZAR',
    subject: 'a word',
    body:
      "i am going to say this once and then never bring it up again.\n\npeople have started describing you as {rung}. a month ago it was {was}. i am not asking what you took or who paid for it. i am telling you the room heard about it before you thought to mention it.\n\nthe room always hears about it. that is what the room is for.",
  },
  {
    from: 'KALI_X',
    subject: 'not judging. observing.',
    body:
      "you have gone from {was} to {rung} and you did it in public, which is the part i find impressive.\n\nnobody is going to sit you down about this. they will just stop replying, and you will assume the relay is quiet tonight.\n\nanyway. good luck out there.",
  },
  {
    from: 'SHARD',
    subject: 'about our arrangement',
    body:
      "a note, since i deal in reputations and you are currently spending yours.\n\nmy read on you moved from {was} to {rung}. that changes what i am willing to put in front of you and what it costs. it is not personal — nothing i do is personal — it is that the people upstream of me ask who handled a thing before they ask what it is.\n\nfix it or do not. i price either.",
  },
  {
    from: 'MIRE',
    subject: '—',
    body:
      "{was}.\n\n{rung}.\n\nthat is all i wanted to say.",
  },
];

/**
 * The beat for a crossing. `remark` is how many times the scene has spoken up
 * already, so consecutive crossings — including bouncing back and forth over
 * one boundary — never replay the same words.
 */
export function standingBeatFor(
  direction: 'up' | 'down',
  remark: number,
): StandingBeat {
  const pool = direction === 'up' ? STANDING_UP : STANDING_DOWN;
  return pool[Math.abs(Math.floor(remark)) % pool.length]!;
}
