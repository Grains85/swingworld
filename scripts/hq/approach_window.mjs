// Fixed elapsed-time windows from the first approach signal. Never discard
// the rest of the run or infer a pass from this diagnostic.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

export function approachWindow({events, rows}) {
  assert.equal(events.at(-1), 'done');
  assert.ok(events.includes('key autumn-ridge/1/summer/day/yellow'));
  assert.ok(events.includes('start-approach0'));
  const all = rows.continuous, part = rows.approach0;
  assert.ok(part.length && all.length >= part.length);
  assert.ok(all.every(([ms,gpu,focus]) => Number.isFinite(ms) && ms > 0 &&
    Number.isFinite(gpu) && gpu >= 0 && focus === 1), 'Invalid or unfocused continuous run');
  const same = (a,b) => a.length === b.length && a.every((v,i) => v === b[i]);
  assert.ok(all.some((row,i) => i + part.length <= all.length && same(row, part[0]) &&
    part.every((v,k) => same(v, all[i+k]))), 'Approach missing from continuous run');
  const bucket = () => ({frames:0, late:0, gpuOver:0});
  const result = {before:bucket(), seconds2to5:bucket(), after:bucket(), continuous:bucket()};
  function add(b, [ms,gpu]) {
    b.frames++;
    if (ms > 1000/60) b.late++;
    if (gpu > 1000/60) b.gpuOver++;
  }
  let elapsed = 0;
  for (const row of part) {
    add(elapsed < 2000 ? result.before : elapsed < 5000 ? result.seconds2to5 : result.after, row);
    elapsed += row[0];
  }
  assert.ok(elapsed >= 5000, 'Truncated approach');
  for (const row of all) add(result.continuous, row);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assert.ok(process.argv.length > 2, 'Pass motion.json paths');
  for (const file of process.argv.slice(2)) {
    console.log(JSON.stringify({file,...approachWindow(JSON.parse(readFileSync(file, 'utf8')))}));
  }
}
