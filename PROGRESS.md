# Tree Walk progress

## Tree Passport

- Build a personal collection of photographic tree stamps, first discovery dates, favourite trees, family and walk counts and quiet discovery milestones. Keep the experience accessible during walks and offline on phones, tablets and desktop.
- Inspected the shared Guided Walk and Explore Trees header, reader, completion flow, V1 storage, undo journal, release packaging and service worker. Reuse the lifetime discoveries set and stable tree keys. Older visits earn stamps without invented dates.
- Added optional passport data to the V1 session in `src/walk-storage.js` and `src/walk-session.js`. The walk counts include fully completed routes. Undo reopens a completed route and retains a previous walk’s stamp on a repeat visit.
- Added the shared header entry, reader heart and stamp, completion link and native collection dialog across `index.html`, `src/walk-experience.js`, `src/tree-passport.js` and `src/tree-passport.css`. Registered local assets in `service-worker.js`.
- All 50 unit tests passed, including `tests/tree-passport.test.cjs` for older records, date validation, ID migration, repeat visits and walk totals. `tools/passport-qa.mjs` passed eight layouts, active guidance, completion, undo, favourite changes, reload, scroll and keyboard return. `tools/walking-reliability-qa.mjs` verified offline stamps and reset. Reviewed screenshots and adjusted statistics, text wrapping and the scrolling collection. Checking the upgrade via `tools/update-qa.mjs` and rerunning the map and browser suites.

## Whole-app usability and workflow review

- Review the planner, tree browser, reader, guidance, progress, settings, Welcome and updates across phone, tablet and desktop. Fix interaction and layout problems while preserving the existing design and saved walks.
- Inspected the main views, including 200% text and short screens. Found a clipped Welcome header, overlapping controls, truncated route names, lost reading context and a single-tree selection committed before location confirmation.
- Updated `index.html` and `src/walk-experience.js` for context-aware navigation, cancellable single-tree starts, empty search recovery, accurate detour/return labels and Map Tools dismissal.
- Adjusted `src/glass.css` for compact map controls, readable estimates, the planner selector, enlarged Welcome header and narrow inspector actions. Updated typography checks in `tools/progressive-tools-qa.mjs`. Windows Python served WebP as binary data, so `tools/preview.py` now supplies the image MIME type used for offline caching. Offline reload and photo cache reset passed.
- Preserved live GPS when selecting Explore Nearby, refreshed list distances on GPS changes, removed redundant resume and empty-route actions, and restored the inspector’s theme colours. New `tools/workflow-qa.mjs` checks passed for preview return, search recovery, cancel and Escape, scroll, keyboard focus, inspector dismissal and GPS changes. Expanded `tools/markdown-qa.mjs` checks passed at 320px with doubled text. `tools/change-walk-qa.mjs` checks both the empty and selected planner.
- All 46 unit tests, the 59-layout browser smoke suite, the five-view visual suite and the local cached-build upgrade test passed. Chromium covered all basemaps, GPS simulation, touch, enlarged text, graphics recovery, no WebGL, offline use, an incomplete deployment, update deferral while walking and restoration of saved progress. Final checks in `tools/refinement-qa.mjs` cover the visible compact action label and the current unsaved-state icon.

- The final high-density reader and storage failure checks passed. The workflow test now leaves the previous page before clearing test storage, so a pagehide save cannot carry another test’s walk into a fresh scenario. Two consecutive runs passed. JavaScript and Python syntax and whitespace checks passed. Physical iOS and Android testing and publishing are outside this local review.

## Find Check for updates on mobile

- Moved the build indicator and update controls above the Welcome text and restored the top scroll position when opening Welcome. This makes the existing action visible on mobile without having to scroll through the introduction.
- Changed `index.html` and `src/glass.css`. The Welcome browser suite verified the control on narrow portrait and landscape screens and at 200% text, including reopening after scrolling. All 46 unit tests passed.

## GitHub Pages deployment and application updates

- Generate release metadata from the deployed commit and give local app and map resources content-addressed URLs.
- Audited the buildless app, legacy cache-first worker, local assets and V1 walk restoration. The deployment will preserve the existing storage format and wait for safe restart points.
- Implemented Pages packaging and the deployment workflow, the network-first service worker, release checks and a small update control in Welcome. Existing walk storage keys and restoration stay in use.
- The implementation spans `.github/workflows/deploy-pages.yml`, `app-release.json`, `tools/build-pages.mjs`, `service-worker.js`, the app shell, its update and asset loaders, and the Welcome styling. The verification is in `tests/pages-build.test.cjs` and `tools/update-qa.mjs`.
- The production package, all 46 unit tests, script syntax checks and `git diff --check` passed.
- Chromium exercised the real legacy worker, verified a new shell despite stale navigation HTML, retained the old shell after a failed deploy, reused unchanged assets, and checked silent, optional and mandatory policies. It also covered the polling and resume checks, offline reload, keeping a second tab intact, cleanup after it closed, and the update fallback without a service worker.
- Publishing remains available through the new workflow after selecting GitHub Actions as the repository's Pages source. Browser verification used a local Pages-style project path.

