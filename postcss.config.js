// Tailwind v4 moved its PostCSS work into a separate package, and does its own
// vendor prefixing through Lightning CSS — so autoprefixer is not just
// unnecessary here, it would be a second pass over output that is already
// prefixed. It was dropped from this chain in the v4 migration and uninstalled
// afterwards; the built CSS still carries -webkit-backdrop-filter,
// -webkit-mask-image and the rest, emitted by Lightning CSS.
// See #299 for why this project stays on the `@config` compatibility path
// rather than porting the theme to `@theme`.
export default {
  plugins: {
    '@tailwindcss/postcss': {},
  },
}
