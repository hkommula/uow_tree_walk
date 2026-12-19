# AGENTS.MD

Guidance for coding agents working on the UOW Tree Walk static web app.

## UI/UX Design Rules

Apply these rules to every existing and future interface component.

- Keep the Tree Walk Midnight Explorer colours, familiar red accents and protected map styling. Use compact type, generous whitespace and subtle contrast to make the next action easy to find outdoors.
- Use the fluid type, spacing, corner radius and motion tokens in src/design-tokens.css. Size icons to their labels. Keep controls light, with at least 44px touch targets, visible keyboard focus and clear selection states.
- Use high-quality responsive tree imagery, crisp vector icons and smooth progress arcs. Reuse the shared curved tabs for peer views and mutually exclusive filters. Keep short labels readable and avoid redundant text, nested cards, decorative borders, heavy shadows and unnecessary button backgrounds.
- Keep interface transitions between 180 and 280ms and honour reduced motion. Keep map rendering and GPS updates independent of decorative motion.
- Adapt layout and density to phones, tablets and desktops. Allow long text to wrap, keep controls reachable and prevent clipping, overlap and horizontal page scrolling.
- Verify at 360, 390, 430, 768, 1024 and 1440px widths, plus enlarged text and reduced motion.

## Protected UI Design Rules

### Tree Map Markers and Labels — Locked Design

- Tree markers and name labels must remain separate, never integrated into a single pill.
- Preserve the existing red circular marker with its white outline.
- Label background: `#142638` at 85% opacity.
- Label border: 1px solid `#A04E50`.
- Corner radius: 8px.
- Font size: 11px.
- Font weight: 500.
- Text colour: soft white.
- Padding: 3px vertical, 6px horizontal.
- Marker-to-label gap: 5px.
- Labels must fit their content and remain vertically centred relative to the marker.
- No heavy shadows, oversized backgrounds or excessive padding.

**Protection rule:** Do not modify, override or redesign these properties during future UI improvements, refactoring, theme changes or feature implementations unless explicitly requested by the project owner.

The focused tree name pill uses the shared `--tree-label-*` tokens in
`src/design-tokens.css`. Keep its 5px clearance measured from the edge of the
native marker outline. The interactive area can extend beyond the visible pill
to preserve a 44px touch target.

### Tree gallery - permanent design rule

Show one active image at a time in the tree preview at every width.
Never show a second preview, adjacent slide, or peeking image. Keep the full
gallery, swipe and keyboard navigation, pagination and full-image viewer.

## Architecture

This is a buildless single-page campus tour for a local HTTP server or GitHub Pages.
MapLibre GL JS 5.24.0 is the sole renderer. Do not reintroduce Leaflet or a second GPS
watch. The MapLibre migration was explicitly requested by the user; the earlier
Leaflet baseline is preserved on backup/leaflet-walking-20261111.

GitHub Pages uses the Actions deployment and `tools/build-pages.mjs` to package
the source with content-addressed local resources and a commit-based release ID.
Edit `app-release.json` for version and update-policy changes. Local HTTP previews
still run directly from the source tree. See `PAGES-DEPLOYMENT.md`.
Use `appAsset('relative/path')` for local URLs read by browser scripts so the
Pages package can bind those requests to the corresponding content hash.

- index.html: app shell, draggable sheet, panel-aware camera helpers, GIS loading,
  canonical tree data, walking graph and shortest-path utilities, original detail card.
- src/map-view.js: CampusMap owns the native MapLibre map, cached GeoJSON sources,
  clustering, feature state, basemap/style restoration, GPS layers, buildings and 3D.
- src/map-label-layout.js: pure screen-space marker spacing, route/rectangle
  intersections, label placement and optional connectors. No routing calculations.
- src/map-theme.js: pure Midnight/Daylight style builders and global vector building layers.
- src/location-tracker.js: renderer-independent LocationTracker, one geolocation
  watch, one compass listener, permission handling and the existing GPS button.
