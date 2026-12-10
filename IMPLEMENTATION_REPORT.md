# UOW Tree Walk implementation report

8 December 2026

The upgrade keeps the buildless GitHub Pages app, MapLibre GL JS 5.24.0, the UOW branding, and the supplied campus and tree datasets. App code, navigation, and progress work on the device. The existing OpenFreeMap and NSW imagery remain available when connected.

## 1. Session and progress

- The Home view prioritises Resume walk when an unfinished session exists. Pause retains the tour and permits a later resume. Finish opens a summary that shows remaining and skipped stops. New walk and route replacement ask before discarding an unfinished itinerary.
- The V1 session record now stores the itinerary, current target, current-walk visits, lifetime discoveries, skips, undo history, and a view snapshot. Existing coordinate-derived keys migrate to explicit permanent IDs from the tree dataset. Legacy visits seed the lifetime collection. Visit and skip states are mutually exclusive within a walk.
- Undo covers visits and skips. Undoing an action that exhausted the itinerary reopens the walk with a target. Finishing early keeps the summary and discoveries. A detour keeps the original tour and target and restores them after a visit or skip.
- When the page goes into the background, the app releases the active sensor watch and retains the view, target, and position in the session. It restores the previously active watch on return and accounts for elapsed time without a running background timer. After reloading an active session, the same view and target are available with an explicit Resume action.

## 2. Routing and GPS

- An indexed pedestrian graph snaps to the closest point on a segment. Virtual endpoints let a route use the correct part of an edge, including two stops on the same edge. Cached shortest paths supply distance estimates to the planner and browser.
- The supplied dataset has 923 valid footway segments and nine connected components. All 49 tree records snap to the largest component from their supplied coordinates. Tagged foot access takes precedence over generic access. Shared vertices connect paths, including bridge approaches, while explicit levels stay separate. The graph audit counts disconnected components and checks for geometric crossings without shared vertices.
- Only graph edges contribute to walking distance and ETA. Tree and GPS approaches are shown separately when they extend beyond the mapped path. A disconnected point shows a direct estimate with a no-path label. The app offers no accessibility-specific route because the current path attributes cannot verify one end to end.
- The visible app starts the GPS watch by default and lets the browser handle permission. The GPS button remembers when the user turns tracking off. Where location is unavailable, Start still offers Enable location or Continue without location. The tracker validates coordinates, accuracy, and timestamps, throttles routine readings, and accepts the first reliable fix after weak readings. Off-campus and stale fixes suspend guidance. Arrival requires several consistent, fresh readings and a separate visit confirmation.
- The navigation arrow looks ahead along the route. If a compass heading is unavailable, the arrow uses the map orientation. Sustained deviation recalculates the path to the same stop. Skipping can reorder the remaining stops. Follow, Recentre, and Route overview have distinct actions, and manual map movement pauses Follow.
- Quick and Casual walks budget for the selected walking pace, time at each tree, and an optional return leg. Full Walk plans every connected stop. Explore Nearby opens a browse session with no itinerary.

## 3. Mobile and on-campus use

- Home, Walking, Explore Trees, Tree Details, and Summary retain the existing responsive shell. The mobile sheet has Peek, Half, and Expanded positions with touch, a labelled resize control, and keyboard controls. Nav shows the stop name, progress, path distance, ETA, and visit or reader action.
- Tree rows open the existing reader. The separate Locate on map action selects the tree and leaves the browser available. Nearby uses a 100, 250, or 500 metre radius and labels direct estimates when the walking graph cannot provide a distance. Search includes common names, scientific names, and families.
- The reader retains the Overview and Plant Resources tabs. One cropped preview opens the original full-frame image with keyboard zoom, pinch and pan. A failed original can fall back to a smaller full-frame copy.
- The current path is stronger than future or completed parts. Marker borders and opacity help distinguish current, upcoming, visited, and skipped states. Navigation starts overhead. Midnight, Outdoor, aerial imagery, and the existing exploration 3D controls remain in Map Tools. Repeat labels are off by default and saved preferences still apply.

