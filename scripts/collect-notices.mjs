import {execSync} from 'node:child_process';
import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const directories = execSync('npm ls --omit=dev --all --parseable', {encoding: 'utf8'}).trim().split(/\r?\n/).slice(1);
const notices = ['ODD MACHINES — THIRD-PARTY CREDITS', 'Original notices, followed by installed production-package licenses.\n', readFileSync('THIRD_PARTY_NOTICES.md', 'utf8')];
for (const directory of [...new Set(directories)].sort()) {
  const manifest = join(directory, 'package.json');
  if (!existsSync(manifest)) continue;
  const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
  notices.push(`\n${'='.repeat(72)}\n${pkg.name} ${pkg.version} — ${typeof pkg.license === 'string' ? pkg.license : 'see package license'}\n`);
  for (const file of readdirSync(directory).filter(name => /^(licen[sc]e|copying|notice)(\.|$)/i.test(name))) notices.push(readFileSync(join(directory, file), 'utf8'));
}
writeFileSync('dist/credits.txt', notices.join('\n'), 'utf8');
console.log('Production dependency notices copied to dist/credits.txt');
