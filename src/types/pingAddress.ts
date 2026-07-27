/**
 * An address that answers with something other than the truth.
 *
 * The catalog entry proper — title, summary, cue and the origin prose that
 * makes the collection worth reading — lives in `shellEggs.ts` under `eggId`,
 * exactly like every other shell egg. What lives here is only what is
 * address-shaped: the number, its other spellings, and what comes back.
 */
export interface PingAddressDef {
  /** Canonical dotted quad. Matched after normalisation, never as raw text. */
  address: string;
  /** Other spellings that mean the same address (`localhost`, `::1`). */
  aliases?: readonly string[];
  /** The shell-egg catalog entry this lands. */
  eggId: string;
  /**
   * The transcript, below the `PING …` header the command prints itself.
   *
   * Absent when the answer depends on live state and the shell has to build it
   * — the loopback reply quotes a map marker that does not exist until the egg
   * lands. An absent reply is a statement that the command owns this one, not
   * an entry that forgot its prose.
   */
  reply?: readonly string[];
}
