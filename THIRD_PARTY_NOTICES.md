# Third-party notices

Phantom Node's own code and assets are under the [GNU General Public License v3.0 or later](LICENSE). The following parts come from or were made with third parties and carry their own terms.

## GeneralUser GS SoundFont

`public/audio/soundfont.sf3` is [GeneralUser GS](https://www.schristiancollins.com/generaluser) 2.0.3 by S. Christian Collins (compressed to SF3). Its license allows free use, including in software projects, and allows modifying the bank or its packaging. The license text is reproduced in [`public/audio/SOUNDFONT-LICENSE.md`](public/audio/SOUNDFONT-LICENSE.md).

## SpessaSynth

`public/spessasynth_processor.min.js` is copied unmodified from the [`spessasynth_lib`](https://github.com/spessasus/spessasynth_lib) package (Apache License 2.0).

## Fonts

JetBrains Mono and Space Grotesk are bundled through [Fontsource](https://fontsource.org/) and licensed under the [SIL Open Font License 1.1](https://openfontlicense.org/).

## Generated file contents

The prose inside the files on hacked hosts (`src/data/fileContentPool.generated.ts`) was pre-generated offline with Claude (Anthropic). See [`docs/regenerating-file-contents.md`](docs/regenerating-file-contents.md).

## Libraries

All npm dependencies (React, Zustand, framer-motion, MidiWriterJS, Tauri and others) are listed in `package-lock.json`, and all Rust crates of the desktop shell in `src-tauri/Cargo.lock` once built. They remain under their respective licenses.

## Uplink

Phantom Node is an independent fan project inspired by *Uplink* (Introversion Software, 2001). It is not affiliated with or endorsed by Introversion and contains none of Uplink's code or assets.
