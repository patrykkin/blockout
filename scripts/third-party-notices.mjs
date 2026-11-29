// Writes THIRD-PARTY-NOTICES.md: every npm package and Rust crate that ships in the app, with its licence.
// Run from the repo root after changing dependencies: `npm run notices`.
// Stops with an error when a licence does not fit FSL-1.1-MIT distribution (GPL / AGPL / LGPL only, or none stated).
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const run = (cmd, cwd) => execSync(cmd, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });

/** True when every alternative of the licence expression is a GPL-family licence, or there is no licence at all. */
const blocked = (licence) => !licence.trim() || licence.split(/\s+OR\s+|\//i).every((alt) => /\bA?L?GPL/i.test(alt));
for (const [licence, want] of [['GPL-3.0', true], ['', true], ['GPL-2.0 OR AGPL-3.0', true], ['MIT OR Apache-2.0 OR LGPL-2.1-or-later', false], ['MPL-2.0', false], ['Apache-2.0 / MIT', false]]) {
  assert.equal(blocked(licence), want, `licence check is wrong for "${licence}"`);
}

// npm: only what the app imports at run time (no dev tools), with everything those packages pull in.
const npm = new Map();
const walk = (deps) => {
  for (const [name, info] of Object.entries(deps ?? {})) {
    if (!info.version || npm.has(`${name}@${info.version}`)) continue; // no version: an optional package that is not installed
    const pkg = JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8'));
    npm.set(`${name}@${info.version}`, { name, version: info.version, licence: String(pkg.license ?? ''), url: `https://www.npmjs.com/package/${name}` });
    walk(info.dependencies);
  }
};
walk(JSON.parse(run('npm ls --omit=dev --all --json')).dependencies);

// Rust: every crate linked into the desktop app on any platform (build tools are not shipped).
const crates = new Map();
for (const line of run('cargo tree -e normal --target all --prefix none --format "{p}|{l}"', 'src-tauri').split(/\r?\n/)) {
  const m = /^(\S+) v(\S+)[^|]*\|(.*)$/.exec(line);
  if (!m || m[1] === 'blockout') continue; // the app itself
  // cargo marks a crate it has already printed with " (*)" at the end of the line.
  crates.set(`${m[1]}@${m[2]}`, { name: m[1], version: m[2], licence: m[3].replace(/\s*\(\*\)\s*$/, '').trim(), url: `https://crates.io/crates/${m[1]}/${m[2]}` });
}

const sorted = (map) => [...map.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
const bad = [...sorted(npm), ...sorted(crates)].filter((p) => blocked(p.licence));
if (bad.length) {
  console.error(`Licences that do not fit:\n${bad.map((p) => `  ${p.name} ${p.version}: ${p.licence || 'none stated'}`).join('\n')}`);
  process.exit(1);
}

const table = (rows) => ['| Package | Version | Licence |', '| --- | --- | --- |', ...rows.map((p) => `| [${p.name}](${p.url}) | ${p.version} | ${p.licence} |`)].join('\n');
writeFileSync(
  'THIRD-PARTY-NOTICES.md',
  `# Third-party notices

BLOCKOUT is licensed under FSL-1.1-MIT (see \`LICENSE\`). It ships with the software and fonts below, each under its own licence.
This file is written by \`npm run notices\` (\`scripts/third-party-notices.mjs\`); do not edit it by hand.
Each package's link leads to its source and full licence text. Where a licence offers a choice ("MIT OR Apache-2.0"), BLOCKOUT uses it under a permissive one (MIT, Apache-2.0, BSD, Zlib or similar), never a GPL-family option.

## Fonts (in \`src/ui/fonts/\`, SIL Open Font License 1.1)

| Font | Licence text |
| --- | --- |
| Anton | \`src/ui/fonts/OFL-Anton.txt\` |
| Archivo Narrow | \`src/ui/fonts/OFL-ArchivoNarrow.txt\` |
| IBM Plex Sans, IBM Plex Mono | \`src/ui/fonts/OFL-IBMPlex.txt\` |

## JavaScript packages in the app (${npm.size})

${table(sorted(npm))}

## Rust crates in the desktop app (${crates.size}, all platforms)

${table(sorted(crates))}
`,
);
console.log(`THIRD-PARTY-NOTICES.md: ${npm.size} npm packages, ${crates.size} crates.`);
