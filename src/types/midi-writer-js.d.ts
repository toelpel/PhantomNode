/**
 * Type shim for `midi-writer-js`.
 *
 * The package points `types` at `build/types/main.d.ts` but its `exports` map
 * does not expose that path, so TypeScript resolves the module to plain JS and
 * reports an implicit `any`. Rather than switch the whole project off
 * `exports`-aware resolution for one dependency, this declares the surface the
 * SoundFont renderer actually uses.
 *
 * Keep it narrow: anything not declared here is a compile error at the call
 * site, which is the point — a silent `any` in the MIDI serialiser would be a
 * bug we only heard about.
 */
declare module 'midi-writer-js' {
  export class Track {
    setTempo(bpm: number, tick?: number): void;
    setTimeSignature(
      numerator: number,
      denominator: number,
      midiclockspertick?: number,
      notespermidiclock?: number,
    ): void;
    addEvent(event: unknown): Track;
    addTrackName(name: string): void;
  }

  export interface NoteEventFields {
    pitch: Array<string | number>;
    duration: string;
    velocity?: number;
    channel?: number;
    startTick?: number;
    sequential?: boolean;
  }

  export class NoteEvent {
    constructor(fields: NoteEventFields);
  }

  export class ProgramChangeEvent {
    constructor(fields: { instrument: number; channel?: number; delta?: number });
  }

  export class ControllerChangeEvent {
    constructor(fields: {
      controllerNumber: number;
      controllerValue: number;
      channel?: number;
      delta?: number;
    });
  }

  export class Writer {
    constructor(
      tracks: Track | Track[],
      options?: { middleC?: string; ticksPerBeat?: number },
    );
    buildFile(): Uint8Array;
    base64(): string;
    dataUri(): string;
  }

  const _default: {
    Track: typeof Track;
    NoteEvent: typeof NoteEvent;
    ProgramChangeEvent: typeof ProgramChangeEvent;
    ControllerChangeEvent: typeof ControllerChangeEvent;
    Writer: typeof Writer;
  };
  export default _default;
}
