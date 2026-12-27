import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEmail, deduplicateLeads } from '../src/leads.mjs';
test('normalizes domain and whitespace', () => assert.equal(normalizeEmail(' User@EXAMPLE.COM '), 'User@example.com'));
test('rejects malformed input', () => { for (const v of [null, 123, '', 'a@b', 'a b@example.com']) assert.equal(normalizeEmail(v), null); });
test('deduplicates without mutating input', () => { const records = [{email:'a@EXAMPLE.COM'}, {email:'a@example.com'}, {email:'bad'}]; const result = deduplicateLeads(records); assert.equal(result.accepted.length, 1); assert.deepEqual(result.rejected, [{index:1,reason:'duplicate'},{index:2,reason:'invalid_email'}]); assert.equal(records[0].email,'a@EXAMPLE.COM'); });
