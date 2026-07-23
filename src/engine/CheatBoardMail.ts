/**
 * The mail that arrives the first time a player lands one of the hooks.
 *
 * It comes from the previous owner — the same voice that mails PHANTOM CARRIER
 * on the third completed job — and reads as a message that went out on a timer.
 * Attached is the PHANTOM DEBUG BOARD, which is not for sale in `gateway.exe`
 * at any price and never will be. Opening the mail installs it, so the body's
 * claim is literally true: the same contract the music attachment already
 * honours.
 *
 * On tone: he is not a tutorial. He left hooks in a machine because he was the
 * kind of person who leaves hooks in machines, and this reads like someone
 * describing a habit rather than documenting a feature. The player will work
 * out what the collection does by opening it.
 *
 * Idempotency lives on the persisted install flag rather than here, exactly the
 * way `hasTrack` guards the music beats: the mail is the board's only source,
 * so "already installed" is a reload-proof record that the beat fired.
 */

import type { MailItem } from '../types/game';

export const CHEAT_BOARD_MAIL: Pick<
  MailItem,
  'from' | 'subject' | 'body' | 'faction'
> = {
  from: '[previous_owner]',
  subject: 'so you found one',
  faction: 'neutral',
  body: `This one is not on a timer. It went out because you typed something into that box that only about four people alive would think to type.

I should explain, and I am going to do it badly.

I never learned to work on a machine I could not get back into. Not out of caution — out of temperament. Every box I ever owned, the first thing I did was put a door in it that only I knew about, and then I named the door after something. It is a bad habit. It is arguably the habit that got me caught. But by the time I understood that, I had been doing it for twenty years and the naming was the part I liked.

The ones in your gateway are named after codes. You will know some of them the moment you see them, if you are the right age and had the wrong hobbies. I was not being clever. I was being sentimental, at four in the morning, alone, which is when all of this gets built.

Attached is the board I used to keep track of them, because there are more than I could hold in my head. It fits the free slot on the left of the case — do not look for the free slot, it will have found it by the time you read this line. It is not for sale anywhere and it never was. I made two. This is the other one.

It only shows you the doors you have already opened. That is not a security feature, it is a preference. Somebody handed me a list once and it ruined the whole thing for a year.

— [previous_owner]
ps. some of the doors cost more than others. the board will tell you which, and it will not stop you, and neither will I.
[hardware installs on open]`,
};
