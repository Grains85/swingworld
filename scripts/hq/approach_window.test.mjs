import {test} from 'node:test';
import assert from 'node:assert/strict';
import {approachWindow} from './approach_window.mjs';

function run() {
  const part = Array.from({length: 600}, () => [10, 9, 1]);
  return {events:['key autumn-ridge/1/summer/day/yellow','start-approach0','done'],
    rows:{continuous:[[22, 14, 1],...part,[17, 18, 1]],approach0:part}};
}

test('bucket by elapsed time, keep all transitions and distinguish GPU samples', () => {
  const d=run();
  d.rows.approach0[200][0]=20;
  d.rows.approach0[201][1]=19;
  d.rows.approach0[499][0]=21;
  const r=approachWindow(d);
  assert.deepEqual(r.seconds2to5,{frames:299,late:1,gpuOver:1});
  assert.equal(r.after.late,1);
  assert.equal(r.before.late,0);
  assert.deepEqual(r.continuous,{frames:602,late:4,gpuOver:2});
});
test('reject invalid focus even outside the selected period', () => {
  const d=run();
  d.rows.continuous[0][2]=0;
  assert.throws(()=>approachWindow(d),/unfocused/);
});
test('reject a detached or incomplete phase', () => {
  const d=run();
  d.rows.approach0[3]=[8,8,1];
  assert.throws(()=>approachWindow(d),/missing/);
  const cut=run();
  cut.rows.approach0.length=300;
  assert.throws(()=>approachWindow(cut),/Truncated/);
});