## Guided Walk start and walking controls

- Open route choices from New walk and keep Start walk directly after the planner. Give active guidance direct View tree, Pause, Trees and Finish actions while retaining the finish confirmation and saved visits.
- New walk opens a Quick Walk preview and focuses Start walk below the route choices. The walking card groups the four main actions at Peek, with Skip beside the existing walk menu. Pause returns to Resume walk and Finish remains available.
- Modified `index.html`, `src/walk.css`, `src/midnight.css`, `src/glass.css`, `src/walk-experience.js`, `service-worker.js`, `AGENTS.MD` and the guided-walk browser checks. Verification is pending.

## Welcome escarpment landscape

- Add a decorative SVG panorama inspired by the Illawarra Escarpment, with layered ridges, eucalyptus silhouettes, haze and five distant birds. Preserve the existing Welcome content and controls.
- The inline SVG uses an ivory fade and three theme palettes. CSS animates five distant bird flights and wingbeats, with a static reduced-motion version. Welcome pauses motion when hidden.
- Modified `index.html`, `src/glass.css`, `service-worker.js` and the Welcome browser suite.
- All 45 unit tests, script syntax checks, and Chromium Welcome checks passed. Browser checks verified all three palettes, changing flight and wing poses, visibility pausing, reduced motion, and unchanged content geometry through 200% text. At 320px and 200% text, the existing header clipped the close button equally with the scene on and off.

## Full cache reset, ivory Welcome and campus path guidance

- Reset Tree Walk progress, discoveries, settings and cached photos from Advanced Settings. Use the herbarium ivory in Welcome and prefer connected mapped paths when GPS can match one near the user's position.
- The reset confirms before removing saved Tree Walk data, clears photo previews and downloads, and reloads the app with its offline shell. Welcome uses the header logo's ivory. GPS can use a connected campus path within the fix's accuracy when the nearest path is disconnected.
- Changed `AGENTS.MD`, `index.html`, `src/glass.css`, `src/walk-experience.js`, `src/campus-routing.js`, `service-worker.js`, and the walking and Welcome checks.
- All 45 unit tests, script syntax checks, and Chromium Walking Reliability, Progressive Tools, and Welcome Markdown checks passed. The reset was verified offline, after cancellation, and across two open tabs. Unrelated browser data remained intact.

## Logo tiles, Campus paths and GPS tree walks

- Soften the ivory tile in the shared header and Welcome, match the Campus paths label to its neighbouring settings, and start walks to individual trees from reliable campus GPS.
- Both logo tiles now feather the ivory backing independently of the artwork. Campus paths uses the shared label colour and retains the sage checkbox.
- Tree guidance waits for an accurate fix when the watch is active, draws from the live location, and centres there once the sheet settles. Single-tree walks end at the chosen tree. GPS off and off-campus locations retain the existing route fallback.
- Modified `index.html`, `src/glass.css`, `src/walk-experience.js`, `service-worker.js`, and the Progressive Tools and Walking Reliability QA suites.
- All 44 unit tests and script syntax checks passed. Chromium Progressive Tools, Walking Reliability, Startup Location, and Change Walk passed. Focused browser checks verified both logo placements in each theme through 200% text. GPS checks used browser emulation and simulated fixes.

## Ivory backing for the header logo

- The shared Guided Walk and Explore Trees header uses the original herbarium SVG on an ivory backing in Dark and Aerial. The backing has 6px padding and 10px corners, with a 12px gap to the heading. Light retains its original layout. The old logo filter was removed.
- Changed `index.html`, `src/glass.css`, and `service-worker.js`.
- All 44 unit tests, the service-worker syntax check, and the Chromium Browser Design suite passed. Focused browser checks verified the logo proportions, backing, colour, spacing, Light layout against the baseline, and Welcome across mobile and desktop through 200% text.

## Herbarium logo

Guided Walk, Explore Trees and Welcome use the same local Janet Cosh Herbarium logo. The supplied transparent PNG was traced into an SVG, keeping its red flower and green stem. The image retains its proportions in both headers.

- Updated both headers, Welcome Markdown, the cache revision and browser QA. All 44 unit tests passed. Chromium verified the shared logo layout through 200% text, the Welcome logo proportions on mobile and desktop, and offline SVG loading.

## GPS-first walk planner and cache controls

Change Walk puts Choose a walk and Return to start in one row. New plans use reliable campus GPS and fall back to a starting tree when location is unavailable. Arrival uses 30m, Advanced Settings uses one icon colour, and Campus Paths is more distinct.

- Clear cache removes downloaded photo variants while retaining the offline previews, app and saved progress.
- All 44 unit tests passed. Chromium Change Walk, Progressive Tools, Walking Reliability and Browser Design checks passed, including a reliable GPS start, the fallback start, return routing, a 30m arrival threshold, consistent settings icons, 200% text, and a disconnected reload after clearing downloaded photos.

## Map Tools finishing touches

Progress has more separation from its heading and the estimates use muted text. Advanced Settings keeps the campus paths toggle with a sage accent, omits Walking pace, and uses one divider below Walk route. The desktop action divider is centred between the visible groups and the Trees back button has a larger label and a subtle surface.

