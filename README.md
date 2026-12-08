# Auto Machines

A React and TypeScript physics construction game with a quiet Christmas workshop theme. Build vehicles from modular parts, run courses, and experiment in the workshop. The original **Odd Machines** campaign, course names, objectives and gameplay are preserved.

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

The Christmas visual phase is complete: original Santa artwork, ivory/mint/rose styling, seasonal welcome copy, workshop decoration, winter background scenery, and matching menus and dialogs. All game-part art, physics, active terrain geometry, rules, progression, controls and saves are preserved. Holiday art and generation prompts are documented in [design/holiday-assets.json](design/holiday-assets.json).

This repository is not yet a complete qualifying entry: it still has no Netlify Server or Agent Runners integration. Recommended next phase: an optional shared workshop challenge room powered by Netlify Server, wrapping the existing game without modifying its physics or local controls. Design, implement and verify that feature separately, then deploy and prepare submission evidence.

## Verification of the Christmas refresh

The production build passes. Playwright with Microsoft Edge verified the welcome page, tutorial navigation, all campaign tabs, settings and reduced motion, guide/map dialogs, Quick Build, canvas part selection/rotation/placement/removal/undo, blueprint JSON validation and import/export/download, persistence after reload, keyboard driving, retry/edit, and pause/resume. Additional launch smoke checks cover Contraption Trials, Builder Challenges and a Free Play template.

Responsive touch smoke checks passed at 768×1024, 390×844, 844×390 and 320×568, in addition to desktop at 1440×1000. No page exceptions, console errors or HTTP asset failures were observed in the final run. The Browser plugin was unavailable, so validation used Playwright with the installed Edge browser. These checks do not cover every course to completion, all browsers, or physical touch devices.

A source audit against initial revision `917c6c4` confirmed that 12 protected gameplay files, 266 non-JSX App functions/handlers, gameplay configuration values and active renderer geometry are unchanged. Only the distant background and one drafting-board fill changed in the renderer. The build retains its existing large-bundle warning and informational third-party `use client` directive warnings.

Confirm the original creation date, contributor eligibility, and rights to code, artwork and music. The archive includes third-party notices, which are retained; its existence does not establish permission for every asset. No project license was added on the owner's behalf.

See the [official contest rules](https://www.netlify.com/unwrapped/rules/) and [submission form](https://www.netlify.com/unwrapped/submit/). Checked December 7, 2026. The form's indexed content includes both entry fields and a closed message, so actual acceptance needs confirmation in the signed-in submission UI.
