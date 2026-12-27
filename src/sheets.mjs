// Escape spreadsheet formula prefixes in untrusted text.
export function safeCell(value) {
  if (typeof value !== 'string') return value;
  return /^[\s\u0000-\u001f]*[=+\-@]/u.test(value) || /^[\t\r\n]/u.test(value) ? "'" + value : value;
}
export function safeRows(rows) { return rows.map(row => row.map(safeCell)); }
