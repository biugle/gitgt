---
name: GitGT Website
description: Quiet product presentation with real screenshot surfaces and local system typography.
colors:
  accent: '#76529e'
  accent-fg: '#fff'
  accent-strong: '#624187'
  active: '#e7e0f3'
  selection: '#dcd0ee'
  accent-line: '#d7cde3'
  support: '#f1edf7'
  code-accent: '#bc9be6'
  bg: '#fafafa'
  surface: '#fff'
  fg: '#292832'
  muted: '#6b6875'
  line: '#e5e3e9'
  hover: '#e9e7ed'
  download-muted: '#6b577e'
  scrollbar: '#c7bed4'
  code-bg: '#222129'
  code-fg: '#eeedf2'
  code-scrollbar: '#514b5e'
  overlay: '#17131bcc'
typography:
  display:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', sans-serif"
    fontSize: 'clamp(42px, 6.2vw, 88px)'
    fontWeight: 600
    lineHeight: 1.13
    letterSpacing: '-0.035em'
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', sans-serif"
    fontSize: 'clamp(28px, 3.4vw, 48px)'
    fontWeight: 600
    lineHeight: 1.13
    letterSpacing: '-0.035em'
  gallery-tab:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', sans-serif"
    fontSize: 'clamp(16px, 2vw, 22px)'
    fontWeight: 600
    lineHeight: 1.65
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', sans-serif"
    fontSize: '22px'
    fontWeight: 550
    lineHeight: 1.4
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', sans-serif"
    fontSize: '16px'
    fontWeight: 400
    lineHeight: 1.65
  body-small:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', sans-serif"
    fontSize: '14px'
    fontWeight: 400
    lineHeight: 1.65
  control:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', sans-serif"
    fontSize: '14px'
    fontWeight: 500
    lineHeight: 1.65
  select:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', sans-serif"
    fontSize: '13px'
    fontWeight: 400
    lineHeight: 1.65
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', sans-serif"
    fontSize: '12px'
    fontWeight: 400
    lineHeight: 1.65
  metadata:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', sans-serif"
    fontSize: '10px'
    fontWeight: 400
    lineHeight: 1.65
rounded:
  tight: '5px'
  control: '6px'
  action: '8px'
  surface: '9px'
  media: '10px'
  container: '12px'
  stage: '16px'
spacing:
  tight: '4px'
  small: '8px'
  compact: '12px'
  standard: '16px'
  group: '20px'
  inset: '24px'
  section: '28px'
  wide: '32px'
  page: '48px'
  section-large: '56px'
  section-wide: '64px'
  page-large: '80px'
components:
  button-primary:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.accent-fg}'
    typography: '{typography.control}'
    rounded: '{rounded.action}'
    padding: '11px 18px'
    height: '46px'
  button-primary-hover:
    backgroundColor: '{colors.accent-strong}'
  button-secondary:
    backgroundColor: 'transparent'
    textColor: '{colors.accent}'
    typography: '{typography.control}'
    rounded: '{rounded.action}'
    padding: '11px 18px'
    height: '46px'
  button-secondary-hover:
    backgroundColor: '{colors.active}'
  native-select:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.fg}'
    typography: '{typography.select}'
    rounded: '{rounded.control}'
    padding: '5px 11px'
    height: '34px'
  text-link:
    textColor: '{colors.accent}'
    typography: '{typography.label}'
    padding: '6px 8px'
  navigation:
    textColor: '{colors.fg}'
    typography: '{typography.body-small}'
  download-tile:
    backgroundColor: '{colors.support}'
    textColor: '{colors.accent-strong}'
    rounded: '{rounded.action}'
    padding: '16px'
    height: '78px'
  screenshot-wall-card:
    rounded: '{rounded.container}'
    width: 'clamp(340px, 42vw, 560px)'
    perspective: '1600px'
    transition: 'transform 320ms cubic-bezier(.16, 1, .3, 1)'
  screenshot-frame:
    rounded: '{rounded.surface}'
    width: '100%'
  lightbox:
    backgroundColor: '{colors.bg}'
    textColor: '{colors.fg}'
    rounded: '{rounded.container}'
    padding: '16px'
    width: 'min(1200px, calc(100vw - 32px))'
---

# Design System: GitGT Website

## Identity and scope

Keep the cool neutral ground, lavender actions and local system typography. Real GitGT
interface captures carry the visual character. The desktop system remains in [DESIGN.md](../DESIGN.md).
Keep the architecture diagram and launch poster in their own section after the FAQ.
Use the existing palette and local fonts. Avoid extra frameworks or decorative animation.

The page has one offer, one tabbed showcase, eleven compact capability descriptions, downloads,
release notes, FAQ and a closing section on memory use. Its two static images retain their 2:1
proportions, stack on narrow screens and link to full-size originals. Development and deployment
instructions live in the source documentation.

## Tokens and ownership

