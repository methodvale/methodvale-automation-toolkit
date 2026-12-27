// Sequential processing with explicit failures; no implicit retries of side effects.
export async function runBatch(items, handler) {
  const results = [];
  for (const [index,item] of items.entries()) {
    try { await handler(item); results.push({index,status:'completed'}); }
    catch { results.push({index,status:'failed'}); }
  }
  return results;
}