- Updated Map Tools markup and styles, path colours, the walking preferences UI, and the cache revision. All 44 unit tests and Chromium Progressive Tools and Plant Detail checks passed, including saved pace compatibility, all three basemaps, divider placement, and 200% text.

## Shared walk icon and mobile actions

Desktop and mobile readers use the same Footprints icon. Mobile groups Walk, Mark visited and Share in the existing action row, including short landscape views. The narrowest enlarged layouts use named icon controls.

- Updated the reader markup and layout, cache revision, and browser QA. All 44 unit tests passed. Chromium Plant Detail and Viewport checks passed for the single-row layout, shared icon, simulated mobile clipboard sharing, landscape, and 200% text.

## Desktop tree actions and share links

The desktop reader is 15% narrower, with Walk, Mark visited and Share in the footer. A subtle navy sheen has a matte reduced-transparency mode. Share uses the browser's native sheet, the clipboard or a selectable tree link.

- Updated the desktop footer, reader and walk startup scripts, styles, cache revision and browser QA.
- All 44 unit tests passed. Chromium Plant Detail and Walking Reliability verified desktop and 200% layouts, mobile reading, gloss and reduced transparency, native Share and clipboard handling with simulated APIs, the selectable-link fallback, shared-tree navigation, and offline restoration.

## Desktop tree detail layout

The desktop reader uses a wider content-height panel with one navigation row, a full-width existing gallery, equal tabs, aligned information, and the existing walk and visit actions in separate rows.

- Changed `src/glass.css`, the service-worker revision, and `tools/plant-detail-qa.mjs`. The desktop layout notes are recorded in AGENTS.MD and IMPLEMENTATION_REPORT.md.
- All 44 unit tests passed. Chromium Plant Detail and Viewport checks verified fitting and overflowing content, pinned controls, map clearance, the mobile reader, gallery interactions, and 200% text.

## Protected map label

The focused tree name uses a compact navy pill with a muted red outline. The pill stays visually separate from the native red marker and aligns with its centre. AGENTS.MD records the permanent design baseline. Style tokens live in `src/design-tokens.css`, with the screen-space gap calculated in `src/map-view.js`.

- Updated map styling and placement in `src/design-tokens.css`, `src/editorial.css`, `src/glass.css`, `src/map-label-layout.js`, and `src/map-view.js`. Updated the service-worker revision, the placement unit tests and the marker and plant browser checks.
- All 44 unit tests passed. Chromium Marker Stats, Plant Detail and Browser Design verified exact spacing and styling, adaptive width, map-edge placement, accessible touch targets, native marker clicks and all three themes. Layout checks included 200% text.

## Walk action buttons

The walk header, confirmation dialog, completion summary and success message use one compact icon-and-label button style. Primary actions use UOW red and secondary actions use a subtle surface with the existing rounded corners. The map rail retains a named icon button when space is tight.

- Changed `index.html`, `src/walk-experience.js`, `src/editorial.css`, `src/glass.css`, `service-worker.js`, and `tools/walking-reliability-qa.mjs`.
- All 44 unit tests and the Chromium walking reliability suite passed. Button checks covered icons, labels, colour hierarchy, 44px targets and fit on mobile, tablet and desktop, including 200% text.

## Eucalyptus header and walk completion

The shared header has a local eucalyptus SVG, an uppercase campus eyebrow, and a red underline. Finish walk is directly available in the active guidance header, with an accessible flag in the map controls while another panel is open. Early finishing uses a confirmation dialog and preserves recorded visits. A single visit returns to Explore with an Undo notification. Multi-tree walks show a compact completion view after all visits or a manual finish. Skipped stops leave the walk open for a decision, and the multi-stop optional return remains available.

- Changed `index.html`, `src/icons/eucalyptus.svg`, `src/glass.css`, `src/walk-experience.js`, `src/walk-session.js`, `service-worker.js`, and the route and browser QA files.
- All 44 unit tests passed. Chromium Browser Design, Progressive Tools, Viewport, Refinement, and Walking Reliability checks passed. Coverage includes the header at 200% text, Finish in Peek, early-finish cancellation and confirmation, single-tree undo, skipped-stop pause and resume, optional returns, and the cached eucalyptus SVG offline.

## Map, browse, and tools polish

Tree Walk now uses text-only map names, smaller native and focused labels, a lighter search prompt, and one aligned Nearby row. The web and installed app titles read Tree Walk, and the two browse tabs use text labels. Map Tools uses equal secondary actions, aligned progress and save status, smaller estimates, the route glyph, and collapsed provider attribution.

- Changed `index.html`, `manifest.webmanifest`, `service-worker.js`, `src/glass.css`, `src/map-view.js`, `src/walk-experience.js`, and browser QA for browsing, map labels, Map Tools, and disclosure focus.
- All 43 unit tests passed. Chromium Browser Design, Progressive Tools, Marker Stats, Popover, and Walking Reliability checks passed, including name-only map interaction, 320px and 200% text layouts, keyboard attribution, and offline restoration. Script syntax, the app manifest, and `git diff --check` passed.