- src/walk-experience.js: walking sessions, budgets, arrival, follow, rerouting,
  persistence, browsing and summary views.
- src/walk-core.js: pure route planning, stable IDs and saved-state validation.
- src/walk.css: adaptive app layout; src/tree-card.css: original UOW detail layout;
  src/midnight.css: Midnight component baseline and self-hosted Montserrat.
- src/editorial.css: editorial layout, live walk summary, unified inspector and
  content-driven responsive overrides. src/glass.css is the final presentation
  layer: translucent white fills over Midnight navy, restrained outer backdrop
  filters and light rows without nested blur. Bright basemaps optically dim only
  behind floating surfaces for legibility. Reduced transparency/unsupported filters
  have a readable solid fallback. Map themes stay independent of UI surfaces.
  Home and tree reading use the shared Midnight navy surface and action tokens.
  Keep the reader introduction and links flat with subtle row dividers.
  The Trees browser uses a restrained translucent navy surface, red selection
  borders and one shared Walk/Trees navigation node with the planning view.
- src/campus-scene.js and campus-scene-worker.js: clip loaded global building
  polygons against UOW_boundary.geojson; retain provider names and height fields.
  Polygon intersection uses the small pinned MIT helper in src/vendor.
- src/trees.csv, src/trees_links.json: tree content and extra links.
- campus_paths.geojson: OSM walking network. Local buildings.geojson is a historical
  asset only; never fetch it for the current map or duplicate global building geometry.
  The export-only passport-campus.svg is derived offline by tools/passport-campus.mjs.
  The native campus path stroke and soft halo share visibility/restoration. Tagged
  sidewalks/crossings are quieter than ordinary footways; all remain below the
  red tour route and 3D buildings. Do not change network geometry for styling.
- photos/optimized/manifest.json: responsive WebP variants; originals load only on
  explicit poster enlargement. Photo-only 160/320 crops serve list cards, with a
  640px photo for the detail gallery; poster
  variants stay complete. Regenerate with py tools/optimize-images.py (Pillow).
- src/fonts: licensed Montserrat WOFF fonts, native MapLibre SDF glyph ranges and OFL.
  Font generation tools are development-only; see MIDNIGHT-EXPLORER.md.

## Map and coordinates

The global map is the native MapLibre instance or null when WebGL is unavailable.
The global mapView is always a CampusMap instance and retains application geometry
in either case. Check map availability, or use mapView camera/data methods.

GeoJSON and MapLibre use [longitude, latitude]. Existing graph node coordinates and
flyToVisible inputs use [latitude, longitude]. Convert at the renderer boundary;
never change routing coordinate order to match the renderer.

Use flyToVisible, fitHomeView and getMapPadding for camera changes. Padding responds
to the sidebar, sheet, safe areas and visual viewport. Keep maxZoom at 19.
Camera padding is persistent in MapLibre. The mobile sheet and map share a height
so the native canvas ends at the sheet edge. Account for floating inspectors,
safe areas, controls and the walk menu when computing padding. Layout changes
preserve the geographic view and any camera animation.
Fit Walk must not pass the same padding twice: native transform padding already
reduces cameraForBounds' usable area. Do not add Mapbox-only retainPadding flags.
Navigation limits use CampusScene.expandedBounds on the loaded campus boundary:
twice its longitude and latitude spans, centred on the boundary's bounding box.
These geographic limits remain the same on every viewport; calcBounds is only a
fallback while the boundary is unavailable. Do not reapply limits on every resize.

