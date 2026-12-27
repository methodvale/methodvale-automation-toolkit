import test from 'node:test';
import assert from 'node:assert/strict';
import {runBatch} from '../src/workflow.mjs';
test('isolates failures without retrying',async()=>{const calls=[]; const result=await runBatch([1,2,3],async n=>{calls.push(n);if(n===2)throw Error('synthetic');});assert.deepEqual(calls,[1,2,3]);assert.deepEqual(result.map(r=>r.status),['completed','failed','completed']);});