## Header and split map follow-up

The follow-up removes the card’s map button, moves the arrows beside GPS, accents the tree name, and adds room between Walk Progress rows. The mobile sheet and the native map share one height. The default sheet is 55% of the visual viewport, with room to drag to 65% and collapse to Peek. The renderer resizes with the sheet and preserves geographic camera centre, zoom, and the selected tree.

- Application changes are in `index.html`, `src/design-tokens.css`, `src/walk.css`, `src/editorial.css`, `src/midnight.css`, `src/glass.css`, `src/tree-reader.js`, `src/walk-experience.js`, `src/map-view.js`, and `service-worker.js`.
- Browser assertions were updated in `tools/viewport-qa.mjs`, `tools/plant-detail-qa.mjs`, `tools/browser-design-qa.mjs`, `tools/refinement-qa.mjs`, and `tools/walking-reliability-qa.mjs`. Repository notes were updated in `AGENTS.MD` and `IMPLEMENTATION_REPORT.md`.
- All 43 unit tests passed. Chromium verified safe-area padding and the flush edge throughout real touch drags, including the native canvas size and preserved camera and selection. Reader, gallery, tree selection, saved state, offline operation, and Map Tools checks passed. Focused checks covered keyboard and click navigation, 44px targets, and the active GPS header at 320px and 200% text. Physical-device checks remain in the implementation report.

## Objective

Make the mobile tree reader more compact. Place botanical information below the common name, keep resources collapsible, and pair Walk to tree with Mark visited above a secondary map and tree navigation toolbar. Preserve the desktop reader, walking state, and gallery behaviour.

## Completed

- The mobile reader shows the italic scientific name and family together, separated by a middle dot. Long text can wrap on narrow screens and at enlarged text sizes.
- Identifying features have a subtle background, and Learn more uses a native disclosure with the same resource links as the desktop tabs.
- The walk and visit actions share equal widths and keep single-line labels with at least 44px touch targets. Short screens put the pair inside the reading scroll area. Show on map and the Previous and Next arrows remain in the secondary toolbar.
- Responsive transitions preserve resource selection and keyboard focus. The service worker cache revision includes the updated reader.
- The temporary browser profile, screenshots, and local preview used for this task have been removed or stopped.

## Modified files

- `index.html`, `src/tree-reader.js`, `src/walk-experience.js`, `src/glass.css`, and `service-worker.js`
- `tools/plant-detail-qa.mjs`, `tools/refinement-qa.mjs`, and `IMPLEMENTATION_REPORT.md`

## Verification and remaining items

- All 43 unit tests passed. Chromium Plant Detail, Walking Reliability, Refinement, and Viewport suites passed, covering 200% text, keyboard controls, the uncropped lightbox, visit and undo, offline detours, saved sessions, and map positioning. Script syntax and `git diff --check` passed.
- The requested icon reference was unavailable. Walk to tree uses the app’s existing footprints icon.
- Physical-device and campus checks remain listed in `IMPLEMENTATION_REPORT.md`.

## Navigation and mobile UI refresh
- Goal: simplify planning and settings, clean the passport seal, default to Aerial, fit mobile home trees, add stable course following, size the radar and keep full labels.
- Inspected the current map renderer, sheet, GPS, planner, preferences and QA scripts. Existing Passport work is present.
- Pending: implement and test the above on desktop and emulated phones. Physical sensor testing remains separate.
- Files so far: PROGRESS.md.
- Simplified guided start and pause in src/walk-experience.js. Removed obsolete settings and vibration logic, kept campus paths and legacy walking estimates, removed seal waves in index.html. Changed the new map default in src/map-view.js and mobile tools row in src/glass.css. Pending map work and verification.
- Added motion-gated GPS course smoothing in src/walk-navigation.js using the existing watch in src/location-tracker.js. Integrated bearing with the follow camera and live north control. Active guidance uses Follow for recentering. Next: radar, labels, mobile fit and QA.
- Mobile home now shows and fits all trees after the sheet settles. Added measured label wrapping and a fixed 40px radar around the 20px GPS marker, including a heading sector. Updated tests/map-view.test.cjs for point-based GPS. Pending browser and regression checks.
- 51 Node tests and script syntax passed. Browser checks passed for workflow, Passport, planner/exit, plant detail, mobile sheet fitting (49 markers), travel and Map Tools including enlarged text. Investigating a pre-existing Blue Box focus-label timeout. Added tools/travel-qa.mjs and updated affected QA fixtures to exercise direct start, Aerial default, saved Dark for vector checks and revised settings.
- MapLibre smoke passed all 59 layouts, GPS, graphics recovery and no-WebGL fallback. Blue Box lost its label because a numbered callout used less clearance during placement than on the next label pass. Reserved that clearance in src/map-view.js. Also guarded against style restoration re-saving the old route preference during a reset. Rechecking both cases.
- A single-tree GPS test exposed competing camera requests from exit and immediate Locate. Guarded the deferred overview and made Locate wait for sheet resizing, as guidance already does. Updated tools/marker-stats-qa.mjs to assert the complete rendered name instead of requiring an ellipsis.
- Confirmed browser selection, extremely close numbered stops, original label design, 200% long names, offline reset, single-tree Locate, and travel tests now pass. Node and syntax checks passed. Additional viewport checks timed a drag before Locate finished moving the camera. Wait for the selected camera to settle before recording the baseline.
- Extended checks passed popovers, editorial layout, high-density controls and 3D occlusion. The adaptive map test found overlapping numbers in the all-tree mobile planner. Retained stop decluttering and used the existing exact-position dot layer for crowded trees. tools/travel-qa.mjs now counts rendered IDs. Configured tools/midnight-qa.mjs to request its vector theme explicitly.
- Rendered all 49 IDs at half, expanded and peek heights. Adaptive layouts, glass, gestures, 3D, Midnight and imagery checks passed. Made off-screen keyboard activation of the guidance menu scroll its trigger into view at 200% text. Viewport QA checks for unobstructed canvas underneath geographic names in the mobile home overview. Rechecking menu and viewport.
- Completed all requested UI and navigation changes. Final UI audit passed, including enlarged menu placement. Viewport checks passed for safe areas, sheet gestures, focus, inspector and 3D. All 51 unit tests passed. All browser suites listed above passed on their latest runs. Syntax and whitespace checks passed.
- Modified app files: index.html, src/glass.css, src/map-view.js, src/location-tracker.js, src/walk-experience.js and src/walk-navigation.js. Verification files: tests/map-view.test.cjs, tools/travel-qa.mjs, tools/maplibre-smoke.mjs and QA scripts for crowded stops, editorial, marker stats, Midnight, popovers, progressive tools, refinement, UI audit, viewport and walking reliability.
- Remaining field QA: physical iOS/Android GPS, compass and battery behaviour. Chromium tests used device emulation and simulated sensor readings. No deployment performed.

