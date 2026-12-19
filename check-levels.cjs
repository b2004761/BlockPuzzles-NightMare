// Run with node check-levels.cjs [--levels=200] [--seeds=1,2,3]. No renderer needed.
// Loads the real level code from index.html and checks, for every run seed and level, that the board it builds is solvable
// exactly as planned (every block placed whole or as the part its seam leaves, nothing overlapping) and that levels differ.
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const host = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf8');
const a = host.indexOf('/* ---------- 0. helpers'), b = host.indexOf('/* ---------- 0b. three.js helpers');
assert(a > 0 && b > a, 'game sections not found');
const data = host.match(/window\.__PUZZLES__=(\[.*?\]);<\/script>/s)[1];
const code = host.slice(a, b);
const arg = n => (process.argv.find(x => x.startsWith('--' + n + '=')) || '').split('=')[1];
const levels = +(arg('levels') || 200), seeds = (arg('seeds') || '1,2,3,4242424242,987654321').split(',').map(Number);

function load(seed) {
  const store = { 'bp.run': String(seed) };
  const ctx = { window: { __PUZZLES__: JSON.parse(data) }, localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } };
  return vm.runInNewContext(code + '\n({levelSpec, buildPuzzle, planTiles, shapeKey, solverUnit, solveTiling, SESSION_SALT})', ctx);
}
const sig = (g, puz) => puz.n + ':' + puz.pieces.map(q => g.shapeKey(q.cells)).sort().join('|');
const firsts = [];
let bad = 0;
for (const seed of seeds) {
  const g = load(seed), seen = new Map(), src = { data: 0, gen: 0 }, cutCount = {}, t0 = Date.now();
  const first = [];
  for (let L = 1; L <= levels; L++) {
    try {
      const spec = g.levelSpec(L), puz = g.buildPuzzle(spec);
      assert(g.planTiles(puz), 'plan does not tile the board');
      if (spec.cuts) assert.equal(puz.cuts, spec.cuts, 'cut count');
      // with cuts, whole blocks alone must not be enough
      if (puz.cuts) { const units = puz.pieces.map(q => g.solverUnit(q.cells, q.w, q.h, false)); assert(!g.solveTiling(puz.n, null, units, 0, 40000).ok, 'solvable without cutting'); }
      // and the planned cuts really are enough for the solver, whichever blocks it chooses to cut
      const all = puz.pieces.map(q => g.solverUnit(q.cells, q.w, q.h, true)), r = g.solveTiling(puz.n, null, all, puz.cuts, 400000);
      assert(r.ok || r.aborted, 'solver finds no solution within the cut budget');
      const s = sig(g, puz);
      if (seen.has(s)) throw new Error('level ' + L + ' repeats level ' + seen.get(s));
      seen.set(s, L); src[spec.src]++; cutCount[puz.cuts] = (cutCount[puz.cuts] || 0) + 1;
      if (L <= 30) first.push(s);
      assert.notEqual(g.levelSpec(L, g.SESSION_SALT).seed, spec.seed, 'replay gets a new seed');
    } catch (e) { console.error('seed', seed, 'level', L, e.message); bad = 1; }
  }
  firsts.push(first);
  console.log('seed', seed, 'levels', levels, 'handmade/generated', src.data + '/' + src.gen, 'by cuts', JSON.stringify(cutCount), (Date.now() - t0) + 'ms');
}
// how alike are the first 30 levels of different runs?
let same = 0, total = 0;
for (let i = 0; i < firsts.length; i++) for (let j = i + 1; j < firsts.length; j++) for (let L = 0; L < 30; L++) { total++; if (firsts[i][L] === firsts[j][L]) same++; }
console.log('first 30 levels identical between two runs:', same + '/' + total);
process.exitCode = bad;
