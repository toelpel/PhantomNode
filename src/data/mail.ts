import type { MailItem } from '../types/game';

/**
 * Phase 1 season-1 hook: the haunted gateway. A previous owner left a note.
 */
export const SEED_MAIL: MailItem[] = [
  {
    id: 'mail-001',
    from: '[REDACTED]',
    subject: 'If you are reading this',
    body: `Whoever you are — the trace was faster than I expected. They sniffed me out at the Helios hop, and I didn't have time to scrub.

The gateway is yours now. I had it modified — extra encryption silicon under the lid, the previous serial scrubbed, an L1 perimeter scanner soldered onto the board. It will hold up to ratings that should not hold up.

About the scanner: I left it pointed outward. You can see your two ISP uplinks and the backdoor I keep on the [REDACTED] Node. Everything else is fog. Open the netmap, click any [?] dot, and the scanner will resolve it into a real IP — slowly at L1. Upgrade it in the Hardware app the moment you can afford to. Every hack you pull also harvests the target's routing table, so the map grows on its own.

Three rules. Listen.

1. HELIX is not what they seem. Their contracts pay too well, and the targets are too convenient. Read between the briefings.
2. VANCE is worse. Cleaner, smarter, and they file every transaction. They will own you the second you sign.
3. The Federal Surveillance Bureau has a new AI on their trace stack. It learns. If you sit on a connection too long, it remembers your pattern.

Stay independent for as long as you can afford to. Take the small jobs. Build hardware before you build a reputation.

I left a starter wallet on the gateway. ¢5,000. It is not much. Make it last.

One thing nobody tells you until it is too late: the box is not free to keep. The people who rent me the rack take their money on a cycle, automatically, and the charge grows with whatever you bolt onto the board — so a fat rig is a standing debt, not a trophy. Watch the RENT figure in the taskbar; ledger.exe has the whole picture and lets you settle early. Pay ahead when you are flush. It never costs you the time you already hold.

Miss it and they will not chase you. They send a recovery agent and take a part off the board — the sound card first, the things you actually hack with last. You get one cycle of grace, and they tell you exactly what goes next. I let it happen once. Do not.

— [previous_owner]
ps. if you ever see the handle GHOST_7 in the network, do not trace them. trust me.`,
    timestamp: 0,
    read: false,
    faction: 'neutral',
  },
  {
    id: 'mail-002',
    from: 'Anonymous Broker',
    subject: 'Welcome to the darknet exchange',
    body: `Your gateway pinged our broker network. We have contracts. You have skill (or you will).

Check the contract board. We do not negotiate up. We do not reissue. We do not pay if you get caught.

Use the bounce route. Scrub the logs. Never the same route twice.`,
    timestamp: 0,
    read: false,
    faction: 'independent',
  },
];