## 4. Offline operation

- The manifest and versioned service worker install the app shell, local vendor files, walking paths, tree data, glyphs, and small image previews on the first connected visit. Disconnected reloads use a local MapLibre campus style. The offline fallback activates automatically. Map Tools offers Dark, Light and Aerial, plus 2D and 3D.
- The worker handles the app’s same-origin assets. Provider map requests bypass the worker. Larger optimised media is available offline after it has been loaded and cached. Original poster files load on demand. Keep the worker revision current when shipping shell changes. The app works under a GitHub Pages project path using relative URLs.
- When WebGL fails, the existing HTML planner, browser, reader, and saved progress remain available. A storage failure is shown in the interface while the session continues in the open tab.

## Changed files

| Area | Files |
| --- | --- |
| App shell, walking UI, settings, and presentation | `index.html`, `src/walk-experience.js`, `src/design-tokens.css`, `src/glass.css`, `src/editorial.css`, `src/midnight.css`, `src/walk.css`, `src/tree-card.css` |
| Reader and gallery | `src/tree-reader.js` |
| Session state, storage migration, undo, and route budgeting | `src/walk-session.js`, `src/walk-storage.js`, `src/walk-core.js` |
| Pedestrian graph, navigation geometry, and single GPS watch | `src/campus-routing.js`, `src/walk-navigation.js`, `src/location-tracker.js` |
| Map overlays and local style | `src/map-view.js` |
| Permanent tree IDs | `src/trees.csv` |
| Offline shell and installed app icon | `manifest.webmanifest`, `service-worker.js`, `src/icons/app-192.png`, `src/icons/app-512.png`, pinned browser files and licences in `src/vendor/` |
| Regression coverage | `tests/location-tracker.test.cjs`, `tests/walking-reliability.test.cjs` |
| Browser QA and preview | `tools/walking-reliability-qa.mjs`, `tools/maplibre-smoke.mjs`, `tools/browser-design-qa.mjs`, `tools/change-walk-qa.mjs`, `tools/crowded-stops-qa.mjs`, `tools/editorial-qa.mjs`, `tools/glass-qa.mjs`, `tools/plant-detail-qa.mjs`, `tools/progressive-tools-qa.mjs`, `tools/refinement-qa.mjs`, `tools/viewport-qa.mjs`, `tools/cdp-client.mjs`, `tools/preview.py` |

## Latest interface refinements

