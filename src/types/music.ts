/**
 * The contract between authored tracks, the composer, and the two renderers.
 *
 * See ADR-0001 for why music renders through MIDI + SoundFont while SFX stay
 * on raw oscillators. The short version: everything musical is decided in
 * `MusicComposer` (pure, tested); the renderers consume its output and make no
 * musical decisions, so both paths sound like the same song.
 */

/** Ticks per beat. 128 divides cleanly by 2/4/8/16/32 — no triplet rounding. */
export const TPB = 128;

/**
 * Fixed channel layout, shared by every track.
 *
 * A cheap sound card can only drive so many voices at once, and `channelCap`
 * decides how many survive. That only works if channel 3 means the same thing
 * in every track — otherwise a tier-1 card would silence the lead in one song
 * and the hi-hats in the next. Channel 9 is drums by MIDI convention and is
 * not negotiable.
 */
export const CH = {
  BASS: 0,
  LEAD: 1,
  PAD: 2,
  KEYS: 3,
  ARP: 4,
  STRINGS: 5,
  BELL: 6,
  EXTRA: 7,
  DRUMS: 9,
  EXTRA2: 10,
} as const;

export type ChannelId = (typeof CH)[keyof typeof CH];

/**
 * Which channels a card protects when it runs out of voices, most-protected
 * first. Bass and drums are the spine of every track here — a thinned
 * arrangement should sound sparse, never headless.
 */
export const CHANNEL_PRIORITY: readonly number[] = [
  CH.BASS,
  CH.DRUMS,
  CH.LEAD,
  CH.PAD,
  CH.KEYS,
  CH.ARP,
  CH.STRINGS,
  CH.BELL,
  CH.EXTRA,
  CH.EXTRA2,
];

/** One scheduled note on the absolute-tick timeline. */
export interface ScheduledNote {
  channel: number;
  /** MIDI note number, 0..127. On channel 9 this selects a drum, not a pitch. */
  midi: number;
  /** Absolute position from the start of the track, in ticks. */
  tick: number;
  durTicks: number;
  /** 1..127. */
  velocity: number;
}

/** Per-channel instrument + mix, applied once at the top of the track. */
export interface ChannelConfig {
  /** General MIDI program number. Ignored on the drum channel. */
  program: number;
  /** 0..127. */
  volume: number;
  /** 0..127, 64 = centre. Collapsed to centre by a mono card. */
  pan: number;
  /** 0..127. Scaled by the card's reverb factor. */
  reverb: number;
  /** 0..127. Scaled by the card's chorus factor. */
  chorus: number;
}

/** A section marker — where a named part of the arrangement begins. */
export interface SectionMark {
  name: string;
  startTick: number;
  endTick: number;
}

/** Everything the renderers need, and everything the tests assert on. */
export interface ComposedTrack {
  bpm: number;
  notes: ScheduledNote[];
  channels: Map<number, ChannelConfig>;
  sections: SectionMark[];
  durationTicks: number;
  durationSec: number;
}

/**
 * Scale shapes, as semitone offsets from the root. Deliberately a small set —
 * these are the modes that carry the genre, and a closed list is what lets the
 * test suite assert that a track never wanders out of its own key.
 */
export const SCALES = {
  natural_minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  minor_pentatonic: [0, 3, 5, 7, 10],
} as const;

export type ScaleName = keyof typeof SCALES;

/** How a track is meant to sit under the game — drives nothing yet, reads well. */
export type TrackMood =
  | 'ambient'
  | 'drift'
  | 'menace'
  | 'drive'
  | 'breakbeat'
  | 'melancholy'
  | 'triumph';

/**
 * An authored piece.
 *
 * `build` is a function rather than a data structure on purpose. A declarative
 * pattern table is easier to validate but caps what a track can do at whatever
 * the schema anticipated, and the whole premise of this feature is music you
 * would voluntarily leave running. The structural guarantees come back via
 * `Composer.section()` markers, which the test suite asserts on — so tracks
 * stay expressive AND provably well-formed.
 */
export interface TrackDef {
  id: string;
  title: string;
  /** Scene handle of the "author". Fiction. */
  artist: string;
  /** Scene group. Fiction. */
  group: string;
  year: number;
  bpm: number;
  mood: TrackMood;
  /** Root pitch class, 0 = C. */
  root: number;
  scale: ScaleName;
  /**
   * Pitch classes (absolute, 0 = C) this track is allowed to use beyond its
   * scale. Every entry is a deliberate borrowed tone — a documented exception,
   * not a licence to wander. Keep these short or the key stops meaning anything.
   */
  extraPitchClasses?: number[];
  /** NFO body shown in the player and used as the file body when found. */
  nfo: string;
  build: (c: import('../engine/MusicComposer').Composer) => void;
}

/**
 * Where a track comes from.
 *
 *  - `factory` ships with a sound card tier
 *  - `drop` is found as a rare `.mod` on a breached host
 *  - `mail` arrives unprompted in the early game, from someone who was here
 *    first — so a new agent has something in the collection before they own
 *    anything to play it on
 */
export type TrackOrigin = 'factory' | 'drop' | 'mail';

/**
 * A track as it appears in the catalogue: the piece itself plus where the
 * player gets it. `tier` is the sound card that ships it and is only set on
 * factory tracks — a drop is found in the world at any tier.
 */
export type CatalogTrack = TrackDef & {
  origin: TrackOrigin;
  tier?: number;
};

/** Which renderer a sound card tier drives. */
export type RendererKind = 'fm' | 'soundfont';

/** What a sound card tier does to the render. */
export interface FidelityProfile {
  tier: number;
  /** In-fiction card name, shown in the HardwareManager and the player. */
  name: string;
  renderer: RendererKind;
  /** How many channels the card can drive at once. */
  channelCap: number;
  stereo: boolean;
  /**
   * How far the authored pan is spread around centre. 1 = as authored, >1
   * pushes the field wider. With only 10 channels to give, a top card cannot
   * out-voice the one below it — so "wider stereo" is the lever that makes the
   * highest tier a step you actually hear, not more polyphony that no track
   * uses. Ignored on a mono card (pan is collapsed to centre first).
   */
  stereoWidth: number;
  /** 0..1 multiplier applied to each channel's authored reverb. */
  reverb: number;
  /** 0..1 multiplier applied to each channel's authored chorus. */
  chorus: number;
  /**
   * Final output trim, applied as one gain node between this card's renderer
   * and the shared music bus. This is loudness calibration, not a feature: the
   * FM path (hand-tuned oscillator gains) and the wavetable path (full-scale
   * samples through a synth) reach the bus at very different levels on their
   * own, so the step from tier 1 to tier 2 used to be a volume jump. These
   * numbers pull both generations to one reference loudness — an upgrade should
   * sound *better*, never merely louder — and are tuned by ear, so nothing
   * musical depends on them.
   */
  outputTrim: number;
  /** One line the player reads in the hardware list. */
  blurb: string;
}