## Welcome update control
- Move Check Updates to the bottom of Welcome with a subtle, single-line icon and label. Moved the existing controls into a persistent footer in index.html and adjusted src/glass.css. The version remains visible alongside the control or above it on narrow screens.

- Added checks for single-line text, icon spacing, a 44px target and a fixed footer in tools/markdown-qa.mjs. Verified a 4px icon gap and one line at 320px with both normal and enlarged text. All 51 unit tests passed.
- Welcome layout and tap checks passed from 320px to 1440px, including landscape and 200% text. The isolated update suite passed legacy worker activation, manual checks, optional and mandatory updates, offline recovery and HTTP fallback. No pending implementation tasks.

## Unified Walk to Tree
- Goal: replace the separate single-destination guidance panel with one compact tree reader containing live distance, ETA, status, gallery, species, arrival and an accessible exit. Preserve guided tours, visits and detour return.
- Inspected index.html, src/walk-experience.js, src/tree-reader.js and the responsive styles. Pending card integration, responsive styling and navigation QA.
- index.html and src/walk-experience.js now host existing live guidance in the tree reader, including arrival and exit. Standalone exits use the existing confirmation, detours restore the previous target. Pending responsive layout and tests.
- Added compact guidance, arrival, photo, footer and Peek styles in src/glass.css. Pending browser checks across sizes and GPS states.
- Checked six browser layouts and inspected the mobile rendering. Repositioned favourite and stamp overlays with the image, removed the nested features surface, compacted the tablet and desktop panel, and reserved more map space on tall phones. Saved single walks resume through the paused planner.
- Added tools/tree-navigation-qa.mjs and updated tools/walking-reliability-qa.mjs to use the integrated visit button and verify detour exit. Standalone workflow, image and reader QA and 51 unit tests passed. Corrected waiting-for-GPS status priority. Rechecking GPS and arrival.
- Complete. The new card passed six responsive layouts, including mobile landscape and 200% text, gallery enlargement, Peek, exit/cancel, simulated arrival, departure and explicit visit. Walking reliability, travel, workflow, plant detail, MapLibre smoke and UI audit suites passed on their latest runs. All 51 unit tests, syntax checks and whitespace checks passed.
- Files for this change: index.html, src/walk-experience.js, src/glass.css, tools/tree-navigation-qa.mjs, tools/walking-reliability-qa.mjs and PROGRESS.md. No service worker or storage format changes. Physical-device GPS and field testing remain separate. No deployment performed.

