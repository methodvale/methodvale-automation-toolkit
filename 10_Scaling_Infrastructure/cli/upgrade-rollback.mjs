// Local bundle upgrade only. Stop writers before operating. Never uploads to Google.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const read=(dir,f)=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
const write=(dir,f,o)=>fs.writeFileSync(path.join(dir,f),JSON.stringify(o,null,2),{mode:0o600});
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
function verified(dir){
 const rel=read(dir,'release.json'),cfg=read(dir,'client.config.json');
 if(rel.tenantId!==cfg.tenantId||rel.productCode!==cfg.productCode||rel.version!==cfg.version) throw Error('Identity mismatch');
 const base=path.join(dir,'apps-script'), entries=fs.readdirSync(base,{withFileTypes:true});
 if(!Array.isArray(rel.files)||rel.files.length!==entries.length||!entries.length)throw Error('Unexpected release files');
 const expected=new Set;
 for(const f of rel.files){
  if(!/^apps-script\/[A-Za-z0-9_]+\.(gs|json)$/.test(f.file)||expected.has(f.file))throw Error('Invalid manifest path');
  expected.add(f.file);const full=path.join(dir,f.file);if(!fs.lstatSync(full).isFile()||hash(full)!==f.sha256)throw Error('Checksum mismatch '+f.file);
 }
 if(entries.some(e=>!e.isFile()||!expected.has('apps-script/'+e.name)))throw Error('Unlisted source');
 return {rel,cfg};
}
function snapshot(dir,id){
 const dest=path.join(dir,'.rollback',id);
 fs.mkdirSync(dest,{recursive:true,mode:0o700});
 for(const f of ['apps-script','client.config.json','release.json'])fs.cpSync(path.join(dir,f),path.join(dest,f),{recursive:true,errorOnExist:true,force:false});
 verified(dest);return dest;
}
function replace(dir,source,rel,cfg,recovery){
 const stage=fs.mkdtempSync(path.join(dir,'.stage-'));fs.chmodSync(stage,0o700);
 try{
  fs.cpSync(path.join(source,'apps-script'),path.join(stage,'apps-script'),{recursive:true});
  write(stage,'release.json',rel);write(stage,'client.config.json',cfg);verified(stage);
  // Exact file set, including deletions. On interruption restore from the retained verified snapshot.
  fs.renameSync(path.join(dir,'apps-script'),path.join(stage,'previous'));
  try {
   fs.renameSync(path.join(stage,'apps-script'),path.join(dir,'apps-script'));
   for(const f of ['release.json','client.config.json'])fs.renameSync(path.join(stage,f),path.join(dir,f));
   verified(dir);
  }catch(e){
   fs.rmSync(path.join(dir,'apps-script'),{recursive:true,force:true});
   fs.cpSync(path.join(recovery,'apps-script'),path.join(dir,'apps-script'),{recursive:true});
   for(const f of ['release.json','client.config.json'])fs.copyFileSync(path.join(recovery,f),path.join(dir,f));
   verified(dir);throw e;
  }
 }finally{fs.rmSync(stage,{recursive:true,force:true})}
}
export function upgradeClient(clientDir,candidateDir) {
 const current=verified(clientDir),next=verified(candidateDir);
 if(current.rel.tenantId!==next.rel.tenantId||current.rel.productCode!==next.rel.productCode||current.rel.version===next.rel.version)throw Error('Candidate identity/version mismatch');
 const backupId='pre-'+crypto.randomUUID(),backup=snapshot(clientDir,backupId);
 const rel={...next.rel,previousVersion:current.rel.version,lastBackupId:backupId,upgradedAt:new Date().toISOString()};
 replace(clientDir,candidateDir,rel,{...current.cfg,version:next.rel.version},backup);
 return {ok:true,previousVersion:current.rel.version,version:next.rel.version,backupId};
}
export function rollbackClient(clientDir){
 const current=verified(clientDir),id=current.rel.lastBackupId;
 if(!/^pre-[a-f0-9-]{36}$/.test(id||''))throw Error('No valid rollback snapshot');
 const backup=path.join(clientDir,'.rollback',id),prior=verified(backup);
 if(prior.rel.tenantId!==current.rel.tenantId||prior.rel.productCode!==current.rel.productCode)throw Error('Backup identity mismatch');
 const emergency=snapshot(clientDir,'pre-'+crypto.randomUUID());
 replace(clientDir,backup,prior.rel,prior.cfg,emergency);
 return {ok:true,restoredVersion:prior.rel.version,restoredFrom:id};
}
