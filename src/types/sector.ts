/**
 * A server's *sector* is its line of business — orthogonal to ServerType.
 * Same building, different floors: a corporate node could be biotech,
 * finance, insurance, etc.
 *
 * Sector drives:
 *   • visual identity (icon glyph + accent shade on the NetMap)
 *   • the "Side Channel" actions in AccessTerminal (the freelance options
 *     that work even without an active mission)
 *   • the loot flavour written by LootForge
 *   • the world events that can fire (energy → blackout, biotech → patent
 *     leak, etc.)
 */
export type Sector =
  | 'core'
  | 'finance'
  | 'biotech'
  | 'insurance'
  | 'energy'
  | 'logistics'
  | 'media'
  | 'defense'
  | 'crypto'
  | 'research'
  | 'civic'
  | 'underground'
  | 'telecom'
  | 'identity'
  | 'ics'
  | 'gambling'
  | 'aerospace';

export interface SectorMeta {
  id: Sector;
  label: string;
  glyph: string;
  /** SVG stroke override for nodes with this sector (overrides the type colour). */
  accent: string;
  blurb: string;
}

export const SECTOR_META: Record<Sector, SectorMeta> = {
  core: {
    id: 'core',
    label: 'CORE',
    glyph: '◇',
    accent: '#7da6c8',
    blurb: 'undifferentiated relay',
  },
  finance: {
    id: 'finance',
    label: 'FINANCE',
    glyph: '$',
    accent: '#ffaa00',
    blurb: 'asset custody, wires, audit trails',
  },
  biotech: {
    id: 'biotech',
    label: 'BIOTECH',
    glyph: '⚕',
    accent: '#7affb4',
    blurb: 'clinical trials, patents, gene index',
  },
  insurance: {
    id: 'insurance',
    label: 'INSURE',
    glyph: '✚',
    accent: '#c4a7ff',
    blurb: 'actuarial tables, claims, fraud flags',
  },
  energy: {
    id: 'energy',
    label: 'ENERGY',
    glyph: '⚡',
    accent: '#ffd24a',
    blurb: 'grid scheduler, meter reads, ICS',
  },
  logistics: {
    id: 'logistics',
    label: 'LOGI',
    glyph: '⊞',
    accent: '#5ad6ff',
    blurb: 'fleet, customs, container tracking',
  },
  media: {
    id: 'media',
    label: 'MEDIA',
    glyph: '◐',
    accent: '#ff7ab2',
    blurb: 'news desk, ad pipes, leak archive',
  },
  defense: {
    id: 'defense',
    label: 'DEF',
    glyph: '✕',
    accent: '#ff5a4a',
    blurb: 'munitions catalog, asset ledger',
  },
  crypto: {
    id: 'crypto',
    label: 'CRYPTO',
    glyph: '◊',
    accent: '#b58cff',
    blurb: 'hot wallets, exchange order books',
  },
  research: {
    id: 'research',
    label: 'R&D',
    glyph: '⌬',
    accent: '#7ec8ff',
    blurb: 'whitepapers, prototype telemetry',
  },
  civic: {
    id: 'civic',
    label: 'CIVIC',
    glyph: '⌂',
    accent: '#c0c8d4',
    blurb: 'permits, voter rolls, court calendars',
  },
  underground: {
    id: 'underground',
    label: 'UGND',
    glyph: '⌖',
    accent: '#aa88ff',
    blurb: 'broker ledgers, drop maps',
  },
  telecom: {
    id: 'telecom',
    label: 'TELCO',
    glyph: '☎',
    accent: '#4ad9c0',
    blurb: 'subscriber location, SIM registry, call detail records',
  },
  identity: {
    id: 'identity',
    label: 'SSO',
    glyph: '⧉',
    accent: '#8f9bff',
    blurb: 'SSO tokens, directory, federated tenants',
  },
  ics: {
    id: 'ics',
    label: 'ICS',
    glyph: '⎔',
    accent: '#ff9a3c',
    blurb: 'grid SCADA, breaker control, RTU telemetry',
  },
  gambling: {
    id: 'gambling',
    label: 'CASINO',
    glyph: '♠',
    accent: '#ff5aa8',
    blurb: 'cash floor, chip ledger, mixer accounts',
  },
  aerospace: {
    id: 'aerospace',
    label: 'AERO',
    glyph: '✦',
    accent: '#9ad0ff',
    blurb: 'satellite uplink, orbital telemetry, ground station',
  },
};