[styles.css](src/styles.css) owns the semantic light/dark colors, spacing, typography, corners and focus
rings. The frontmatter records their baseline roles; the stylesheet is authoritative for variants.
Theme defaults to the system and explicit preferences override it. Keep ordinary sections flat: depth
belongs only to real screenshots. Local monospace is reserved for checksums and developer commands.
[site.config.json](site.config.json) owns images, loop speed, row count, detail width and GitHub cache lifetime.
[shared.ts](src/shared.ts) owns navigation and shared locale/theme behavior.

Use ink/muted/accent roles consistently. Hover links use accent; selection uses lavender with ink.
Scrollbar and keyboard focus use the same palette. Preserve readable contrast and disabled recovery.
Website assets and presentation code never enter the native application bundle.

## Composition and responsive layout

The sticky header aligns the wordmark, home/download/changelog/FAQ links, GitHub icon/name/Star count before the theme button
and shared language selector. At 900px and below, navigation occupies a second row and may wrap without hiding
controls. The GitHub link contains authored SVG geometry, its name and a compact Star count;
its full count is in the tooltip. Unconfigured repositories omit that link. An unavailable count
shows a dash without disabling navigation; only a verified zero displays 0. The public repository
and requests come from product configuration.

Main content retains the centered 1296px outer measure and 1232px inner alignment. The offer pairs text
with the platform/download action, then stacks on phones. Screenshots and Video demo share
an underlined tab row with a pause button for the wall or a Bilibili link for the video.
Switch tabs with a click or move focus with arrows, Home or End and activate with Enter or Space.
The embedded player stays at 16:9, with no autoplay. Keep the external link visible on narrow
screens. There are no subtitles or captions beneath individual screenshots.
Platform downloads use divided columns and stack on small screens. Show all available installer formats within each column; Linux AppImage and DEB each have an adjacent use-case hint, size and checksum. The hero retains one recommended format. Allow long translated hints to wrap without shrinking the download or checksum targets. Footer content stays quiet.

Screenshot cards use `clamp(340px, 42vw, 560px)` width and a 28px gap. At 640px and below they use
`clamp(280px, 82vw, 480px)` and a 20px gap. Each image preserves its configured capture aspect ratio.
The rows provide 24px top / 32px bottom clearance so perspective and soft offset shadows do not clip.
The initial lower row is offset by half a card plus half a gap; its centers align with upper gaps.
Opposite movement naturally changes relative alignment after startup.

## Depth, motion and interaction

The fixed button geometry contains a separate image child, with 1600px perspective and one of four
small repeatable X/Y/Z angle variants. Copies retain the same variant as their originals. Their soft
offset shadow is `0 20px 36px -16px var(--stage-shadow)`. Hover and visible keyboard focus flatten only
the image child through a 320ms ease-out transition. The button never moves or steals its pointer.
No per-image looping tilt, frame callback, interval or animation dependency is added.

The upper row loops left and lower right using CSS linear transforms at
`presentation.wallSpeedPxPerSecond`. Equal-width groups include the trailing gap and enough minimal
repeats to cover both endpoints. `marquee.ts` measures stable button widths rather than tilted imagery.
Hover pauses both tracks, while offscreen, hidden, explicit pause and detail viewing stop animation.
Only running tracks receive `will-change`. Resize notifications share one cancellable layout frame
outside observer delivery. Observers/listeners and pending layout work are disposed on render/HMR.

Keyboard and reduced motion show one flat original set with independent native horizontal scrolling.
Copies stay aria-hidden and outside tab order. Reduced motion removes the spatial transition as well
as auto-scroll; explicit pause remains available for other users. Native scrollbars and visible row/button
focus preserve inspection and control.

Every visible original or copy opens the same flat detail dialog. Mobile starts in a bounded
intrinsic-width scroller; fit/original toggles preserve access to readable detail. Escape and close
release the image and return focus to the visible row for pointer inspection or the original button
for keyboard inspection. The detail toolbar provides previous/next buttons and a compact position
counter, cycling through distinct light/dark captures without closing the dialog. Navigation preserves
zoom mode and resets image scrolling; one capture hides navigation. Controls have shared hover/focus
tooltips, and narrow screens put the title above the aligned action row. Actual light and dark captures
are both present in the wall; there is no automatic slideshow.

## Content, states and evidence

Use Chinese semantic translation keys with matching placeholders in all registered languages. Images keep their
provenance and accessible names even though visible captions are removed. Controls retain action names,
permission/disabled states, download availability, recovery, checksum feedback and release notes.
GitHub statistics update their small count node without replacing the page or disturbing focus.

Current validation is recorded in `docs/verification.md`; temporary review captures are removed at
delivery. The verification record states actual checks and unmeasured
platform, signed-upgrade and motion boundaries. Never infer FPS, GPU memory or a full loop from a short
JPEG sample; preserve the measured source/bundle boundary.

## Extension rules

- Keep product/download/repository facts configuration-driven and actual; do not invent releases or Stars.
- Keep screenshot depth on image children, with stable buttons and shared enlargement.
- Maintain one screenshot section; do not restore duplicate stages or decorative captions.
- Use shared selects and system-first language/theme/platform behavior.
- Keep all presentation resources out of the desktop bundle, and dispose observers and requests.
- Check phone, intermediate, wide, dark, translated, keyboard and reduced-motion states after UI changes.
