export interface PlayerHardware {
  cpuSlots: number;
  cpuLevel: number;
  ramGb: number;
  modemSpeed: number;
  encryption: number;
  /**
   * Network Scanner module. Drives two things:
   *   • how far past a known node you can sense ghost outlines (range)
   *   • how fast a manual probe resolves a ghost into a fully-known node
   * The previous gateway owner left a basic L1 scanner installed.
   */
  scanner: number;
}

export type SoftwareCategory =
  | 'ai_disrupter'
  | 'proxy_bypass'
  | 'password_cracker'
  | 'log_deleter'
  | 'trace_tracker'
  | 'ip_spoofer'
  | 'file_copier'
  | 'bank_tool';

export interface Software {
  id: string;
  name: string;
  version: number;
  category: SoftwareCategory;
  cpuCost: number;
  price: number;
  description: string;
}

export interface HardwareSlot {
  type: 'cpu' | 'ram' | 'modem' | 'encryption';
  level: number;
  slots: number;
}

/**
 * Per-minigame skill progression. Each successful, hand-played completion
 * adds points based on the target's security level. Crossing a threshold
 * unlocks AUTOPILOT for targets at or below that security tier — the
 * "I've done this a hundred times" muscle-memory feeling.
 *
 * Skipped (autopiloted) completions do NOT add mastery, which prevents a
 * trivialisation cascade.
 */
export type MasteryCategory =
  | 'proxy_bypass'
  | 'password_cracker'
  | 'log_deleter'
  | 'access_terminal'
  | 'bank_wash'
  | 'social_engineering';

export interface MasteryState {
  proxy_bypass: number;
  password_cracker: number;
  log_deleter: number;
  access_terminal: number;
  bank_wash: number;
  social_engineering: number;
}