/** A "side channel" is a sector-specific freelance action exposed in AccessTerminal. */
export interface SideChannel {
  id: string;
  label: string;
  blurb: string;
  /** Credit reward dropped to the player wallet. */
  reward: number;
  /** Trace bump cost for using this channel. */
  traceCost: number;
  /** Optional: shock this stock by N% on use. */
  stockShockPercent?: number;
  /** Optional: trigger a passive heat bump (will appear later). */
  heatBump?: number;
}

export const SECTOR_SIDE_CHANNELS: Record<Sector, SideChannel[]> = {
  core: [
    {
      id: 'core-peek',
      label: 'PEEK LOGS',
      blurb: 'skim recent connection log for resaleable IPs',
      reward: 220,
      traceCost: 4,
    },
  ],
  finance: [
    {
      id: 'fin-sweep',
      label: 'SWEEP DORMANT',
      blurb: 'drain an inactive savings account quietly',
      reward: 1800,
      traceCost: 10,
    },
    {
      id: 'fin-tip',
      label: 'SELL INSIDER TIP',
      blurb: 'sell an upcoming filing to a broker → stock dip',
      reward: 800,
      traceCost: 5,
      stockShockPercent: 6,
    },
  ],
  biotech: [
    {
      id: 'bio-patent',
      label: 'EXFIL PATENT DRAFT',
      blurb: 'leak unreleased patent to grey market',
      reward: 1500,
      traceCost: 8,
    },
    {
      id: 'bio-trial',
      label: 'FORGE TRIAL RESULTS',
      blurb: 'rewrite clinical outcomes — short the stock first',
      reward: 1100,
      traceCost: 7,
      stockShockPercent: 12,
    },
  ],
  insurance: [
    {
      id: 'ins-claim',
      label: 'FILE FAKE CLAIM',
      blurb: 'pose as policyholder, route payout to mule wallet',
      reward: 1200,
      traceCost: 8,
    },
    {
      id: 'ins-dox',
      label: 'PULL HEALTH DOSSIER',
      blurb: 'darknet broker buys high-net-worth medical history',
      reward: 700,
      traceCost: 5,
    },
  ],
  energy: [
    {
      id: 'eng-meter',
      label: 'SPOOF METER',
      blurb: 'zero-out a city block of meter readings',
      reward: 900,
      traceCost: 6,
    },
    {
      id: 'eng-brownout',
      label: 'INDUCE BROWNOUT',
      blurb: 'flicker an industrial district — cover for a heist',
      reward: 1600,
      traceCost: 12,
      heatBump: 4,
    },
  ],
  logistics: [
    {
      id: 'log-divert',
      label: 'DIVERT CONTAINER',
      blurb: 'reroute a single shipping container to a friendly port',
      reward: 1400,
      traceCost: 9,
    },
    {
      id: 'log-tracking',
      label: 'BLIND TRACKING',
      blurb: '24-hour blind window on customs telemetry',
      reward: 700,
      traceCost: 5,
    },
  ],
  media: [
    {
      id: 'med-leak',
      label: 'PLANT LEAK',
      blurb: 'publish a damaging draft headline — shorts pay',
      reward: 1100,
      traceCost: 7,
      stockShockPercent: 9,
    },
    {
      id: 'med-bury',
      label: 'BURY STORY',
      blurb: 'rewrite an exposé into the archive',
      reward: 800,
      traceCost: 5,
    },
  ],
  defense: [
    {
      id: 'def-catalog',
      label: 'SCRAPE MUNITIONS LEDGER',
      blurb: 'darknet buyers always pay for the catalog',
      reward: 2200,
      traceCost: 14,
      heatBump: 6,
    },
  ],
  crypto: [
    {
      id: 'crypto-skim',
      label: 'SKIM HOT WALLET',
      blurb: 'lift a slice of the exchange hot wallet — they will notice',
      reward: 2400,
      traceCost: 14,
      stockShockPercent: 11,
    },
    {
      id: 'crypto-book',
      label: 'PEEK ORDER BOOK',
      blurb: 'front-run for 60 in-game minutes',
      reward: 600,
      traceCost: 4,
    },
  ],
  research: [
    {
      id: 'rd-paper',
      label: 'EXFIL WHITEPAPER',
      blurb: 'pre-release academic prize-winner draft',
      reward: 900,
      traceCost: 6,
    },
  ],
  civic: [
    {
      id: 'civ-permit',
      label: 'FORGE PERMIT',
      blurb: 'a clean permit for a fixer who pays well',
      reward: 700,
      traceCost: 5,
    },
    {
      id: 'civ-record',
      label: 'WIPE CIVIC RECORD',
      blurb: 'one juvenile flag, gone',
      reward: 500,
      traceCost: 4,
    },
  ],
  underground: [
    {
      id: 'ugnd-trade',
      label: 'TRADE FAVOUR',
      blurb: 'broker buys your route data',
      reward: 600,
      traceCost: 3,
    },
  ],
  telecom: [
    {
      // The systemic payload (a `telecom` Intel record) is layered on in the
      // Telecom → Intel synergy slice; here it is a plain resale channel so the
      // sector pays on its own at the flavour tier.
      id: 'tel-location',
      label: 'PULL LOCATION',
      blurb: 'skim a subscriber location trail — a broker buys movement data',
      reward: 700,
      traceCost: 5,
    },
    {
      // The auth-bypass payload (maintainer blind-spot signal) is layered on in
      // the Telecom → auth-bypass synergy slice.
      id: 'tel-simswap',
      label: 'SIM-SWAP',
      blurb: 'hijack a line — resell the number, they notice fast',
      reward: 1100,
      traceCost: 8,
      heatBump: 4,
    },
  ],
  identity: [
    {
      id: 'idp-directory',
      label: 'SCRAPE DIRECTORY',
      blurb: 'lift the whole employee identity directory — brokers pay per seat',
      reward: 1500,
      traceCost: 9,
      heatBump: 3,
    },
    {
      // The systemic payload (a federation token pre-solving auth on every
      // federated tenant) is applied in AccessTerminal via
      // playerStore.forgeFederationToken; reward/trace here are the channel cost.
      id: 'idp-federate',
      label: 'FORGE FEDERATION TOKEN',
      blurb: 'mint an SSO token — pre-solves auth on every tenant this IdP trusts',
      reward: 400,
      traceCost: 10,
    },
  ],
  ics: [
    {
      // The systemic payload (darken a map region → cooler trace) is applied in
      // AccessTerminal via networkStore.induceBlackout; the reward/trace here
      // are the plain channel cost. Heat is charged by induceBlackout itself.
      id: 'ics-blackout',
      label: 'INDUCE BLACKOUT',
      blurb: 'trip the breakers — darken this region for a window of cover',
      reward: 500,
      traceCost: 6,
    },
  ],
  gambling: [
    {
      id: 'gam-skim',
      label: 'SKIM FLOOR',
      blurb: 'lift a slice of the cash floor — pit bosses count fast',
      reward: 1300,
      traceCost: 8,
      heatBump: 3,
    },
    // The LAUNDER heat-sink is not a fixed-reward channel (it spends credits to
    // buy down heat); it is a dedicated panel driven by the pure LaunderEngine,
    // gated per-visit by the same host cooldown machinery.
  ],
  aerospace: [
    {
      // The systemic payload (map-wide scanner boost) is applied in
      // AccessTerminal via networkStore.boostScanner; the reward/trace here are
      // the plain channel cost.
      id: 'aero-uplink',
      label: 'UPLINK PIGGYBACK',
      blurb: 'ride the bird’s downlink — widen your scanner reach for a window',
      reward: 600,
      traceCost: 7,
    },
  ],
};
