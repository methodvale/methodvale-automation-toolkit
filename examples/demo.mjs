import {deduplicateLeads} from '../src/leads.mjs';
import {safeRows} from '../src/sheets.mjs';
import {runBatch} from '../src/workflow.mjs';
const {accepted,rejected}=deduplicateLeads([{email:'demo@example.com',name:'Demo'},{email:'demo@EXAMPLE.COM',name:'Duplicate'}]);
const rows=safeRows(accepted.map(x=>[x.email,x.name]));
console.log({rows,rejected,results:await runBatch(rows,async row=>console.log(row))});