- The navigation tabs have wider spacing, and the sheet uses one visible drag handle with an accessible resize label. Tree rows in browsing and the guided walk preview open the reader and centre the tree in the unobstructed map.
- Map Tools places visited count and progress beside walk actions at comfortable widths and stacks them on narrow screens. Only Start and Resume use solid UOW red. Map appearance and perspective use flat selectors, and attribution and Advanced Settings are separated by thin rules. Opening the panel reuses the GPS watch and respects the saved location preference.
- The detail back action and GPS status sit on the reader surface. The gallery shows one cropped preview that opens the uncropped original.
- Shared design tokens set typography, line height, icon proportions, numeric figures, and spacing across planning, walking, browsing, tools, the reader, dialogs, and summaries. Navigation tabs can reflow as two rows at very narrow widths and enlarged text.
- Responsive spacing gives sections more room while keeping related controls compact. Quieter secondary actions, fewer inner dividers, and more space between paragraphs simplify the panels and reader. The count and sort share a row down to 320px at 200% text.
- Walking pace, stop time, and arrival distance use 26px visual fields at default text size with native controls at least 44px high. Smaller radii, centred chevrons and units, and single-line values carry through to the flat planning and browsing selectors.
- Map Tools uses roughly 25% wider gutters and section spacing in the existing viewport-bounded panel. Sentence-case headings, a 3px progress bar, evenly sized map selectors, and muted attribution sit on one navy surface. The panel uses a 3px backdrop blur and switches to an opaque surface when reduced transparency is requested. Walk progress and actions stack when the available width is too narrow for two columns.
- Auto-centre is enabled once for existing installs. Later changes to the preference and other saved settings are retained. Below the desktop breakpoint, the tree count, Nearest label, and Nearby radius share a row. The origin remains available to screen readers when space is tight. Tree stop numbers and distance metadata use smaller, muted text, and the drag handle uses 24px of layout height with a 44px central grab area.
- The mobile tree reader puts scientific name and family under the common name, shades the identifying features section, and uses a native Learn more disclosure. Shared walk and visit controls form an equal-width pair above the map and Previous/Next toolbar. The pair moves into the scrollable content on short screens. The desktop reader retains its tabs and action placement, and the selected resource view and focus carry across a resize.
- The tree reader now groups Previous and Next beside GPS and uses a soft blue title. Removing the map button frees a row in the reader. Walk Progress uses slightly wider row spacing.
- The desktop tree reader is roughly 470–527px wide and stops at its content height when space allows. Short viewports scroll the gallery and information between the fixed navigation row and a shared Walk, Mark visited and Share footer. Share uses a link to the selected tree. The navy gloss respects reduced-transparency settings.
- The mobile reader shares the Walk, Mark visited and Share row, and the walk action uses the Footprints icon on both desktop and mobile. Very narrow layouts keep accessible icon controls on one line.
- Map Tools uses quieter estimates, more space around progress, and one divider below Walk route. Campus Paths uses a sage accent in settings and on the map. The Walking pace control was removed, and existing saved pace values still inform estimates. On desktop, the secondary-action divider has equal visual spacing and the Trees back button has a larger label and a subtle contrasting surface.
- Change Walk has one row for choosing a walk and returning to the start. It uses a reliable campus GPS fix when available and the campus starting tree as a fallback. Arrival is fixed at 30m. Advanced Settings has consistent icon colouring, a stronger Campus Paths accent, and a control to clear downloaded photos while retaining the offline map, previews and saved progress.
- The mobile sheet defaults to 55% of the visual viewport and can expand to 65%. The map container and native canvas resize along the same edge as the sheet. The camera accounts for safe areas and floating controls, and a sheet drag preserves its centre and zoom.
- The shared Tree Walk header uses a white Montserrat title, letter-spaced campus line, and UOW red underline. Finish walk stays available at Peek and uses a confirmation to preserve visits when ending early. Single-tree completion returns to Explore with undo. The multi-tree summary shows nonzero visit, distance, and duration figures, plus Continue exploring, New walk, and visit undo.
- The Tree Walk and Welcome headers share the Janet Cosh Herbarium mark, traced from the supplied transparent PNG into a local, offline-cached SVG.
- The focused tree name uses the protected translucent navy pill documented in AGENTS.MD. Its visible edge stays 5px from the white outline of the native red marker. The label flips sides or shortens to fit around nearby map controls while keeping the marker at its geographic coordinate.

## Verification

