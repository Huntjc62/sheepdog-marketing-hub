// Builds the live site into dist/ for Vercel (see vercel.json). No dependencies.
//
// The public website (site/: Home, Features, Pricing, About, FAQ) is served at the root,
// and the hub itself at /app. vercel.json's rewrites serve /pricing from pricing.html, /app from app.html.
//
// index.html is also the claude.ai demo, which carries every resource and course
// inside the page. The live site must not: there, content comes from Supabase and
// each member only receives what their tier unlocks. So this build empties the
// built-in content lists, adds the live settings, and fails if any step text survives.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync('site.config.json', 'utf8'));
const live = {
  url: process.env.SUPABASE_URL || cfg.supabaseUrl,
  key: process.env.SUPABASE_PUBLISHABLE_KEY || cfg.supabaseKey,
  site: (process.env.SITE_URL || cfg.siteUrl).replace(/\/$/, ''),
};
// Where the hub lives: sign-up confirmation and password reset emails link back here.
live.app = live.site + '/app';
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
// Lessons written as JSON ("st": [...] or "...","Quiz: ...") count too.
const cStart = before.indexOf('const C=['), cList = before.slice(cStart, before.indexOf('\n];', cStart));
for (const m of cList.matchAll(/"((?:[^"\\]|\\.){41,})"/g)) steps.push(m[1]);
const leaked = steps.filter((s) => html.includes(s));
if (leaked.length) throw new Error(`${leaked.length} step texts would still be in the live page, e.g. "${leaked[0].slice(0, 60)}…"`);

// Live settings and the Supabase library, loaded before the hub's own script.
const tag = '<script>';
const at = html.indexOf(tag);
if (at < 0) throw new Error('No <script> in index.html');
html = html.slice(0, at) + `<script src="vendor/supabase.js"></script>\n` + html.slice(at);
// The live settings go in <head>, with the check that sends signed-out visitors to the website:
// it runs before anything is drawn, so the sign-in screen never flashes up first. The hub itself
// decides once it knows whether this tab is signed in (see start() and liveStart() in index.html).
const headAt = html.indexOf('</head>');
if (headAt < 0) throw new Error('No </head> in index.html');
html = html.slice(0, headAt) +
  `<script>window.SHEEPDOG_LIVE=${JSON.stringify(live)};(function(h,q){if(!(h==='#join'||h==='#signin'||/access_token|error_description|type=recovery/.test(h)||/[?&]checkout=/.test(q)))document.documentElement.classList.add('lvhold')})(location.hash,location.search);</script>\n` +
  html.slice(headAt);

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/vendor', { recursive: true });
writeFileSync('dist/app.html', html);
for (const f of ['privacy.html', 'terms.html', 'cookies.html', 'legal.css']) copyFileSync(f, `dist/${f}`);
copyFileSync('vendor/supabase.js', 'dist/vendor/supabase.js');

// ---- the public website ----
const part = (f) => readFileSync(`site/${f}`, 'utf8');
const hub = readFileSync('index.html', 'utf8');
// The hub's own sheepdog illustration, so the website always matches it.
const artAt = hub.indexOf('<svg viewBox="0 0 640 420"');
if (artAt < 0) throw new Error('Could not find the sheepdog illustration in index.html');
const art = hub.slice(artAt, hub.indexOf('</svg>', artAt) + 6);
const head = `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#2a2c7a">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;700;800&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/site.css">
<meta property="og:type" content="website">
<meta property="og:site_name" content="The Sheepdog Marketing Hub">
<meta property="og:locale" content="en_GB">
<meta property="og:image" content="${live.site}/img/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">`;
const pages = readdirSync('site').filter((f) => f.endsWith('.html') && !f.startsWith('_'));
const urls = [];
for (const f of pages) {
  const out = part(f)
    .replace('<!--@head-->', head)
    .replace('<!--@header-->', part('_header.html'))
    .replace('<!--@footer-->', part('_footer.html'))
    .replace('<!--@art-->', art)
    .replaceAll('{{SITE}}', live.site);
  if (/<!--@|\{\{/.test(out)) throw new Error(`site/${f} has a placeholder the build doesn't know`);
  writeFileSync(`dist/${f}`, out);
  urls.push(f === 'index.html' ? '/' : '/' + f.replace(/\.html$/, ''));
}
for (const f of ['site.css', 'site.js', 'favicon.svg']) copyFileSync(`site/${f}`, `dist/${f}`);
// Files served exactly as they are, at the site's root (e.g. Google Search Console's verification file).
for (const f of readdirSync('site/static')) copyFileSync(`site/static/${f}`, `dist/${f}`);
mkdirSync('dist/img');
for (const f of readdirSync('site/img')) copyFileSync(`site/img/${f}`, `dist/img/${f}`);
const day = new Date().toISOString().slice(0, 10);
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...urls, '/privacy', '/terms', '/cookies'].map((u) => `  <url><loc>${live.site}${u === '/' ? '/' : u}</loc><lastmod>${day}</lastmod></url>`).join('\n')}
</urlset>
`);
writeFileSync('dist/robots.txt', `User-agent: *\nDisallow: /app\nSitemap: ${live.site}/sitemap.xml\n`);
console.log(`Built dist/: website (${pages.join(', ')}), hub at /app (${Math.round(html.length / 1024)} KB, ${steps.length} step texts removed), legal pages, supabase-js.`);