## Mobile usability refinement
- Goal: simplify controls, tools and walking UI, settle mobile sheet at 18/45/85%, preserve framing and improve follow.
- Inspected current sheet, integrated single-tree reader and camera. Aerial/2D already default.
- Pending implementation in index.html, src styles and walk-experience.js, mobile and regression tests.
- Implemented fixed mobile canvas, snap-aware framing, location shortcut, tabbed inspector and contextual guidance. Edited index.html, src/walk.css, editorial.css, glass.css, walk-experience.js, location-tracker.js and three local map previews. Checking small-phone fit, GPS and regressions.
- Mobile framing QA passed at 320, 360, 375, 390, 430 and landscape 640, with a fixed canvas through real touch drags, expanded camera preservation and collapse restoration. 51 unit tests, MapLibre smoke, single-tree and popover checks passed. Adjusted action reach at 200% after a UI audit failure. Added thumbnails to service-worker.js and adapted tools/walking-reliability-qa.mjs, ui-audit-qa.mjs and popover-qa.mjs for mobile tabs and icon controls. Pending final reruns.
- Walking reliability and UI audit reruns passed. Extended tools/mobile-framing-qa.mjs with GPS denial/retry, touch pan, same-watch resume, stationary drift and reliable eastward movement. These checks passed. Updated tools/viewport-qa.mjs for fixed canvas and mobile menus. A landscape run revealed a menu and enlarged GPS notice covering the focus point. Adjusted their placement and started the final viewport rerun.
- Complete. Final viewport checks passed across 320�430px phones, landscape, tablet, desktop, safe areas and enlarged text. All 51 unit tests, syntax checks and git diff --check passed. Additional files changed include src/map-view.js, tools/mobile-framing-qa.mjs and tools/viewport-qa.mjs. No outstanding implementation work. Physical phone sensor and battery tests remain field QA. No deployment performed.

## Proximity validation and mobile reference layouts
- Goal: require a reliable GPS fix within 30 m for manual visits, preserve admin testing, and match the mobile home and reader references without changing desktop layout.
- Traced visit, navigation and undo handlers, existing freshness checks, gallery and tabs. No admin override found in the checkout. Pending validation, layouts and regression tests.
- Resumed from the saved working tree. Found the new proximity guard and local ?testVisits=1 switch, compact planner and shared tabbed reader partially implemented. Fixed initial sizing, overlap, text separator and repeated GPS message. Pending gallery pagination, real GPS simulations and workflow QA.
- Added mobile photo/poster pagination using the existing manifest, keyboard and touch input, and preserved the fullscreen viewer. Added tests/visit-validation.test.cjs and tools/visit-validation-qa.mjs. Updated workflow fixtures to opt into localhost testing explicitly. All 53 unit tests, proximity simulations without the override, single-tree, passport, mobile framing, walking reliability and MapLibre smoke passed. Pending the expanded reader suite and final checks.
- Resumed after the usage limit. Rechecked the working tree. Landscape tabs now pass at 100% and 200%. The desktop visit hint overflowed at 200%, so desktop keeps the existing GPS header and only adds the remaining-distance hint when outside the radius. Pending final reader rerun.
- Complete. Final reader and visit-validation browser reruns passed. Confirmed 14 fluid and enlarged-text layouts, four desktop reader sizing cases, native sharing and fallback links, labels around the current toolbar and sheet, photo/poster gallery, fullscreen pinch and pan, and restoration of the desktop controls. All 53 unit tests, syntax and whitespace checks passed. GPS tests use emulation. Physical-device field checks and deployment remain separate.
- Implementation files for this phase include index.html, src/glass.css, src/editorial.css, src/tree-reader.js, src/walk-navigation.js and src/walk-experience.js. Updated browser fixtures under tools and added tests/visit-validation.test.cjs and tools/visit-validation-qa.mjs.
- For temporary local QA open http://127.0.0.1:8765/?testVisits=1. Return to the plain URL to enforce the 30 m gate. The override is not stored. Visits made during testing still save to the local passport.

## Mobile Map Tools
- Goal is a content-sized navy panel with compact tabs, progress, estimates and actions. Desktop layout stays as it is.
- Located the fixed mobile height and the shared desktop styles. Pending implementation and responsive browser checks.
- Implemented content-sized mobile placement in src/walk-experience.js and the compact header, tabs, progress and actions in src/glass.css. Extended tools/mobile-framing-qa.mjs for narrow phones, enlarged text, proportional touch targets and action handlers. Unit, syntax, initial framing and popover checks passed. Final browser rerun is pending.
- Complete. The Walk tab measured about 226 px at 390 x 844 with default text. Browser checks passed for 320 to 430 px phones, short landscape, 200% text, desktop inspector placement, all three Walk actions, map framing, settings and attribution focus. All 53 unit tests, syntax checks and the whitespace check passed.

## Location radar, attribution, welcome and Walk progress
- Updated the radar geometry, kept the attribution disclosure in the Map section and shortened welcome update states. Walk progress rendering and verification are underway.
- Implemented the green progress bar, visit-triggered feedback, reduced-motion handling and completion metrics. Updated radar, attribution, release and layout assertions. All 53 unit tests passed. Browser verification is in progress.
- Complete. Changed index.html, src/map-view.js, src/app-updates.js, src/walk-experience.js and src/glass.css. Updated the markdown, mobile framing, popover, travel, update and visit-validation browser suites under tools. All six passed sequentially in Chromium, including phone and desktop layouts, recorded-visit feedback and deployment update simulations. All modified scripts and the whitespace check passed. Physical-device battery consumption was not measured.