- The original unit suite passed 31 tests before the changes. The unit suite now passes 44 tests, including startup GPS and deferred compass permission, virtual snaps, graph components, return budgets, fix validation, rerouting, suspension, migration, completion rules, and undo.
- Node syntax checks covered app scripts, inline scripts, the service worker, and the browser QA scripts. The web manifest parsed and the Python preview script passed its syntax check.
- The new Chromium reliability suite passed location denial, first reliable fix after weak GPS, background recovery, pause and resume, visit and skip undo, selection and reader restoration, the radius filter, and eight desktop-emulated layouts through 200% text.
- The startup browser check covers denied and granted location, the saved GPS switch, and reuse of one watch when opening Map Tools. The progressive tools check covers side-by-side and stacked layouts, live progress, and keyboard settings.
- With the service worker controlling the page, Chromium then passed a disconnected reload and drew the local MapLibre paths and all 49 trees. It restored the itinerary and discoveries and completed a detour, an early finish, and a return journey followed by undo.
- The updated walk flow passed Chromium checks for Finish in Peek, confirmation and cancellation, single-tree completion and undo, skipped-stop pause and resume, multi-tree optional returns, and visit undo after completion. Header and control layouts passed desktop-emulated checks through 200% text, and the eucalyptus illustration was available offline.
- The MapLibre smoke suite passed all three online basemaps, native tree and cluster interactions, emulated GPS, compass fallback, all route choices, 59 fluid layouts, actual WebGL context loss and recovery, and browsing with WebGL disabled.
- The Midnight, route occlusion, popover, UI audit, editorial, viewport, refinement, progressive tools, adaptive map, glass, marker statistics, and Change Walk browser suites passed. The checks covered keyboard navigation, 2D and 3D overlays, visible attribution, resize and zoom, reduced transparency, contrast, and retained progress.
- The Plant Detail suite passed checks for transparent gallery wrappers and fallbacks across Dark, Light, and Aerial, including rounded photo crops, uncropped originals, lightbox gestures, and preserved walking state. Reader controls remained reachable in short landscape at 200% text.
- The Browser Design suite passed the Guided Walk and Explore Trees labels, visible icons, single count and sort row, nearby radius controls, keyboard focus, native selection, and 44px touch targets across 14 viewport and text-size combinations.
- The spacing update passed all 43 unit tests and Chromium checks for Map Tools, the tree browser and reader, Change Walk, Welcome Markdown, guidance, surface contrast, and map viewport layout. The browser checks included portrait and landscape layouts and 200% text.
- Compact selector checks measured the visual height, touch target, option text widths, and chevron alignment from 320px to desktop at up to 200% text. Native keyboard selection updated walking pace and retained it after a reload.
- Map Tools browser checks covered single-line actions, equal map selector widths, live progress, saved settings, keyboard access, dismissal, attribution, and map centring through 200% text. Muted headings measured at least 8.40:1 on a white backdrop across Dark, Light, and Aerial, and reduced transparency restored the opaque panel.
- The compact browser checks verified Nearby alignment and readable radius values through 200% text, auto-centre migration and later opt-out after reload, and touch dragging from Peek. All 43 unit tests passed. Chromium also passed the Map Tools, viewport, walking session, and disconnected reload checks.
- The mobile reader passed action layout, 44px targets, tabs and disclosure keyboard operation, and responsive focus checks at up to 200% text. Chromium also verified the original-image viewer, visit and undo, offline detours, and session restoration. All 43 unit tests passed.
- The map split passed live Chromium touch tests for the 55% default, 65% expanded position, safe-area insets, matching canvas and container dimensions, and preserved camera centre, zoom, and selection. The header arrows kept the current walk and sheet state during keyboard and pointer navigation. The active header fit at 320px and 200% text, with 44px touch targets.
- The Crowded Stops suite passed exact native query IDs once annotations settled, including a 2.69 metre tree pair across phone, tablet, and desktop at zoom 15–19. It also passed native callout selection, stable stop numbers, 3D style changes, and graphics recovery.

## Field verification still required

- Walk the routes on campus and check actual tree approaches, gates, temporary closures, crossings, and the indicated campus extent against ground conditions. The OpenStreetMap paths and supplied tree locations are the basis of these estimates.
- Test on physical iOS and Android devices with the screen locked, under tree cover, in sunlight, and with poor reception. Verify permission behaviour, compass calibration, GPS drift, battery use, touch handling, and installed PWA behaviour.
- An initial connected visit is required to install offline content. Storage or cache eviction by the browser can remove offline assets. The offline map draws local paths and trees. Provider imagery and vector buildings require connectivity.
