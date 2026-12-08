# Auto Machines

A React and TypeScript physics construction game imported from the owner's project archive. Build vehicles from modular parts, run courses, and experiment in the workshop. The imported in-game branding currently says **Odd Machines**.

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

This repository is a starting point, not a declaration of eligibility. The source currently has no Netlify Server or Agent Runners integration and no clear holiday framing. Recommended next feature: a holiday delivery challenge with shared sessions or challenge results powered by Netlify Server, so the primitive supports actual gameplay. Then deploy, verify gameplay and primitive use, and prepare submission evidence.

Confirm the original creation date, contributor eligibility, and rights to code, artwork and music. The archive includes third-party notices, which are retained; its existence does not establish permission for every asset. No project license was added on the owner's behalf.

See the [official contest rules](https://www.netlify.com/unwrapped/rules/) and [submission form](https://www.netlify.com/unwrapped/submit/). Checked December 7, 2026. The form's indexed content includes both entry fields and a closed message, so actual acceptance needs confirmation in the signed-in submission UI.