Native GeoJSON sources use the uow- prefix. Numbered route stops use uow-trees
without clustering. Off-route exploration uses uow-explore, clustered through zoom
17 with +count labels, visible in Browse only. Selected trees remain visible on their
own. Active/current/visited/skipped appearance uses native feature state. Data must survive
style switches and context restoration. Wait for style.load before adding overlays.
The focused tree uses one clickable, text-only DOM name beside its native marker.
Tree images belong to the browser rows and detail cards. Map name labels retain
their zoom and collision rules. Full accessible descriptions distinguish
walking-path and direct distances and identify the origin/GPS state. The renderer's
getTreeStats callback uses the walking module's cached leg, never recalculating a
route just for camera/layout changes. Live location and visit/skip changes refresh it.
CampusMap updates placement only after camera/layout/selection changes. The
focused pill can flip sides to avoid obstructions while remaining vertically
aligned. Hide it when no clear placement remains; do not add another map or GPS
watch, duplicate the native priority name, or recenter merely to place the label.
Numbered stops and unclustered exploration dots use view-dependent display filters
to avoid crowded circles, prioritising selection/current and unvisited stops.
Keep all canonical coordinates and source IDs intact. Label-only GeoJSON may move
to clear screen positions; labels avoid markers, other labels, visible UI and path
strokes, adding short connectors only when displaced. Annotation layout is capped
at 10Hz during camera changes and stays idle otherwise; style changes restore it.
The focused red marker uses a white outline. Other tree marker states retain their
existing colours, cyan outlines and restrained glow.
Close route stops which cannot fit as circles receive bounded numbered callouts
from the label-only uow-stop-labels source. Connector lines lead to the unchanged
uow-trees coordinate; keep the connector without an extra dot at its origin. Never move canonical trees or reroute paths for display spacing. Callouts
reuse marker paint/feature state and stable tree IDs, stay above buildings, and use
the existing native click handler. Preserve them through style/context restoration.
Annotation filter/data mutations wait for map.loaded() and drain once on idle.
Do not reparse annotation layers while initial GeoJSON/glyph tiles are loading:
the pinned renderer can otherwise draw geometry with stale feature-query indexes.
Native query tests must cover expected display IDs, not merely returned subsets.
Our display filter owns circle/number collision priority. Keep native stop numbers
centred with overlap enabled so its second collision pass cannot leave blank circles;
tree-name layers retain native collision handling in addition to screen-space layout.

Basemaps: UOW Midnight Explorer, Daylight Explorer (Outdoor), and NSW Spatial
Services public imagery (Aerial, the default). The vector themes restyle OpenFreeMap Dark/Positron using
src/map-theme.js. No CARTO or paid API dependency. Preserve camera, selection,
progress and the single GPS watch when switching. Attribution is a default-collapsed
disclosure in Map Layers. The native control still updates its live
provider content, but its disclosure wrapper is detached and its inner content is
hosted in map-attribution-content. Retain all provider links, including imagery.
Keep the static path credit as a no-WebGL fallback. Keep the disclosure accessible within the sheet.

2D is north-up and overhead. 3D enables pitch/rotation and native fill extrusions.
Buildings use the global OpenMapTiles building vector layer already in OpenFreeMap.
Strip provider building layers before installing our single 3D extrusion overlay. Read
render_height/render_min_height; omit hide_3d features in 3D. Heights are approximate,
with a 6 m display fallback and 100 m cap. Aerial adds this vector source only while
3D is enabled and removes it on return to 2D. Do not add a second scene engine.
Keep 3D buildings at 95% opacity and above all ground route/highlight geometry, below
stop/GPS overlays. CampusMap.orderBuildings restores that ordering on 3D toggles,
style changes and graphics recovery. Do not reintroduce routes through building faces.
Terrain is off: no DEM has been supplied. Any future terrain source must be a real,
licensed raster DEM. Do not create artificial elevation.
The supplied campus outline is indicative, not surveyed. Preserve its provenance.
Render clipped GeoJSON buildings, not the unfiltered global layer. Reclip when
loaded vector tiles change; retain the result through basemap/style restoration.
Do not render campus masks, stepped tint/feather bands, perimeter lines or a boundary
legend item. The mask computation was removed. Use the outline for building clipping, navigation limits,
Walk to tree availability and the passport illustration; no full-canvas blur/postprocessing.
Building labels at zoom 18+ use genuine provider names/education POIs only.

