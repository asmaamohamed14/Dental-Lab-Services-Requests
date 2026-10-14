/**
 * Icons render as inline SVG instead of an icon-webfont. The webfont approach
 * (Font Awesome CSS + @font-face) rendered every icon as a tofu box inside the
 * Power Apps host no matter how the font was served (CDN, bundled, inlined as
 * a data: URI) — something in that host mishandles the private-use-area glyph
 * codepoints. SVG has no such dependency.
 *
 * `autoReplaceSvg: 'nest'` keeps the original <i> element in the DOM (the svg
 * is nested inside it) so every existing `<i className="fa-solid fa-x">` and
 * its CSS (color, font-size on the `i` selector, hover states, …) keeps
 * working unchanged.
 *
 * Config MUST be set before the FA bundle evaluates. A static
 * `import '@fortawesome/.../all.min.js'` is hoisted by the module system and
 * would run before any preceding same-file statement, so `window.FontAwesomeConfig`
 * has to be set here first and the FA bundle loaded via a dynamic `import()`,
 * which is a real async call (not hoisted) and is guaranteed to run after.
 */
declare global {
  interface Window {
    FontAwesomeConfig?: { autoReplaceSvg?: string | boolean; observeMutations?: boolean };
  }
}

window.FontAwesomeConfig = { autoReplaceSvg: 'nest', observeMutations: true };

// Reverted from solid.min.js back to all.min.js: switching to the solid-only
// bundle made every icon in the app disappear in the live environment (even
// though the app only uses fa-solid classes) — root cause not yet confirmed
// (possibly a caching/asset-serving quirk specific to the Power Apps host,
// not necessarily the bundle itself). Not worth the ~640 KB saving until
// that's understood; see docs/internal/dev-notes.md.
void import('@fortawesome/fontawesome-free/js/all.min.js');
