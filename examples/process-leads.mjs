import { deduplicateLeads } from '../src/leads.mjs';
import { safeRows } from '../src/sheets.mjs';
import { runBatch } from '../src/workflow.mjs';

export async function processLeads(records, handler) {
  const { accepted, acceptedIndexes, rejected } = deduplicateLeads(records);
  const rows = safeRows(accepted.map(lead => [lead.email, lead.name]));
  const batch = await runBatch(rows, handler);
  const results = batch.map(({ index: batchIndex, status }) => ({
    index: acceptedIndexes[batchIndex],
    status
  }));
  return { rows, rejected, results };
}