## State and interactions

- treeData/treeById are canonical; currentRoute is the selected tour order.
- Display stop numbers from currentRoute, never from transient CSV row IDs.
- Save progress with stable keys. Preserve uowTreeWalkSessionV1,
  uowTreeWalkCustomSettings and uowTreeWalkWalkingPreferences compatibility.
- Basemap, 3D and Walk route visibility use uowTreeWalkMapSettingsV1.
  Ignore legacy Buildings preferences. The 2D/3D radio group controls building
  visibility and extrusion. In 2D remove the building overlay and labels.
  Auto-centre defaults to true. Explicit Find on map/Fit walk bypass that preference.
- Walk views are home, walking, browse, detail and summary. Native GPU failure must
  leave tree browsing, walking state and persistence working.
- The reader toolbar groups Previous, Next, Share, Favourite and Close.
  Close retains contextual return or exit. Peek shows the tree name, expand,
  close and primary action. Retain common and scientific names, family and stop.
  The gallery offers the supplied photograph
  and complete uncropped poster with enlargement; never invent extra image counts.
  Keep the small image counter; no white gallery arrow controls. Horizontal
  pagination dots accompany it when multiple images exist: 5px circles, 6px gaps,
  14px active pill and 225ms width/opacity transitions. One transparent 44px
  touch/keyboard slider hosts the tiny indicators, avoiding overlapping small
  button targets. Keep its node/focus when swapping images and synchronise it
  after swipe/keyboard/direct selection. Keep pagination on the image and
  hide it entirely for a single image.
  Horizontal touch swipe, mouse drag and Left/Right/Home/End browse images. Enter/Space still
  enlarge. Vertical scrolling and pinch zoom must remain native; never turn a drag
  into an enlargement click, and retain keyboard focus after swapping an image.
  Show features directly below the details and resources as compact links.
  Walk to tree and detours require fresh reliable GPS within the loaded campus
  polygon, except for explicit localhost testVisits=1. Preserve the 30 m visit rule.
  Keep the Footprints icon for Walk to tree.
  The browser Locate action is available for
  explicit map positioning.
  Reading omits the repeated UOW title, walk-mode badge and header statistics.
  Keep the active walk menu in detail-nav, restoring it to guidance on return.
  View tree, Pause, Trees and Finish are directly available in the compact
  guidance card, including at Peek. While another panel is open, the same Finish
  button is in the map controls and remains available after pausing.
  Confirm a manual finish before changing the session, and preserve recorded visits.
  The desktop reader sizes to its content with a viewport cap, uses a roughly
  470–527px width, and scrolls only the middle when needed. Its top navigation
  and Walk and Mark visited footer stay in place. Share links use stable
  tree keys and preserve the recipient's saved walk. Other readers keep their layout.
- walkingDetailsOpen is transient UI state, not session data. Walking starts in a
  compact overview on desktop and mobile; View tree opens reading, Back to walk
  restores overview without changing progress. Sheet snaps synchronise reading state.
  The mobile sheet defaults to 55% of the visual viewport and expands to 65%.
  Keep details scrollable inside that limit, including enlarged text and
  landscape. Map Tools fits the space below the floating controls.
  Short landscape reading uses named icon controls. Brand/progress remain
  available in Map Tools while reading.
  Default-text layout ranges: below 768px uses a sheet with 16px padding; tablet
  uses clamp(320px,38vw,380px) and 20px padding; desktop from 1024px uses
  clamp(420px,30vw,460px) outside the desktop reader. CSS rem limits and the JS
  sheet threshold respond to text enlargement. Home sidebars fit content up to the viewport; lists/readers
  scroll independently. Preserve panel-aware padding without refitting on resize.
- Change routes only through the planning flow, not buttons inside tree details.
  Keep Location/Follow and Map tools top-right. The mode-3d radio belongs
  inside Map tools alongside theme selection, never in the floating toolbar.
