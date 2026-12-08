import {cpSync} from 'node:fs';
import {defineConfig} from 'vite';

export default defineConfig({
  esbuild: {jsx: 'automatic'},
  plugins: [{
    name: 'copy-game-assets',
    closeBundle() {
      cpSync('assets', 'dist/assets', {recursive: true});
    },
  }],
});
