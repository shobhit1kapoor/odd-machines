import {build} from 'esbuild';

// Bundle the existing TypeScript game validator without rewriting any rules.
// A single portable ESM entry works in both Netlify Dev and Netlify Server.
await build({
  entryPoints: ['server/index.ts'],
  outfile: 'netlify/server/index.mjs',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  packages: 'external',
  sourcemap: true,
});
console.log('Netlify Server bundled: netlify/server/index.mjs');
