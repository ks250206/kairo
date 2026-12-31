import {simulate} from '../docs/engine.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const run = file => {
  const result = simulate(readFileSync('circuits/'+file+'.cir', 'utf8'), false);
  assert.equal(result.tag,'Ok',String(result.value).slice(0,120));
  return result.value.split('\n').slice(1).map(s=>s.split(',').map(Number));
};
assert.ok(Math.abs(run('divider')[0][1]-10/3)<1e-10);
assert.ok(Math.abs(run('harmonics')[1][2]-5)<1e-8);
assert.ok(Math.abs(run('advanced/transformer')[0][11]-0.494996)<1e-6);
assert.equal(run('tolerance').length,6);
assert.equal(run('noise').length,41);
assert.equal(simulate('R1 x 0 -1',false).tag,'Err');
console.log('Shiki browser engine OK');
