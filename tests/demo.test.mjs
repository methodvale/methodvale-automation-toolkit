import test from 'node:test';
import assert from 'node:assert/strict';
import { processLeads } from '../examples/process-leads.mjs';

test('demo reports original input positions for rejected, completed and failed leads', async () => {
  const records = [
    {},
    { email: 'a@example.com', name: 'First' },
    { email: 'a@EXAMPLE.COM' },
    { email: 'b@example.com', name: 'Second' }
  ];
  const { rejected, results } = await processLeads(records, ([email]) => {
    if (email === 'b@example.com') throw new Error('synthetic failure');
  });
  assert.deepEqual(rejected, [
    { index: 0, reason: 'invalid_email' },
    { index: 2, reason: 'duplicate' }
  ]);
  assert.deepEqual(results, [
    { index: 1, status: 'completed' },
    { index: 3, status: 'failed' }
  ]);
});