## Compact Tree Passport and PNG sharing
- Replaced the cover with a compact header and progress ring, and kept the collection filters and stamp artwork. PNG preparation, share and fallback are in progress.
- Implemented on-demand canvas export using the existing photo variants, passport paper design and UOW app artwork. Sharing uses a prepared PNG and a fresh user tap for browser activation. The download remains available when sharing is unsupported or fails.
- Modified index.html, src/tree-passport.css, src/tree-passport.js and browser fixtures in tools/passport-qa.mjs, tools/update-qa.mjs and tools/walking-reliability-qa.mjs. All 53 unit tests and the first passport browser pass succeeded. Final empty/full export and regression runs are underway.
- Complete. Passport, update and walking-reliability browser suites passed, including eight passport layouts and PNG output for empty, partial and full collections. Native sharing was verified through a simulated Web Share API, and the download fallback produced a valid PNG. All 53 unit tests, syntax and whitespace checks passed. Physical mobile share sheets were not tested.

## Welcome version and passport styling
- Kept the release version visible beside the update status, including in HTTP previews. Restored the green background and original Wollongong postmark artwork within the compact passport header. Browser checks are underway.
- Complete. Changed index.html, src/app-updates.js, src/glass.css and src/tree-passport.css. Updated the welcome and release fixtures. All 53 unit tests and the welcome, passport and release browser suites passed.
- Moved the passport postmark into its own slot beside the heading in src/tree-passport.css. The passport browser suite now checks the logo, heading and ring have separate bounds across eight layouts, including 320px and 200% text. All checks passed.
- Moved Families, Walks completed and Favourites beneath the Tree Passport heading on the shared green surface. The three equal statistic columns use muted green icons and counts and faint dividers. Updated index.html, src/tree-passport.css and tools/passport-qa.mjs. The passport browser suite passed across eight layouts.

## Two-row passport and shared branding
- Completed the split header with the postmark and controls above the title, progress ring and visit tally. Counts with icons and labels align in two rows in the three statistic columns. Shared PNGs now use the existing app logo and the original Wollongong postmark with the herbarium mark.
- Updated index.html, src/tree-passport.css, src/tree-passport.js and tools/passport-qa.mjs. All 53 unit tests and the passport browser suite passed, including eight layouts and both logos in the PNG.

## Mobile reader, passport, perspective and Walk progress
- Objective: implement the supplied nine UI and location requirements across phone, tablet and desktop, preserving map labels and navigation.
- Inspected the reader, GPS reliability, campus polygon, saved walk data and export. Existing localhost testVisits is the only QA exception. Route history stores counts, not past tracks.
- Pending: passport and artwork, reader and location validation, Map Tools and 3D, shared surfaces, responsive and interaction QA. Planned files: index.html, AGENTS.MD, src reader/passport/map/walk modules and styles, tools QA.
- Implemented split header and attributed 1600px PNG with embedded campus illustration, stop-to-stop network legs and visit highlights. Changed index.html, src/tree-passport.{css,js}, src/icons/passport-campus.svg, service-worker.js and tools/passport-{campus,qa}.mjs. Pending browser verification and other UI work.
- Reader and map controls implemented in index.html, src/tree-reader.js, src/walk-experience.js, src/map-view.js, src/design-tokens.css and src/glass.css. AGENTS.MD now protects the single-image preview. Existing GPS validation and campus polygon guard both button and action. Replaced standalone Buildings controls with a switch and feature-state height animation. Walk summary uses a proportional ring and state-specific action stack.
- Passed 53 unit tests, script checks, eight passport layouts and all export cases. Reviewed PNG, phone and desktop readers and aerial 3D in Chromium. Pending responsive, location, navigation and regression QA and fixture updates.
- Chromium passed MapLibre smoke (59 layouts, basemaps, graphics loss and no-WebGL), Midnight (45 layouts and four at 200%), route occlusion, passport, mobile framing, progressive tools, location validation and single-tree guidance. Landscape map clearance and short-screen reader sizing were adjusted after browser measurements.
- Updated fixtures in tools for the new switch, ring, toolbar, GPS gate and direct resource links. Pending the extended plant reader, saved-walk, and final code checks. Browser tests simulate GPS and sharing.
- Complete. The reader, passport and progress layouts passed 320, 375, 390 and 430px phone checks, tablet/desktop, short landscapes, enlarged text and safe-area checks across the suites. Confirmed the 320px passport visually. Settings, offline recovery, detours, navigation, share fallbacks, single-image swipes, zoom and camera preservation passed.
- Verification: 53 Node tests, syntax checks and 14 Chromium suites passed. Updated tools/{adaptive-map,editorial,midnight,mobile-framing,passport,plant-detail,progressive-tools,tree-navigation,ui-audit,viewport,visit-validation,walking-reliability}-qa.mjs and tools/maplibre-smoke.mjs. Also ran tools/occlusion-qa.mjs.
- No outstanding implementation work. Physical iOS/Android GPS, share sheets and battery behavior remain field checks. The illustration uses campus and stop-to-stop geometry, never a personal GPS track. Archived walks have counts only, so completed segments can be highlighted for the current retained tour only.

## Compact mobile passport header and open arc
- Complete. Updated index.html and src/tree-passport.css with a 32:68 header, a subtle divider, single-line labels and a dynamic 270-degree progress arc. Share and Close retain 44px targets at enlarged text sizes.
- All 53 unit tests and the ten-layout passport browser suite passed. Updated tools/passport-qa.mjs to check the arc and measure the header, labels and controls. No pending work.

