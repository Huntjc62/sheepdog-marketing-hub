// Builds the live site into dist/ for Vercel (see vercel.json). No dependencies.
//
// index.html is also the claude.ai demo, which carries every resource and course
// inside the page. The live site must not: there, content comes from Supabase and
// each member only receives what their tier unlocks. So this build empties the
// built-in content lists, adds the live settings, and fails if any step text survives.
import { mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync('site.config.json', 'utf8'));
const live = {
  url: process.env.SUPABASE_URL || cfg.supabaseUrl,
  key: process.env.SUPABASE_PUBLISHABLE_KEY || cfg.supabaseKey,
  site: (process.env.SITE_URL || cfg.siteUrl).replace(/\/$/, ''),
};
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(live.url) || !/^sb_publishable_/.test(live.key)) {
  throw new Error('site.config.json needs the Supabase URL and its publishable key (never a secret key)');
}

let html = readFileSync('index.html', 'utf8');

// Replace `const NAME=[ ... ];` (up to the next top-level declaration) with an empty list.
function empty(name, next) {
  const a = html.indexOf(`\nconst ${name}=[\n`);
  const b = html.indexOf(`\n];\nconst ${next}=`, a);
  if (a < 0 || b < 0) throw new Error(`Could not find the ${name} content list in index.html`);
  html = html.slice(0, a) + `\nconst ${name}=[` + html.slice(b + 1);
}
const before = html;
empty('I', 'C');
empty('C', 'SECS');

// Every step of every built-in resource and lesson must be gone from the live page.
const steps = [...before.matchAll(/st:\[((?:'(?:[^'\\]|\\.)*',?)+)\]/g)]
  .flatMap((m) => [...m[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => x[1]))
  .filter((s) => s.length > 40);
if (steps.length < 100) throw new Error(`Expected hundreds of step texts in index.html, found ${steps.length}`);
const leaked = steps.filter((s) => html.includes(s));
if (leaked.length) throw new Error(`${leaked.length} step texts would still be in the live page, e.g. "${leaked[0].slice(0, 60)}…"`);

// Live settings and the Supabase library, loaded before the hub's own script.
const tag = '<script>';
const at = html.indexOf(tag);
if (at < 0) throw new Error('No <script> in index.html');
html = html.slice(0, at) +
  `<script src="vendor/supabase.js"></script>\n<script>window.SHEEPDOG_LIVE=${JSON.stringify(live)};</script>\n` +
  html.slice(at);

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/vendor', { recursive: true });
writeFileSync('dist/index.html', html);
for (const f of ['privacy.html', 'terms.html', 'cookies.html', 'legal.css']) copyFileSync(f, `dist/${f}`);
copyFileSync('vendor/supabase.js', 'dist/vendor/supabase.js');
console.log(`Built dist/: index.html (${Math.round(html.length / 1024)} KB, ${steps.length} step texts removed), legal pages, supabase-js.`);