- Change walk uses the native route-options disclosure with Choose a walk and
  Return to start on one row. The plan defaults to reliable on-campus GPS and
  falls back to the campus starting tree when location is unavailable.
  New walk opens these choices with Quick Walk selected. Start walk follows the
  route planner and is the explicit action to begin guidance.
  Its X is a sibling of details, never a button nested inside summary. X exits
  the selected tour: stop navigation/timer/GPS, clear target, skipped stops and
  route/repeat/endpoint geometry, preserve visited history, show all trees and
  fit their extent through fitHomeView. It is not a simple disclosure dismissal.
  Keep the compact Lucide route/chevron/X masks local and licensed.
  Route choices show network estimates including unvisited stop time. Cache
  plans by origin/visited/network signature; recompute only on opening/focusing
  the planner, changing its start or the first requested GPS fix, not camera ticks.
  Selecting a mode keeps the planner open so Return to start remains accessible.
  The additive V1 session status exploring persists an intentionally empty route
  and null target. Restore it without generating the default Quick Walk. Toggling
  the return option in this state must not select a route.
  CampusMap.allTreesVisible derives from that status: use all canonical uow-trees
  points without clusters or density suppression, with zero tour-stop numbers.
  Empty uow-explore to avoid duplicate points. Preserve this through style/context
  recovery; selecting a walk restores the ordinary clustering/collision rules.
  Never renumber trees or move their coordinates to implement this overview.
- Map Tools has two tabs at all widths. Map Layers groups visual basemaps,
  perspective, auto-centring and campus paths. Route and location remain enabled
  by default subject to saved preferences and permissions. Keep their settings hidden.
  Walk pairs a 270-degree progress arc and estimates with relevant walk actions.
  Reset App Data and Welcome & Updates belong below them.
  Fit walk belongs in the inspector heading beside its close button and keeps
  the inspector open, fitting into the remaining map area.
  The sole entry point is map-tools-toggle. Do not reintroduce custom-toggle or a
  Settings link in the walk menu. Move walk-menu-toggle into the reading header
  while details are open (the compact reading navigation row on short screens),
  restoring it to compact guidance on return.
  The walk menu remains anchored to its trigger. ResizeObserver repositions only
  open menus; outside dismissal must not move the camera or change the view.
- Map layers use native radio segments, not selects. Keep each selector on one
  line, with keyboard-arrow support and visible focus. Use equal-width Aerial, Light and Dark thumbnails.
  Arrival uses a fixed 30m distance with the existing accuracy and hysteresis
  checks. Clear cache confirms a reset of saved progress, visits, settings and all
  cached photos, including previews. Retain the app shell so it can restart offline.
- Essential tree metadata/GPS text is at least .875rem. Compact summary captions
  use .75rem and short one-line wording. Weak GPS uses pale amber on the
  navy guidance header in all themes, retains its warning icon and explicit text.
- Distance icons use the local Lucide Footprints SVG in src/icons, with its
  upstream license. actionHTML('footprints') and the static distance
  icons share a currentColor CSS mask. Route/planning icons and bearing arrows
  remain distinct. Keep path/direct/GPS descriptions in accessible names.
- The summary uses real route progress, walked-distance estimates and elapsed
  time including stops. Opening Map Tools must not pause/reset a walk. Its primary
  action reflects Start/Resume/Pause/Explore. The in-progress review uses the 2x3
  statistics. The completion summary covers multi-tree walks with all stops visited
  or a manual finish, and shows nonzero figures, Continue exploring, New walk and
  visit undo. A single-tree visit returns to Explore with a success notice and undo.
  Skipped stops leave the walk open for an explicit finish. Where planned, the
  multi-tree return leg completes before the automatic summary. Map Tools reuses the header's existing remaining-distance/time
  estimates without recalculating a route for display. Saved status
  is an identifiable phone beside the heading: green with a check when saved,
  gray with a failure indicator if storage fails; retain an accessible status name.
  Statistics form two aligned rows (values/labels) across three columns. At highly
  enlarged text they may stack to preserve readability; do not wrap 2+1 on phones.
