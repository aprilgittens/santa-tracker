// Builds assets/world.svg from BlankMap-Equirectangular.svg.
//
// The source map draws every country as its own filled shape. The tracker
// wants a single coastline drawing, so we:
//   1. drop Antarctica (Santa doesn't deliver there, and it wastes height),
//   2. crop the map to latitudes LAT_TOP..LAT_BOTTOM,
//   3. stroke every country, then paint every country's fill on top.
//      Shared land borders are covered by the fill on both sides, so only
//      the coastline (the outer half of each stroke) survives.
//
// Run: node scripts/build-map.mjs

import { readFileSync, writeFileSync } from 'node:fs';

// Keep these in sync with MAP in app.js — they define the projection.
const LAT_TOP = 85;
const LAT_BOTTOM = -60;

const INK = '#C27A98';   // coastline
const PAPER = '#FFFAF7'; // page ground, used to knock out inland borders

const src = readFileSync(new URL('../BlankMap-Equirectangular.svg', import.meta.url), 'utf8');

// Country groups can nest sub-groups (e.g. <g id="US1">), so rather than
// matching groups we take every path and skip only Antarctica's.
const antarctica = src.match(/<g class="country ATA"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? '';
const skip = new Set([...antarctica.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]));
// The tracker wants a bold, simplified coastline (like an engraving), not
// survey detail. Each ring is culled if it's a speck, then simplified.
const MIN_AREA = 0.35;   // square degrees: drops islets and tiny lakes
const TOLERANCE = 0.12;  // degrees: Douglas–Peucker simplification

function rings(d) {
  return d.split(/Z/i).map((part) =>
    [...part.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(([, x, y]) => [+x, +y]),
  ).filter((r) => r.length > 2);
}

function area(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return Math.abs(a / 2);
}

function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0];
  const [bx, by] = pts[pts.length - 1];
  const len = Math.hypot(bx - ax, by - ay);
  let max = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i];
    const dist = len === 0
      ? Math.hypot(px - ax, py - ay)
      : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
    if (dist > max) { max = dist; idx = i; }
  }
  if (max <= tol) return [pts[0], pts[pts.length - 1]];
  return [...simplify(pts.slice(0, idx + 1), tol).slice(0, -1), ...simplify(pts.slice(idx), tol)];
}

const fmt = (n) => String(Math.round(n * 10) / 10);

function clean(d) {
  return rings(d)
    .filter((r) => area(r) >= MIN_AREA)
    .map((r) => {
      // Split the closed ring in two so the simplifier has distinct endpoints.
      const mid = Math.floor(r.length / 2);
      const pts = [...simplify(r.slice(0, mid + 1), TOLERANCE).slice(0, -1), ...simplify(r.slice(mid), TOLERANCE)];
      return pts.length > 2 ? 'M' + pts.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join('L') + 'Z' : '';
    })
    .join('');
}

const paths = [];
for (const [, d] of src.matchAll(/<path[^>]*\sd="([^"]+)"/g)) {
  if (skip.has(d)) continue;
  const out = clean(d);
  if (out) paths.push(out);
}

const top = 90 - LAT_TOP;
const height = LAT_TOP - LAT_BOTTOM;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${top} 360 ${height}" preserveAspectRatio="none">
<defs><g id="land" transform="translate(180 90) scale(1 -1)" fill-rule="evenodd">
${paths.map((d) => `<path d="${d}"/>`).join('\n')}
</g>
<!-- The paper stroke hides slivers of inland borders; keep it off the map's
     left/right edges, where it would nick coastlines that run off the map. -->
<clipPath id="inside"><rect x="0.8" y="0" width="358.4" height="180"/></clipPath></defs>
<use href="#land" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
<use href="#land" fill="${PAPER}"/>
<use href="#land" fill="none" stroke="${PAPER}" stroke-width="0.35" stroke-linejoin="round" clip-path="url(#inside)"/>
</svg>
`;

writeFileSync(new URL('../assets/world.svg', import.meta.url), svg);
console.log(`world.svg: ${paths.length} shapes, ${(svg.length / 1024).toFixed(0)} KB, viewBox 0 ${top} 360 ${height}`);
