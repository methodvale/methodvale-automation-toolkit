// Creates synthetic expected rows using the corrected mock runtime, never sends mail.
const fs=require('fs'),path=require('path'),{createProductSandbox}=require('../../06_Shared_Engineering/runtime/loadGAS'),root=path.resolve(__dirname,'../..')
const names=['','P01LeadCapture','P02MiniCRM','P03BusinessReporting','P04CustomerOnboarding','P05FollowUp'],result={}
for(let i=1;i<=5;i++){
 const dir=fs.readdirSync(root).find(d=>d.startsWith('0'+i+'_')),src=path.join(root,dir,'src'),file=fs.readdirSync(src).find(f=>f.endsWith('.gs')),s=createProductSandbox([path.join(src,file)],{activeEmail:'owner@example.com'}),w=s.SpreadsheetApp.getActiveSpreadsheet(),p=s[names[i]];
 p.install(w,{tenantId:'qa-p0'+i,environment:'TEST',clientName:'Synthetic only',managerEmail:'manager@example.com',allowedAdmins:['owner@example.com'],webhookSecret:'a'.repeat(64)});
 let r=i===1?p.captureEnquiry(w,{submissionId:'QA1',fullName:'=1+1',phone:'+12025550100',email:'demo@example.com',message:'Synthetic',consent:true}):i===2?p.createLead(w,{leadId:'QA2',contactName:'Demo',email:'demo@example.com',company:'Synthetic'}):i===3?p.addMetricRecord(w,{recordId:'QA3',date:'2026-12-26',metricType:'REVENUE',category:'Synthetic',amount:100}):i===4?p.startOnboarding(w,{projectId:'QA4',clientName:'Synthetic',contactEmail:'demo@example.com'}):p.scheduleFollowUp(w,{followUpId:'QA5',leadId:'QA1',contactEmail:'demo@example.com',scheduledDate:'2026-12-31',draftSubject:'QA',draftBody:'Synthetic'});
 if(!r.ok||s._mockState.sentEmails.length)throw Error('Fixture generation failed P0'+i)
 result['P0'+i]=Object.fromEntries(w.getSheets().map(sh=>[sh.getName(),sh.getDataRange().getValues()]))
}
console.log(JSON.stringify(result))
