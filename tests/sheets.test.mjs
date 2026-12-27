import test from 'node:test';
import assert from 'node:assert/strict';
import {safeCell,safeRows} from '../src/sheets.mjs';
test('escapes formula prefixes',()=>{for(const v of ['=1+1',' +1','-1','@SUM(A1)','\ttext']) assert.equal(safeCell(v),"'"+v);});
test('preserves ordinary values',()=>assert.deepEqual(safeRows([['hello',42,null]]),[['hello',42,null]]));
