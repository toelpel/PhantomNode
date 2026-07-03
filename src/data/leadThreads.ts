/**
 * Hand-authored investigation threads — the designed spines that run *through*
 * the procgen lead system (LeadEngine). Each has a fixed subject through-line,
 * an ordered set of reveal targets, and a final payoff, so the marquee cases
 * (the Phantom Node Season-1 arc) read as authored stories rather than random
 * chains. Procgen threads still self-generate around these.
 */

export interface LeadThreadStep {
  /** The through-line subject of record for this step (stays on-thread). */
  subject: string;
  /** The server this step reveals + points its contract at. Must exist in the world. */
  revealServerId: string;
  /** Player-facing reason to follow it. */
  hint: string;
}

export interface LeadThreadPayoff {
  credits: number;
  rating: number;
  mailFrom: string;
  mailSubject: string;
  mailBody: string;
}

export interface LeadThread {
  id: string;
  /** step N (1-based) → steps[N-1]. Length = number of leads in the chain. */
  steps: LeadThreadStep[];
  payoff: LeadThreadPayoff;
}

/**
 * Season 1 — "Phantom Node". The through-line is WRAITH, the previous owner of
 * your gateway, whose backdoor haunts the boot arc. Follow their old dead-drop
 * through the darknet into an ancient research net where their real identity is
 * buried. Seeded onto the board at new-game as the opening hook.
 */
const PHANTOM_NODE: LeadThread = {
  id: 'phantom-node',
  steps: [
    {
      subject: 'WRAITH (prev. gateway owner)',
      revealServerId: 'darknet-shade',
      hint: "WRAITH's old dead-drop still routes through Shade Relay Epsilon — pull the drop map before it rotates.",
    },
    {
      subject: 'WRAITH (prev. gateway owner)',
      revealServerId: 'darknet-ghost',
      hint: 'The drop map points to Ghost Protocol — WRAITH cached something there they never came back for.',
    },
    {
      subject: 'WRAITH (prev. gateway owner)',
      revealServerId: 'acad-archon',
      hint: "The cache decrypts to an old Archon Research Net account — WRAITH's real name is buried in its archives.",
    },
  ],
  payoff: {
    credits: 6000,
    rating: 8,
    mailFrom: 'WRAITH',
    mailSubject: 're: you found me',
    mailBody:
      'So you pulled the whole thread. Then you know the gateway you are sitting on was never abandoned — I left it baited. The backdoor in your boot sector is mine, and now you know my name. Consider the debt inherited. We will talk again. — WRAITH',
  },
};

export const LEAD_THREADS: LeadThread[] = [PHANTOM_NODE];

export function getLeadThread(id: string): LeadThread | undefined {
  return LEAD_THREADS.find((t) => t.id === id);
}
