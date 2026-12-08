# Odd Machines

A React and TypeScript physics construction game set in a colorful Christmas Eve workshop. Dark evergreen and midnight-blue backgrounds frame vivid red, gold and mint accents, Santa artwork, snowy scenery, and accurate holiday map previews. Build vehicles from modular parts, run courses, and experiment in the workshop. The original campaigns, course names, objectives and gameplay are preserved.

## Run locally

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

## Production build

```sh
npm run build
npm run preview
```

Netlify can import this repository using `netlify.toml`: build command `npm run build`, output directory `dist`. No environment variables are required for the current client-only game. Keep secrets outside Git. The build copies the original asset directory to the deployed site.

The standalone HTML entry disables the original Playground host SDK. Local gameplay and browser storage remain available; hosted Playground leaderboard/lobby services are not supplied by this repository. Host integrations remain in the imported source for reference. Existing gameplay and artwork are preserved.

## Week 1 submission readiness

The Christmas visual phase is complete: original vivid Santa artwork, dark evergreen/midnight-blue styling, festive lights and sprigs, three Christmas Eve scenery variants, snowy terrain colors, matching dialogs, and accurate map thumbnails on every course card. All 23 map previews and all 23 course launches have been checked. All game-part art, physics, active terrain geometry, rules, progression, controls and saves are preserved. The earlier art is documented in [design/holiday-assets.json](design/holiday-assets.json); the current art and its prompts are documented in [design/christmas-eve-assets.json](design/christmas-eve-assets.json).

This repository is not yet a complete qualifying entry: it still has no Netlify Server or Agent Runners integration. Recommended next phase: an optional shared workshop challenge room powered by Netlify Server, wrapping the existing game without modifying its physics or local controls. Design, implement and verify that feature separately, then deploy and prepare submission evidence.

## Verification of the Christmas refresh

The production build passes. Playwright with Microsoft Edge opened all 23 maps and launched all 23 existing Quick Build/template courses: 6 classic, 8 Contraption Trials, 8 Builder Challenges and Free Play. Every map was captured and visually reviewed. Slingshot, automaton, button and pipe labels were adjusted for readability against dark scenery.

The regression run also verified naming, welcome/tutorial navigation, all campaign tabs, settings and reduced motion, guide/map dialogs, Quick Build, canvas part selection/rotation/placement/removal/undo, blueprint JSON validation and import/export/download, persistence after reload, keyboard driving, retry/edit, and pause/resume. First Gear was completed through normal controls, including collecting all three gears and satisfying the existing upright finish requirement; the Course Complete screen rendered correctly.

Responsive touch smoke checks passed at 768×1024, 390×844, 844×390 and 320×568, in addition to desktop at 1440×1000. No page exceptions, console errors or HTTP asset failures were observed in the final run. The Browser plugin was unavailable, so validation used Playwright with the installed Edge browser. These checks do not cover every course to completion, all browsers, or physical touch devices.

A source audit against preceding revision `06f411c` confirmed that 12 protected gameplay files, 266 non-JSX App functions/handlers, gameplay configuration values, and geometry/control flow in 17 renderer functions are unchanged. The renderer changes only paint, static scenery, and background selection. The build retains its existing large-bundle warning and informational third-party `use client` directive warnings.

## Full game regression testing

The subsequent regression pass covered all 23 courses and maps, 816 palette selections across 80 unique parts, blueprint validation and round-trips, saved layouts, driving, nested dialogs, retry/edit, and settings. The physics harness ran 25 starter/template scenarios for 90,000 fixed simulation steps with finite-state checks; all 80 palette entries also passed footprint checks at four rotations. First Gear was completed through normal controls, followed by the results dialog and Next Course navigation.

Edge and Chrome passed clipboard success and denial handling, JSON download/file upload, multi-step Undo/Redo and history branching, all three Free Play templates, sandbox actions, zoom/fit, and touch joystick drag/release plus viewport rotation at 768×1024, 390×844, 844×390 and 320×568 (DPR 2). The all-course browser run recorded no runtime errors, console warnings, or failed HTTP assets.

Twenty-one audio checks verified a nonzero browser audio signal, continuous playback across a full music loop, independent music/SFX mute, game pause/resume, page visibility, host mute events, delayed music loading, and HTML audio fallback recovery after a controlled autoplay denial. These checks measure browser output; physical speakers were not audited.

This pass fixed stale build-history snapshots, music mute settings captured before slow loading, missing autoplay/visibility recovery in the HTML audio fallback, modal keyboard focus escape, arrow keys leaving blueprint text fields, the Flip button's hover contrast, and boss-map zone headings hidden by tall obstacles. An audit against `0d3f1a4` confirmed 11 protected physics/data/control/serialization files and 17 renderer functions are unchanged. The only renderer edit moves static map heading pills above obstacles. The SFX synthesizer and music loop-shaping algorithms are unchanged. Production build passes with the existing bundle-size and third-party directive warnings.

These results cover the tested paths, rather than every possible custom machine or a full completion of every challenge. Safari, Firefox and physical touch devices remain outside this pass. Netlify-specific submission work described above is still separate.

Confirm the original creation date, contributor eligibility, and rights to code, artwork and music. The archive includes third-party notices, which are retained; its existence does not establish permission for every asset. No project license was added on the owner's behalf.

See the [official contest rules](https://www.netlify.com/unwrapped/rules/) and [submission form](https://www.netlify.com/unwrapped/submit/). Checked December 7, 2026. The form's indexed content includes both entry fields and a closed message, so actual acceptance needs confirmation in the signed-in submission UI.
