import { processLeads } from './process-leads.mjs';

const records = [
  {},
  { email: 'demo@example.com', name: 'Demo' },
  { email: 'demo@EXAMPLE.COM', name: 'Duplicate' }
];

console.log(await processLeads(records, row => console.log(row)));