## Two-tab Map Tools and tree navigation
- Goal: responsive Map Layers and Walk tabs, visual basemaps, perspective, map credits, live open arc, walk utilities and compact reader navigation. Inspected existing settings, positioning and GPS. Implementation and browser checks complete.
- Implemented the two tabs, native perspective radios, responsive dashboard, map attribution and grouped tree arrows in index.html, src/walk-experience.js and src/glass.css. Checked both tabs at 320px. Updated browser checks for the changed controls.
- Checked 53 unit tests, script syntax, native map smoke, dashboard, settings, reset, reading controls, offline recovery and enlarged text. Updated AGENTS.MD and browser checks. Adjusted landscape walk menu placement, map credit clearance and the 65% portrait tools limit. All reruns passed.
- Completed 10 Chromium suites including tools/maplibre-smoke.mjs and updated tools/{editorial,mobile-framing,plant-detail,popover,progressive-tools,refinement,ui-audit,viewport,walking-reliability}-qa.mjs. Verified Welcome & Updates, active and inactive states, map credit access, touch targets, landscape and 200% text. No outstanding implementation tasks. Device sensors and battery use remain physical field checks.

## Spacing, Welcome return and compact Tree Passport
- Refined the shared type scale, panel spacing, reader icons and Map Tools tabs. Preserved the Walk tab behind Welcome. Regrouped passport metrics and used exact arc progress. Updated index.html, src/{design-tokens.css,glass.css,tree-passport.css,tree-passport.js,walk-experience.js} and tools/{mobile-framing,passport,refinement}-qa.mjs.
- Complete. All 53 unit tests, syntax checks, diff checks and five Chromium suites (passport, mobile framing, progressive tools, refinement and plant detail) passed. Verified desktop pointer dismissal returns to the Walk tab with focus, camera, tree and scroll state intact. Reviewed empty and full passports at 320px. No outstanding implementation work. Physical mobile devices were not tested.

## Map Tools tabs and passport columns
- Matched the reference with raised, icon-led tabs and a red accent. Moved attribution into Map Layers, reduced the visible perspective segments, cleared the Share and Favourite backgrounds, and grouped passport content in 40/40/20 columns with stacked actions. Updated index.html, src/{glass.css,tree-passport.css,walk-experience.js}, AGENTS.MD and related browser checks. Complete. All 53 unit tests, syntax and diff checks, and six Chromium suites passed (passport, popover, progressive tools, mobile framing, plant detail and refinement). Checked attribution links across themes, the 40/40/20 header, 44px controls and 320px layouts at 200% text.

## Four-column passport header
- Split the passport header into weighted logo, visit progress, statistics and action columns. Updated index.html, src/tree-passport.css and tools/passport-qa.mjs. Complete. All 53 unit tests and ten passport browser layouts passed, including 320px at 200% text. Verified single-line stats, a header within 100px, 44px action targets, progress, sharing and export.

## Remove small blue map dots
- Removed the auxiliary circle layer that marked crowded tree coordinates. Kept standard markers, numbered callouts and route/GPS geometry. Updated src/map-view.js, AGENTS.MD and browser checks in tools/{travel,crowded-stops}-qa.mjs. Complete. All 53 unit tests, syntax and diff checks, and both browser suites passed. Verified selectable numbered callouts, GPS radar, style changes, 3D and graphics recovery.

## Curved tab navigation
- Goal: bring the reference tab shape, accent, icons and motion to Map Tools, Walk/Trees, tree filters and passport collections. Inspected existing selection attributes and the shared mobile Explore action. Implementation and browser checks complete.
- Implemented a shared curved indicator and icon-over-label layout in index.html, src/glass.css and src/tree-passport.css, with src/icons/tab-curve.svg in service-worker.js. The selected tab follows existing accessibility state and honours reduced motion. Updated tools/browser-design-qa.mjs. All 53 Node tests, passport, mobile framing and progressive tools browser checks passed. Browser navigation verification in progress.
- The browser navigation suite passed after aligning checks with the current compact Explore action, shared primary colour and configured sheet stops.

## Fluid interface design rules
- Recorded the requested rules in AGENTS.MD. Refined shared typography, radii, spacing, icon scale and 180-260ms interface transitions. Reused responsive tree imagery for the upcoming stops. Updated src/{design-tokens.css,glass.css,midnight.css,editorial.css,tree-passport.css,walk-experience.js}, index.html and tools/midnight-qa.mjs. Verified 360, 390, 430, 768, 1024 and 1440px, plus narrow phone, enlarged text and landscape layouts.
- Restored the expanded mobile preview and focus on reader return. Updated tools/plant-detail-qa.mjs to measure computed fluid radii and tools/workflow-qa.mjs to cover preview return, tabs, denied GPS and prompt cancellation in local test mode.
- Complete. All 53 Node tests and seven Chromium suites passed (midnight, browser design, mobile framing, passport, progressive tools, plant detail and workflow). Checked regular and reduced-motion transitions directly. Physical mobile field testing remains separate.
