# Odd Machines

A Christmas physics construction game: build a curious machine, try 23 courses across four modes, and give your creations to friends in the **Christmas Gift Workshop**.

- **Live app:** https://odd-machines.netlify.app/
- **Netlify team:** `shobhit1kapoor`
- **Track/theme:** Netlify Unwrapped Week 1 / Games
- **Featured primitive:** Netlify Server

## Play and share

1. Start Building, choose a course, and build a machine. Quick Build supplies an existing starter.
2. Open **Gifts** on the workbench and create a workshop. Copy its invitation link to another browser or friend.
3. **Wrap this machine** uploads the blueprint. Everyone in the room sees it arrive live.
4. **Unwrap machine → Load into workbench** opens the original course. The recipient's previous layout remains in Undo.
5. Start Drive and play with the original rules, controls, scoring, and physics.

No account, purchase, installation, or test credentials are needed to play. Solo building remains available if the shared service is unavailable.

## Netlify Server integration

`server/index.ts` adapts Netlify Blobs to the handler in `server/workshop.ts`. The build bundles it into the single detected entry `netlify/server/index.mjs`. Netlify Server owns room creation, blueprint validation and gift exchange, and holds Server-Sent Events connections open to deliver new machines to other players. The primitive powers a playable exchange.

The server reuses the existing import validator and canonical exporter. Conditional ETag writes prevent simultaneous gifts from overwriting each other. Idempotency keys prevent retries from duplicating gifts. Named, strongly consistent Blobs storage retains rooms across restarts and deploys. In-memory subscriptions use one small server instance that scales to zero when idle. EventSource reconnects and reloads the durable snapshot; manual refresh and polling recovery remain available.

Rooms have random 128-bit invitation codes and no public directory. Anyone with a link may read and add gifts. Each holds up to 20 gifts. Sharing accepts machines with up to 250 parts and requests up to 64 KiB. App-level IP rate limits reset with the process. These are small-workshop safeguards, not comprehensive abuse prevention. There are no edit/delete/admin endpoints.

Room links expire after 30 days. Stored blueprints may remain in the site's Blobs store until the owner removes them. The UI discloses what is shared and asks for no names, emails, or chat. Netlify may process normal hosting request data under its own policies. Site-level stores are shared across deploys; keep test rooms separate from real invitations.

## Run locally

Use Node.js 24 or newer, matching the Netlify runtime.

```sh
npm ci
npm run build
npx netlify-cli@27.23.1 dev --offline
```

Open `http://localhost:8888/`. This serves production assets with Netlify's local Server/Blobs runtime. Local Blobs are sandboxed. Rebuild after source changes. `npm run dev` or `npm run preview` alone serves the frontend; the shared API needs Netlify Dev. The CLI is kept outside application dependencies.

```sh
npm test
npm audit
npm run build
```

Tests cover all 23 starters, validation failures, conditional concurrent writes, duplicate requests, room isolation, expiry/capacity/rate limits, live subscribers, reconnect, and stream cleanup.

## Deploy and preserve the judged version

`netlify.toml` sets Node 24, the Vite output directory, and a small Netlify Server with maximum one instance. API traffic is not swallowed by an SPA wildcard rewrite. Static assets are served from the CDN.

```sh
npx netlify-cli@27.23.1 login
npx netlify-cli@27.23.1 link
npx netlify-cli@27.23.1 deploy --build
# After preview checks:
npx netlify-cli@27.23.1 deploy --build --prod
```

No secret belongs in Git. `.netlify/` and local environment files are ignored. The current project uses CLI deploys without a Git build hook, so Git pushes do not automatically replace production.

Review the [official rules](https://www.netlify.com/unwrapped/rules/) before submitting. Keep the app public/free through December 31. Avoid production updates after the Week 1 cutoff until winners are announced. The owner personally reviews eligibility, accepts the rules and submits; deployment does not submit an entry.

## Preserved game and verification

The preceding regression covered 23 maps/launches, 816 palette selections across 80 parts, 90,000 fixed physics steps across 25 scenarios, audio signal/loop controls, blueprint files/clipboard, Undo/Redo, settings, and responsive touch controls in Edge and Chrome. First Gear completed through normal driving.

Gift Workshop adds an overlay and reuses the existing import/start/commit handlers. Game inputs pause while it is open. Physics engines, level data, collision geometry, scoring, palette, serialization, audio and renderer remain unchanged against `885fb7f`. Backend tests and local/deployed browser checks supplement the earlier regression. Tests do not cover every custom build, every challenge to completion, physical devices/audio hardware, Safari, or Firefox.

Existing large-bundle and third-party directive build warnings remain. The standalone entry disables original Playground host services; local gameplay and browser saves work independently. Original notices remain in `THIRD_PARTY_NOTICES.md`; installed production-package licenses are included in the deployed `credits.txt`. Artwork prompts remain in `design/holiday-assets.json` and `design/christmas-eve-assets.json`. No application license is granted on the owner's behalf.
