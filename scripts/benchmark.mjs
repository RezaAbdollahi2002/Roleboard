// Offline and repeatable. Existing requirements mirror the browser's parsed board cache.
import { performance } from 'node:perf_hooks';
import { rank, requirements } from '../web/engine.js';
import { samples, sampleProfile } from '../web/sample.js';
const seed = samples();
const jobs = Array.from({ length: 1000 }, (_, i) => {
  const j = seed[i % seed.length];
  return { ...j, id: i, req: requirements(j) };
});
const timings = [];
let checksum = 0;
for (let pass = 0; pass < 23; pass++) {
  const start = performance.now();
  checksum = jobs.reduce((total, j) => total + rank(j, sampleProfile).score, 0);
  if (pass >= 3) timings.push(performance.now() - start);
}
timings.sort((a, b) => a - b);
const p = (f) => Number(timings[Math.ceil(timings.length * f) - 1].toFixed(1));
console.log(
  JSON.stringify(
    {
      measured: 'Ranking pre-parsed fictional jobs only',
      node: process.version,
      jobs: jobs.length,
      batches: timings.length,
      medianBatchMs: p(0.5),
      p95BatchMs: p(0.95),
      checksum,
    },
    null,
    2,
  ),
);
