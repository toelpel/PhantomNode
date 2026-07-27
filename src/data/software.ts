import type { Software } from '../types/player';

// Prices and hardware demands escalate steeply with version. A tool's ram/bw/gpu
// costs are omitted when it runs on a bare starter box; the top-tier tools gate
// on the newer axes (v4 crackers want a GPU, exfil wants bandwidth, etc.). See
// RequirementsEngine for how a gateway's capacity is measured against these.
export const SOFTWARE_CATALOG: Software[] = [
  // Proxy-Bypass
  {
    id: 'proxy-1',
    name: 'Proxy-Bypass v1',
    version: 1,
    category: 'proxy_bypass',
    cpuCost: 1,
    price: 1000,
    description: 'Breaks 1 proxy layer at a time.',
  },
  {
    id: 'proxy-2',
    name: 'Proxy-Bypass v2',
    version: 2,
    category: 'proxy_bypass',
    cpuCost: 2,
    price: 2400,
    description: 'Breaks proxy layers 50% faster.',
  },
  {
    id: 'proxy-3',
    name: 'Proxy-Bypass v3',
    version: 3,
    category: 'proxy_bypass',
    cpuCost: 3,
    ramCost: 8,
    price: 4200,
    description: 'Breaks 3 layers near-simultaneously.',
  },
  {
    id: 'proxy-4',
    name: 'Proxy-Bypass v4',
    version: 4,
    category: 'proxy_bypass',
    cpuCost: 4,
    ramCost: 8,
    gpuCost: 1,
    price: 9000,
    description: 'Counters adaptive proxy walls.',
  },
  // Password-Cracker
  {
    id: 'crack-1',
    name: 'Password-Cracker v1',
    version: 1,
    category: 'password_cracker',
    cpuCost: 1,
    price: 900,
    description: 'Basic dictionary + brute force.',
  },
  {
    id: 'crack-2',
    name: 'Password-Cracker v2',
    version: 2,
    category: 'password_cracker',
    cpuCost: 2,
    price: 3000,
    description: '2x crack speed, partial-guess assist.',
  },
  {
    id: 'crack-3',
    name: 'Password-Cracker v3',
    version: 3,
    category: 'password_cracker',
    cpuCost: 3,
    ramCost: 8,
    price: 6400,
    description: '3x crack speed, supports salted hashes.',
  },
  {
    id: 'crack-4',
    name: 'Password-Cracker v4',
    version: 4,
    category: 'password_cracker',
    cpuCost: 4,
    ramCost: 16,
    gpuCost: 2,
    price: 13000,
    description: 'GPU-accelerated, breaks mil-grade keys.',
  },
  {
    // The gamble partner to the guaranteed Password-Cracker (Uplink's
    // Dictionary_Hacker): dirt cheap and fast, but it only lands when the target
    // is soft enough for a wordlist — bounce off anything above its version and
    // the attempt just wastes trace. Reliability vs. gamble, same job (story #4).
    id: 'dict-hacker',
    name: 'Dictionary-Hacker v2',
    version: 2,
    category: 'password_cracker',
    resolveClass: 'gamble',
    cpuCost: 1,
    price: 700,
    description:
      'Fast wordlist bet — cracks soft (≤v2) auth in a blink, whiffs on anything harder.',
  },
  // Log Deleter
  {
    id: 'log-1',
    name: 'LogScrubber v1',
    version: 1,
    category: 'log_deleter',
    cpuCost: 1,
    price: 500,
    description:
      'Wipes the contents of a log entry and leaves the row behind. Any pursuer worth the name reads what is missing — the cheapest cleanup there is, and it barely counts as one.',
  },
  {
    id: 'log-2',
    name: 'LogScrubber v2',
    version: 2,
    category: 'log_deleter',
    cpuCost: 1,
    price: 1500,
    description:
      'Removes the entry and leaves a blank space where it was. Obviously deliberate, and a good pursuer recovers what stood there. Twice the scrub speed.',
  },
  {
    id: 'log-3',
    name: 'LogScrubber v3',
    version: 3,
    category: 'log_deleter',
    cpuCost: 2,
    price: 3000,
    description:
      'Closes the gap and renumbers the records around it. Nothing looks out of place, and only an elite pursuer finds the seam. Three times the scrub speed.',
  },
  {
    id: 'log-4',
    name: 'LogScrubber v4',
    version: 4,
    category: 'log_deleter',
    cpuCost: 2,
    ramCost: 8,
    price: 5600,
    description:
      'Closes the gap and re-times the surrounding entries to match. There is nothing left to find, by anyone. Four times the scrub speed.',
  },
  // Log Forge — premium: overwrite a footprint's source instead of deleting it.
  // A plain delete is undeleted by an elite (high-heat) pursuer; an overwritten
  // log survives that AND retargets the source, diverting an ordinary tracer onto
  // a decoy. The mechanical basis for framing (frame_user).
  {
    id: 'log-forge',
    name: 'LogForge',
    version: 1,
    category: 'log_forge',
    cpuCost: 2,
    ramCost: 8,
    price: 9000,
    description:
      'Overwrite an access log\'s source instead of deleting it — survives undelete and pins the blame elsewhere.',
  },
  // Trace Tracker — an INSTRUMENT, not a payload: it never occupies a loadout
  // slot (see LoadoutEngine.INSTRUMENT_CATEGORIES) and works from the moment
  // it's owned. What it buys is how much of the trace you can read; v1 is
  // priced as an early necessity because flying blind stops being interesting
  // fast. See `engine/TraceReadout`.
  {
    id: 'trace-1',
    name: 'Trace-Tracker v1',
    version: 1,
    category: 'trace_tracker',
    cpuCost: 1,
    price: 700,
    description:
      'Resolves the trace from a coarse band into the exact figure — live percentage, per-tick climb rate and ETA to landfall.',
  },
  {
    id: 'trace-2',
    name: 'Trace-Tracker v2',
    version: 2,
    category: 'trace_tracker',
    cpuCost: 1,
    price: 3800,
    description:
      'Everything v1 reads, plus which of your own bounce hops the investigators have worked back to — and how many dirty hops still stand between them and your gateway.',
  },
  // IP Spoofer
  {
    id: 'spoof-1',
    name: 'IP-Spoofer v1',
    version: 1,
    category: 'ip_spoofer',
    cpuCost: 1,
    price: 1500,
    description: 'Adds 1 fake bounce node to confuse trace.',
  },
  {
    id: 'spoof-2',
    name: 'IP-Spoofer v2',
    version: 2,
    category: 'ip_spoofer',
    cpuCost: 2,
    price: 4800,
    description: 'Adds 2 fake hops, slows passive trace.',
  },
  // File Copier
  {
    id: 'copy-1',
    name: 'File-Copier v1',
    version: 1,
    category: 'file_copier',
    cpuCost: 1,
    price: 700,
    description: 'Exfiltrate files at modem speed.',
  },
  {
    id: 'copy-2',
    name: 'File-Copier v2',
    version: 2,
    category: 'file_copier',
    cpuCost: 1,
    bwCost: 2,
    price: 2200,
    description: 'Parallel chunk transfer, 2x throughput.',
  },
  // AI Disrupter — softens a server's proxy + password strength when used
  // during the cleaning phase. Counter-loop to world-hardening.
  {
    id: 'ai-1',
    name: 'AI-Disrupter v1',
    version: 1,
    category: 'ai_disrupter',
    cpuCost: 2,
    ramCost: 8,
    price: 3800,
    description:
      'Softens target proxy/password by 1 on cleanup. Deploy mid-hack to blind an AI Sentinel.',
  },
  {
    id: 'ai-2',
    name: 'AI-Disrupter v2',
    version: 2,
    category: 'ai_disrupter',
    cpuCost: 3,
    bwCost: 2,
    ramCost: 16,
    gpuCost: 1,
    price: 10000,
    description:
      'Softens by 1 + small trace reduction. Blinds an AI Sentinel harder when deployed mid-hack.',
  },
  // Bank Tool
  {
    id: 'bank-1',
    name: 'BankAdmin Toolkit v1',
    version: 1,
    category: 'bank_tool',
    cpuCost: 2,
    price: 5600,
    description: 'Required for bank_transfer missions.',
  },
  {
    id: 'bank-2',
    name: 'BankAdmin Toolkit v2',
    version: 2,
    category: 'bank_tool',
    cpuCost: 2,
    bwCost: 2,
    ramCost: 8,
    price: 12000,
    description: 'Faster transfers, bypasses 2FA.',
  },
  // LAN Suite — Scan/Probe/Spoof/Force inside a breached target's internal
  // network. Higher versions make every verb quieter (less trace per action).
  {
    id: 'lan-1',
    name: 'LAN-Suite v1',
    version: 1,
    category: 'lan',
    cpuCost: 2,
    price: 4200,
    description: 'Scan/Probe/Spoof/Force an internal LAN. Baseline noise.',
  },
  {
    id: 'lan-2',
    name: 'LAN-Suite v2',
    version: 2,
    category: 'lan',
    cpuCost: 3,
    bwCost: 2,
    ramCost: 8,
    price: 8600,
    description: 'Quieter traversal — less trace per verb.',
  },
  {
    id: 'lan-3',
    name: 'LAN-Suite v3',
    version: 3,
    category: 'lan',
    cpuCost: 4,
    bwCost: 3,
    ramCost: 16,
    gpuCost: 1,
    price: 16000,
    description: 'Near-silent Scan/Probe/Spoof; muffled Force.',
  },
];

export const STARTER_SOFTWARE_IDS = [
  'proxy-1',
  'crack-1',
  'log-1',
  'copy-1',
];

export function getSoftwareById(id: string): Software | undefined {
  return SOFTWARE_CATALOG.find((s) => s.id === id);
}