- The GPS button stays owned by index.html. Start the existing GPS watch when the
  visible app opens unless the user has turned location off. The browser handles
  geolocation permission; request compass permission only from a user action.
  Never automatically mark a tree visited.
- Follow pauses on manual map gestures. Arrival requires fresh accurate stable
  readings. Routes and the direct bearing are distinct; do not claim turn-by-turn
  navigation or path accessibility guarantees.
- Campus paths remain a Settings option; do not add a floating paths control.
- Keep conventional map controls as icons; use short words plus icons for primary
  actions, filters, Skip and tree navigation. Preserve aria-label/title and 44px+
  touch targets at every width. Do not abbreviate
  botanical information or remove GPS/bearing explanations from accessible names.
- Outside taps dismiss popovers without changing the current view, selected tree,
  sheet state, camera or walking session. Empty-map clicks never call backToList/showHome.

## Verification

Run node --test tests/*.test.cjs and syntax-check modified scripts. The browser suite
is node tools/maplibre-smoke.mjs (tools/browser-smoke.mjs is a compatible alias), with
an HTTP server on 8765 and isolated Chromium CDP on 9222. See MAPLIBRE-MIGRATION.md.
Test native layer clicks/clusters, all route modes, all three styles, 2D/3D, camera
padding, GPS denial/retry/accuracy, compass fallback, arrival, skip/rerouting,
settings, saved progress, poster enlargement and missing images. Exercise real WebGL
context loss/restoration and a no-WebGL browser fallback. Check fluid viewports,
landscape, text enlargement, sheet gestures and visible attribution.
Run node tools/midnight-qa.mjs for five-view fluid layouts, controls/settings visibility,
live global 3D, lazy aerial buildings, local media and browser-console/HTTP checks.
Run node tools/occlusion-qa.mjs for native screenshot pixel checks of route occlusion
and visibility outside a building. Pillow is required only for this QA tool.
Run node tools/popover-qa.mjs for real touch dismissal without navigation and
in-panel attribution keyboard access/focus restoration.
Run node tools/ui-audit-qa.mjs for mobile/desktop reading returns, inert mode badges,
anchored menus at enlarged text, Outdoor warning contrast and collision priorities.
Run node tools/editorial-qa.mjs for mockup summary/layout, live data, layer/selection
preferences, persistence, 200% text and reduced motion. Use py tools/preview.py to
serve fresh app assets while public tiles retain their normal browser cache.
Run node tools/viewport-qa.mjs for the actual unobstructed canvas centre, geographic
view preservation, selected-tree focus, landscape inspector, 2x3 statistics,
mandatory 3D buildings and removal of overlays on return to 2D.
Run node tools/refinement-qa.mjs for canvas edge coverage, container-only resize,
high-density screens, one-line actions/captions, live provider credits, removal of
mask layers and updated reading-card structure. Observe the map container itself;
resize native rendering from its measured dimensions with a small CSS overscan.
Run node tools/plant-detail-qa.mjs for native focus-pill edge placement, resources
and direct resource links, real photo/poster gallery, pinned reading controls, enlarged
text, theme restoration and idle label updates.
Run node tools/progressive-tools-qa.mjs for the progressive inspector, live ring
and estimates, tab keyboard access, original handlers, focus retention,
settings persistence and collapsed/expanded responsive layouts.
Run node tools/adaptive-map-qa.mjs for sidebar ranges, 767/768 and 1023/1024
transitions, marker/label collision spacing, unchanged geometry, swipe/drag/keyboard
carousel controls, vertical touch scrolling, style restoration and idle layout.
Run node tools/glass-qa.mjs for live single-line desktop estimates, wrapped mobile
metrics, frosted surfaces without nested filters, bright-backdrop screenshot
contrast, enlarged text and reduced-transparency fallback.
Run node tools/crowded-stops-qa.mjs for Full Walk stops 2/3, zoom 15–19 across
phone/tablet/desktop, unchanged source/route geometry, native callout selection,
stable stop numbers, visited state, all styles/3D and actual graphics recovery.
Run node tools/marker-stats-qa.mjs for focused-label typography/icons, live
stop/distance/visit data, cached routing, compact/descriptive labels, bounds,
theme restoration, enlarged text and unchanged session state. A label may hide
on a short landscape map when no clear placement remains.
Run node tools/change-walk-qa.mjs for estimates/cache, GPS and fallback starts, sibling close
controls, empty-route persistence, all native marker IDs/extent, style restoration,
unrouted Previous/Next, thirteen fluid/text layouts and real GPS/keyboard exit.

The Trees browser selects without opening the reader. List/native marker selection
updates the same activeTreeId and feature state without replacing a walk or target.
Clicking a focused map name opens the reader. Browser row images remain lazy,
optimized thumbnails and the reader retains its photograph and original viewer.
Keep valid sibling selection/details buttons,
never nest buttons. Empty-map dismissal still preserves selection/view/camera.

A–Z, nearest and tour-order sorting affect the browser only. Stop numbers always
come from currentRoute, never the sorted row index. Nearby remains unvisited/nearest
and disables the separate sort selector while that filter is active. Counts use
actual filtered data. Compute each displayed walking leg once per render.
Desktop/tablet results scroll independently of controls when a complete row fits;
short landscapes fall back to one panel scroller, using measured chrome/row heights.
A mobile sheet uses one natural internal scroller so enlarged controls cannot
trap the list. Respect horizontal safe areas and the sheet's height limit.
The count and Nearest are aligned on the left of the Nearby row. The radius and
origin are aligned on the right, with the full origin available to assistive
technology at narrow widths and large text sizes. Preserve sort focus across resizing.

The native map compass resets camera bearing to north using easeTo, without moving
the geographic centre or starting sensors. Location/Follow remains a separate
existing GPS control. Controls form a right-hand vertical group, adapting to the
existing compact layout on short maps. The red tour uses restrained thin dashes;
keep native route source geometry, white highlights and 3D occlusion ordering.

Run node tools/browser-design-qa.mjs for Walk/Trees navigation, independent list
scrolling, search/counts/sorts, stable tour numbering/session, synchronized native
selection, name-only map labels, thumbnail retention, direct reader access, responsive sort focus,
touch input sizes, fourteen layouts including 200% text, notched safe areas,
reachable results on short screens, themes and compass reset.

Avoid reverting unrelated changes. No package installation, build step or framework
is required. Physical iOS/Android sensor and battery tests remain a separate field QA
step; distinguish them from desktop emulation in reports.

For multi-step tasks, maintain a PROGRESS.md file containing:
- Original task and objectives.
- Completed changes.
- Remaining tasks.
- Modified files.
- Pending tests and known issues.

Update this file after each major implementation step. When resuming an interrupted task, inspect this file and the current codebase before continuing. Preserve existing working changes.

### Model selection and usage optimisation

Work efficiently and minimise unnecessary token consumption without compromising implementation quality.

- Recommend GPT-6.3 Astra High for complex architecture, major redesigns, difficult debugging and interconnected features.
- Recommend GPT-6.2 Sol High for moderately complex features and debugging.
- Recommend GPT-6.2 Sol Medium for routine development, responsive layouts and UI improvements.
- Recommend GPT-6 Luna Low for straightforward text, styling and minor edits.

For large requests, divide implementation into logical phases.

At natural phase boundaries, if a different model or reasoning level would be more appropriate:

- Complete the current phase safely.
- Record completed work, remaining tasks, affected files and test results.
- Recommend the appropriate model and reasoning level.
- Provide a concise continuation prompt.
- Pause at that checkpoint for me to switch models.

Do not interrupt routine work unnecessarily. Avoid excessive model switching, repeated codebase analysis and unrelated refactoring.

When resuming after a model change, continue from the recorded development state without repeating completed work.
