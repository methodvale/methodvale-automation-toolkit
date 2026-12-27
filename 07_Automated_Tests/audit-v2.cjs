const assert=require('assert'); const path=require('path'); const {createProductSandbox}=require('../06_Shared_Engineering/runtime/loadGAS');
const sb=createProductSandbox([path.resolve(__dirname,'../01_Lead_Capture_Automation/src/P01_LeadCapture.gs')]); const wb=sb.SpreadsheetApp.getActiveSpreadsheet(); const cfg={tenantId:'audit-tenant',environment:'TEST',productCode:'P01',version:'1.2.0',quotaReserveFloor:15,managerEmail:'audit@example.com'}; sb.P01LeadCapture.install(wb,cfg);
let fail=0; function check(name,fn){try{fn();console.log('PASS',name)}catch(e){fail++;console.log('FAIL',name,e.message)}}
check('missing consent rejected',()=>assert.equal(sb.P01LeadCapture.captureEnquiry(wb,{submissionId:'A1',fullName:'Demo',email:'demo@example.com',message:'Test'}).ok,false));
check('non-string ID rejected',()=>assert.equal(sb.P01LeadCapture.captureEnquiry(wb,{submissionId:{},fullName:'Demo',email:'demo@example.com',message:'Test',consent:true}).ok,false));
check('reordered schema rejected',()=>{const sh=wb.insertSheet('AuditSchema');sh.appendRow(['Email','ID']);assert.throws(()=>sb.MVMigrator.migrateHeaders(wb,cfg,'AuditSchema',['ID','Email']));});
process.exitCode=fail?1:0;
