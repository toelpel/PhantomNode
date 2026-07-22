# soundfont.sf3 — GeneralUser GS 2.0.3

`soundfont.sf3` is **GeneralUser GS 2.0.3**, a General MIDI SoundFont bank by
**S. Christian Collins** (© 1997–2025). It is the wavetable the Gateway's
tier-2+ sound cards render music through — see ADR-0001 for why the game ships
one asset file at all, and note that it is fetched **only when the player buys a
wavetable card**, never at boot.

- Author: S. Christian Collins
- Home: <https://www.schristiancollins.com>
- Version: 2.0.3 (2024-10-15), compressed to `.sf3` (Ogg Vorbis samples)

## Licence (GeneralUser GS License v2.0, verbatim from the bank's `ICMT` chunk)

> **License of the complete work**
>
> You may use GeneralUser GS without restriction for your own music creation,
> private or commercial. This SoundFont bank is provided to the community free
> of charge. Please feel free to use it in your software projects, and to modify
> the SoundFont bank or its packaging to suit your needs.
>
> **License of contained samples**
>
> GeneralUser GS inherits the usage rights of the samples contained within, all
> of which allow full use in music production, including the ability to make
> profit from musical recordings created with GeneralUser GS.
>
> Many of the samples are original, but some were taken from other banks freely
> (and legally) available on the Internet from various SoundFont websites.
> Because GeneralUser GS originated as a personal project with no intention for
> publication, I cannot be 100% sure where all of the samples originated,
> although I do know that none of them came from commercially published
> SoundFont packages or sample CDs. […] If you become aware of any restricted
> samples being used in GeneralUser GS, please let me know so I can replace them.
>
> **More info**
>
> If you plan to feature GeneralUser GS on your own website, please do not link
> directly to my download files. Either link to my website, or provide your own
> local copy instead.

The last point is why the bank is vendored into `public/audio/` rather than
hot-linked.

## Attribution in-game

The credit is shown to the player in `tracker.exe` (the CREDITS line under the
NFO panel), not buried here.

## `spessasynth_processor.min.js`

The SoundFont synthesis worklet is **SpessaSynth** (`spessasynth_lib`), Apache
License 2.0 — see `node_modules/spessasynth_lib/LICENSE`. The file in `public/`
is copied verbatim from the installed package because an `AudioWorklet` module
must be served as a static URL; keep it in step with the dependency version when
that is upgraded.
