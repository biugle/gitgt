# GitGT mark

The GitGT mark is a compact geometric tree. Its subtly rounded base represents a project group;
a central trunk with two parallel lower lines represents worktrees. Five equal circular endpoints
represent Git flow and the project canopy. A single short horizontal crossbar bisects the visible
opening between the lower lines, providing the requested abstract B reading without changing the
silhouette. The mark remains recognizable in one color.

- [Application icon](../assets/icon.svg): 512 × 512 SVG, charcoal rounded square `#292832` and off-white
  geometry `#f1f0f4`. These are its only two solid colors.
- [macOS icon](../assets/icon-macos.svg): the complete application icon scaled to 90% around the
  canvas center for Dock optical alignment. The dark frame occupies 81.5625% of the canvas width;
  the tree/background proportions are unchanged. Other platforms retain the standard export.
- [Transparent mark](../assets/logo.svg): identical off-white geometry without the square.
- [Monochrome mark](../assets/logo-monochrome.svg): identical black geometry on transparency.
- The shell and website render the same `assets/icon.svg` in both themes. Generic Git and group icons remain separate.

## Circular construction

[scripts/logo.mjs](../scripts/logo.mjs) is the geometry source. Node radius is one unit and
φ = (1 + √5) / 2. Upper and lower node centers lie on two concentric construction circles with
radii φ² and φ³. Both branch pairs are exact arcs on their respective circle, ending where that
circle intersects its endpoint node. The upper three node centers share the horizontal axis: the
center node is the origin and the two side nodes are the inner circle’s horizontal-diameter endpoints.
Lower nodes sit at the intersection of the outer circle and the horizontal line at half its radius. The canopy remains symmetric, with five equal nodes and no
extra trunk dots. Double-stem centerlines meet the outer circle and terminate at the base centerline.

Stroke width is 2 / φ². The stem opening is 1 / φ³. Base width is 2φ², height equals stroke width,
and its small corner radius is height / φ³. The crossbar has the same stroke width and joins the
stem centerlines at the midpoint between the outer branch’s lower edge and the base’s upper edge.
This midpoint is an alignment rule; it is not described as a golden ratio.

A uniform transform places the artwork on the 24-unit icon grid. The dark rounded square has side
21.75; the artwork bounding square has side 21.75 / √φ, slightly smaller than the prior mark.
All four side gaps are 2.325604 grid units. The ratio of the two bounding-square areas is φ;
this does not describe the filled area of the rounded background or tree.

[Geometry data](../design/logo/geometry.json) records exact parameters and the
[construction drawing](../design/logo/construction.svg) shows circle guides and equal-padding bounds.
The [design archive](../design/logo/README.md) retains prior original sketches and the current [wireframe](../design/logo/wireframe.svg) with center crosses and intersection lines.
The drawing and generator are development assets outside the desktop bundle. Production SVGs contain
only local geometry: no fonts, gradients, filters, raster images or animation. The original geometry
contains no third-party artwork.

## Regeneration

Run `rtk proxy node scripts/logo.mjs`, then format the generated JSON. The generator writes artwork
and geometry only. Run `rtk proxy node --test scripts/logo.test.mjs` to compare the generated SVGs with the checked-in versions.
Run `rtk pnpm exec tauri icon assets/icon.svg --output src-tauri/icons`. Keep only the five files
referenced by `src-tauri/tauri.conf.json`: `32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.icns`
and `icon.ico`. Generate the macOS-specific source into a temporary directory with
`rtk pnpm exec tauri icon assets/icon-macos.svg --output /tmp/gitgt-macos-icons`, then replace only
`src-tauri/icons/icon.icns` with that directory’s `icon.icns` and remove the temporary exports.
ICO/PNG retain the standard source; ICNS uses the centered smaller macOS source. Both retain their
platform size variants.

Geometry checks cover equal padding, circle intersections, ratios and the centered crossbar.
Visually inspect exports at 16, 32 and 128 pixels. Export checks validate icon assets, not a signed
installer or platform GUI acceptance.

After standard Tauri icon generation, run `pnpm icons:windows` with Python 3 and Pillow available as development tools. It preserves existing ICO frames and adds 20, 40, 56, 72, 80, 88, 96, 104, 112, 120, 128 and 192 pixel frames from the canonical 256-pixel PNG, covering common taskbar DPI scales. Source checks require these sizes. Pillow is not a desktop or website dependency.
