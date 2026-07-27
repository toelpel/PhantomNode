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
  /**
   * Passive Traffic Monitor, 0..SENSOR_MAX. Decides how far from your gateway
   * you register other operators, and how much of them resolves — a blip, a
   * handle, whether they're neutral traffic or a rival hunting your contract.
   * Gates the INFORMATION only; cover traffic works on you either way.
   * See `engine/SensorEngine`.
   */
  sensor: number;
  /**
   * Discrete GPU tier, 0..GPU_MAX. 0 = no discrete GPU (starter gateway).
   * Only a handful of high-end tools (GPU-accelerated crackers, adaptive
   * AI-Disrupters) demand it — see `Software.gpuCost` and RequirementsEngine.
   */
  gpu: number;
  /**
   * Gateway sound card, 0..SOUNDCARD_MAX. 0 = no audio hardware (stock board).
   * Tier 1 is an FM card; 2+ are wavetable cards that render the soundtrack
   * through sampled instruments. Cosmetic by design — it gates nothing but the
   * music. See `engine/SoundcardEngine` and ADR-0001.
   */
  soundcard: number;
  /**
   * Gateway Motion Sensor, 0..MOTION_MAX. Uplink sold this for ¢10,000 and drove
   * it off a proximity counter that rose as federal agents closed on the physical
   * machine. It renders `LegalEngine`'s live case as a four-step reading in the
   * taskbar and gates NOTHING: without it every notice and countdown is unchanged.
   * The room tells you first; it is never the only thing that tells you.
   */
  motion: number;
}

export type SoftwareCategory =
  | 'ai_disrupter'
  | 'proxy_bypass'
  | 'password_cracker'
  | 'log_deleter'
  | 'log_forge'
  | 'trace_tracker'
  | 'ip_spoofer'
  | 'file_copier'
  | 'bank_tool'
  | 'lan';

export interface Software {
  id: string;
  name: string;
  version: number;
  category: SoftwareCategory;
  /**
   * Hardware demands. The gateway must SUPPLY at least this much on each axis
   * or the tool is installed-but-unrunnable (a hack silently skips it). Only
   * `cpuCost` is mandatory; the rest are omitted (treated as 0) for light
   * tools. Capacities: cpu = cpuSlots×cpuLevel, ram = ramGb, bandwidth =
   * modemSpeed, gpu = gpu. See RequirementsEngine.
   */
  cpuCost: number;
  ramCost?: number;
  bwCost?: number;
  gpuCost?: number;
  price: number;
  description: string;
  /**
   * What a higher VERSION buys for this tool (Uplink gave version three
   * meanings). Optional per-tool override; the default comes from the tool's
   * family in ToolResolution.CATEGORY_META (the single tunable source).
   *   gate  — buys *reach*: at/below the target level it works, above it fails.
   *   speed — buys *tempo*: always resolves, faster with the over-level margin.
   *   both  — fails below level (a gate) and the over-level margin is its speed.
   */
  versionRole?: VersionRole;
  /**
   * guaranteed — always resolves on a valid target (CPU-bound but sure).
   * gamble     — fast, but only bites a target soft enough for it (Uplink's
   *              Dictionary_Hacker vs Password_Breaker). Per-tool override.
   */
  resolveClass?: ResolveClass;
  /** Loud tools are what a rotating monitor can catch; quiet ones slip. */
  detection?: DetectionClass;
}

export type VersionRole = 'gate' | 'speed' | 'both';
export type ResolveClass = 'guaranteed' | 'gamble';
export type DetectionClass = 'loud' | 'quiet';

export interface HardwareSlot {
  type: 'cpu' | 'ram' | 'modem' | 'encryption';
  level: number;
  slots: number;
}

/** One tool loaded into a hack's slots — you can't bring more than the cap. */
export interface LoadoutEntry {
  category: SoftwareCategory;
  toolId: string;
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
  | 'social_engineering'
  | 'lan_infil';

export interface MasteryState {
  proxy_bypass: number;
  password_cracker: number;
  log_deleter: number;
  access_terminal: number;
  bank_wash: number;
  social_engineering: number;
  lan_infil: number;
}
