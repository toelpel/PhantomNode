/**
 * A *lead* is a thread pulled from a hack: completing a qualifying breach
 * (stealing a file, tracing a handle) can surface a pointer to the *next*
 * target, with a narrative reason drawn from what you just took. Leads pin up
 * on the Investigation Board; following one reveals a hidden server and spawns
 * a linked contract — a self-generating investigation chain, the game's second
 * (non-monetary) progression axis. See LeadEngine + the Investigation app.
 */
export interface Lead {
  id: string;
  /** Groups leads that belong to the same investigation chain. */
  threadId: string;
  /** 1-based position within the thread (step 1 is the first lead of a chain). */
  step: number;
  /** The through-line subject of record the thread is *about*. */
  subject: string;
  /** The server the lead was extracted from. */
  fromServerId: string;
  /** The completed contract the lead dropped out of. */
  fromMissionId: string;
  /** The next target this lead reveals and points a contract at. */
  revealServerId: string;
  /** Player-facing reason to follow it (references the subject + next target). */
  hint: string;
  /** Set once the player has followed it (revealed the target + spawned the contract). */
  followed: boolean;
}
