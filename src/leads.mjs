// Pure functions; no network access or customer data.
export function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) return null;
  const at = email.lastIndexOf('@');
  return email.slice(0, at) + '@' + email.slice(at + 1).toLowerCase();
}
export function deduplicateLeads(records) {
  const seen = new Set();
  const accepted = [], acceptedIndexes = [], rejected = [];
  for (const [index, record] of records.entries()) {
    const email = normalizeEmail(record?.email);
    if (!email || seen.has(email)) {
      rejected.push({ index, reason: email ? 'duplicate' : 'invalid_email' });
      continue;
    }
    seen.add(email);
    accepted.push({ ...record, email });
    acceptedIndexes.push(index);
  }
  return { accepted, acceptedIndexes, rejected };
}
