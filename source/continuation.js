// Browser-only working copies. One transaction commits a fixed complete snapshot
// and its active pointer. No file handle, source-file save state, or authority is restored.
const RESUME_DB='aiwb-local-continuation-v1';
const resumeWorkspace=location.href.split('#')[0].split('?')[0];
const resumeRootKey='workspace:'+resumeWorkspace;
const resumeKey=m=>'data:'+resumeWorkspace+':'+JSON.stringify([m.kind,m.datasetId]);
const resumeState={ready:false,loading:false,enabled:true,pending:0,generation:0,blocked:false,error:'',notice:'',saved:null,entries:[],active:null};
let resumeConnection=null,resumeQueue=Promise.resolve(),resumeSequence=0,resumeFormChanged=false;
function resumeOpen(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(RESUME_DB,1);
  request.onupgradeneeded=()=>request.result.createObjectStore('records',{keyPath:'key'});
  request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db)};
  request.onerror=()=>reject(request.error||new Error('本机存储不可用'));
  request.onblocked=()=>reject(new Error('本机存储正在由其他页面升级，请关闭旧页面后重开'));
 });
}
function resumeRead(key){
 return new Promise((resolve,reject)=>{const tx=resumeConnection.transaction('records','readonly'),r=tx.objectStore('records').get(key);
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);tx.onabort=()=>reject(tx.error||new Error('本机读取中断'));});
}
// Exact committed copies, scoped to dataset identity. Cached records alone are not proof of durability.
const resumeCoverage=new Map();
function resumeRemember(snapshot){
 const m=snapshot.backup.meta;
 const saved={session:snapshot.session,datasetId:m.datasetId,kind:m.kind,revision:m.revision,
  analysisRevision:snapshot.analysisRevision,at:snapshot.at,backup:snapshot.backup};
 resumeCoverage.set(analysisIdentity(m),saved);
 if(snapshot.session===session)resumeState.saved=saved;
}
function resumeBusinessSaved(){
 const s=resumeCoverage.get(analysisIdentity(meta));
 return !!s&&s.session===session&&s.revision===meta.revision;
}
function resumeCurrent(){
 const s=resumeCoverage.get(analysisIdentity(meta));
 return resumeBusinessSaved()&&s.analysisRevision===analysisRevisionOf(meta);
}
function resumeAnalysisSaved(data,kind,id,entry){
 const s=resumeCoverage.get(analysisIdentity(data));
 const saved=s?.backup.analysis[kind==='report'?'reports':'drafts'].find(r=>r.id===id);
 return !!saved&&!!entry&&analysisCanonical(saved)===analysisCanonical(entry);
}
function resumeLabel(){
 if(!resumeState.ready)return '正在读取上次工作…';
 if(resumeState.loading)return '正在打开本机工作…';
 if(resumeState.error)return '完整本机续接未确认：'+resumeState.error;
 if(!resumeState.enabled)return '本机自动续接已暂停';
 if(resumeState.pending)return '正在自动保存在本机…';
 if(resumeCurrent())return (meta.kind==='示例数据'?'示例已单独保存在本机':'已自动保存在本机')+' · '+new Date(resumeState.saved.at).toLocaleTimeString('zh-CN');
 return '提交后自动保存在本机';
}
function resumeRefresh(){
 if(cur==='analysis'&&['history','report','drafts'].includes(ui.analysis?.tab)&&!analysisActive&&!document.querySelector('#modal [role=dialog]'))render();
 renderTop();
 const status=document.getElementById('resume-status');if(status)status.textContent=resumeLabel();
 const list=document.getElementById('resume-list');if(list)list.innerHTML=resumeList();
}
function resumeFail(error){
 resumeState.error=error?.message||String(error);resumeRefresh();
}
function resumeCommit(snapshot,enabled=resumeState.enabled){
 return new Promise((resolve,reject)=>{
  const tx=resumeConnection.transaction('records','readwrite'),store=tx.objectStore('records');let failure,next;
  const request=store.get(resumeRootKey);
  request.onsuccess=()=>{
   try{
   const prior=request.result||{key:resumeRootKey,generation:0,entries:[],active:null};
   if(prior.generation!==resumeState.generation){failure=new Error('其他窗口已更新，请先下载本页完整备份，再重新打开工作台');resumeState.blocked=true;tx.abort();return;}
   next={...prior,generation:prior.generation+1,enabled};
   if(snapshot){
    const key=resumeKey(snapshot.backup.meta),m=snapshot.backup.meta;
    const entry={key,kind:m.kind,datasetId:m.datasetId,revision:m.revision,at:snapshot.at,
     label:snapshot.backup.db.projects[0]?.name||'空白数据',projects:snapshot.backup.db.projects.length};
    next.entries=[entry,...prior.entries.filter(x=>x.key!==key)];
    if(m.kind!=='示例数据')next.active=key;
    store.put({key,format:'AIWB-local-continuation',version:1,at:snapshot.at,backup:snapshot.backup});
   }
   store.put(next);
   }catch(e){failure=e;tx.abort();}
  };
  tx.oncomplete=()=>{resumeState.generation=next.generation;resumeState.entries=next.entries;resumeState.active=next.active;resolve(next)};
  tx.onerror=()=>{};
  tx.onabort=()=>reject(failure||tx.error||new Error('本机自动保存中断；上一次副本保持不变'));
 });
}
function resumeCheckpoint(){
 if(!resumeState.ready||!resumeState.enabled||resumeState.blocked)return;
 let snapshot;
 try{snapshot={backup:backupValue(DB,meta),session,analysisRevision:analysisRevisionOf(meta),at:new Date().toISOString(),sequence:++resumeSequence};}
 catch(e){resumeFail(e);return;}
 resumeState.pending++;resumeState.error='';resumeRefresh();
 resumeQueue=resumeQueue.then(async()=>{
  try{
   if(resumeState.blocked)return;
   await resumeCommit(snapshot);
   resumeRemember(snapshot);
   if(snapshot.sequence===resumeSequence&&snapshot.session===session)resumeState.error='';
  }catch(e){resumeFail(e);}
  finally{resumeState.pending--;resumeRefresh();}
 });
 return resumeQueue;
}
function resumeValidate(record){
 if(!record||record.format!=='AIWB-local-continuation'||record.version!==1||record.key!==resumeKey(record.backup?.meta||{}))throw new Error('本机续接副本结构或归属无效，原副本已保留');
 return prepareBackup(record.backup);
}
function resumeInstall(record){
 const staged=resumeValidate(record),merge=prepareAnalysisMerge(staged.meta,staged.analysis,{memoryOnly:true});
 // Continuing the same work is not a historical import or a new approval.
 installData(staged.db,staged.meta,{continuation:true,commit:merge.commit,
  warnings:['已继续上次工作。原 Excel 未自动绑定；本机副本不代替完整备份。']});
 const current=backupValue(DB,meta),parts=v=>({db:v.db,meta:v.meta,analysis:v.analysis});
 const exact=analysisCanonical(parts(current))===analysisCanonical(parts(record.backup));
 // Retain the exact disk copy even when local analysis adds newer entries.
 resumeRemember({backup:record.backup,session,analysisRevision:exact?analysisRevisionOf(meta):-1,at:record.at});
 return exact;
}
async function resumeStart(){
 const overlay=document.createElement('div');overlay.id='resume-loading';overlay.setAttribute('role','status');overlay.textContent='正在读取上次工作…';
 document.body.appendChild(overlay);root.inert=true;
 let exact=false,seeded=false;
 try{
  resumeConnection=await resumeOpen();
  const stored=await resumeRead(resumeRootKey);
  if(stored){
   if(!Number.isSafeInteger(stored.generation)||!Array.isArray(stored.entries))throw new Error('本机续接目录损坏，原副本已保留');
   Object.assign(resumeState,{generation:stored.generation,entries:stored.entries,active:stored.active,enabled:stored.enabled!==false});
   if(resumeState.enabled&&stored.active){
    const record=await resumeRead(stored.active);
    if(record?.backup?.meta?.kind==='示例数据')throw new Error('续接目标错误地指向示例，已停止自动恢复');
    exact=resumeInstall(record);
   }
  }else{
   const seed=document.getElementById('resume-seed');
   if(seed){
    const backup=JSON.parse(seed.textContent);
    if(backup.meta?.kind!=='正式数据')throw new Error('起始工作副本不是正式数据，未自动载入');
    resumeInstall({key:resumeKey(backup.meta),format:'AIWB-local-continuation',version:1,at:backup.exportedAt,backup});
    resumeCoverage.delete(analysisIdentity(backup.meta));resumeState.saved=null;seeded=true;
    resumeState.notice='虚构演练起点，不代表公司真实成果。本浏览器首次打开此文件，已载入随文件提供的起始备份（'+backup.exportedAt.slice(0,10)+'）。之后会继续本机记录；如另有更新，请恢复最新完整备份。';
   }
  }
 }catch(e){resumeState.blocked=true;resumeState.error=e.message;}
 finally{resumeState.ready=true;root.inert=false;overlay.remove();render();}
 // Refresh the atomic complete copy after any locally stored analysis merge.
 if((seeded||!exact&&resumeState.active)&&!resumeState.blocked&&resumeState.enabled)resumeCheckpoint();
}
function resumeList(){
 return resumeState.entries.map(e=>'<div class="it"><span style="flex:1">'+esc(e.kind+' · '+e.label+' · '+e.projects+' 个项目 · 修订 '+e.revision)+'<small>'+esc(e.at)+'</small></span>'+actionButton('继续','resume-open','data-key="'+esc(e.key)+'"','sm')+'</div>').join('')||'<p class="muted">开始工作后自动记录，无需另建台账。</p>';
}
function resumeSettings(){
 return '<section class="card settings-section"><h3>继续上次工作</h3><p id="resume-status" role="status">'+esc(resumeLabel())+'</p>'+
  '<p>提交修改、生成分析或草稿后自动保存。使用同一浏览器、同一 HTML 路径重开即可继续；示例单独保存，体验示例不会替换上次工作。不会自动写回 Excel。</p>'+
  '<div class="tools">'+actionButton(resumeState.enabled?'暂停自动续接':'启用自动续接','resume-toggle')+'</div>'+
  '<p class="muted">换浏览器、换电脑、移动 HTML 或清理浏览器数据前，请下载完整备份。未提交的表单内容不属于已保存记录。</p>'+
  '<details><summary>本机工作记录</summary><div id="resume-list" class="list">'+resumeList()+'</div></details></section>';
}
async function resumeContinue(key=resumeState.active){
 if(!resumeState.ready||resumeState.loading||!key||resumeState.blocked)return;
 if(!await confirmWorkProtection('切换本机工作区'))return;
 const token=workProtectionToken();
 resumeState.loading=true;root.inert=true;resumeRefresh();
 try{await resumeQueue;const record=await resumeRead(key);if(token!==workProtectionToken())throw new Error('读取期间当前数据或分析发生变化，已停止切换');resumeInstall(record);resumeCheckpoint();toast('已继续本机工作，原文件未绑定');}
 catch(e){resumeFail(e);}
 finally{resumeState.loading=false;root.inert=false;resumeRefresh();}
}
async function resumeToggle(){
 if(!resumeConnection||resumeState.blocked){toast('本机续接不可用，请先下载完整备份，再重新打开');return;}
 await resumeQueue;
 try{const on=!resumeState.enabled;await resumeCommit(null,on);resumeState.enabled=on;resumeState.error='';render();if(on)resumeCheckpoint();}
 catch(e){resumeFail(e);}
}
const workProtectionToken=()=>JSON.stringify([session,meta.revision,analysisRevision,!!analysisActive,resumeFormChanged]);
function workProtectionState({formOnly=false}={}){
 const reportsAtRisk=[],draftsAtRisk=[],otherDatasets=[],reasons=[];
 const meaningful=meta.revision>0||TABLES.some(t=>t!=='settings'&&DB[t].length);
 const businessAtRisk=!formOnly&&meaningful&&dirty()&&!resumeBusinessSaved();
 if(!formOnly){
  for(const [kind,target] of [['report',reportsAtRisk],['draft',draftsAtRisk]])
   for(const entry of localAnalyses(meta,kind))if(!analysisEntryPersisted(meta,kind,entry))target.push(entry.id);
  const others=new Map();
  for(const entry of analysisMemory.values()){
   const data=entry.data;if(analysisIdentity(data)===analysisIdentity(meta))continue;
   const kind=entry.format==='AIWB-analysis-report'?'report':'draft';
   if(analysisEntryPersisted(data,kind,entry))continue;
   const key=analysisIdentity(data),row=others.get(key)||{datasetId:data.datasetId,kind:data.kind,reports:[],drafts:[]};
   row[kind==='report'?'reports':'drafts'].push(entry.id);others.set(key,row);
  }
  otherDatasets.push(...others.values());
 }
 if(resumeFormChanged)reasons.push('表单有尚未提交的内容');
 if(!formOnly&&analysisActive)reasons.push('分析正在运行');
 if(!formOnly&&(resumeState.pending||resumeState.loading||saving))reasons.push('保存、读取或排队任务尚未完成');
 if(businessAtRisk)reasons.push('业务台账尚未确认写入原文件或完整本机副本');
 if(reportsAtRisk.length)reasons.push(reportsAtRisk.length+' 份分析尚未确认保存');
 if(draftsAtRisk.length)reasons.push(draftsAtRisk.length+' 条分析草稿尚未确认保存');
 if(otherDatasets.length)reasons.push('另有 '+otherDatasets.length+' 个数据集的分析或草稿未保存；当前完整JSON不包含其他数据集');
 return {needsProtection:reasons.length>0,reasons,pending:resumeState.pending,businessAtRisk,reportsAtRisk,draftsAtRisk,otherDatasets,
  formChanged:resumeFormChanged,analysisRunning:!!analysisActive,localSaveState:resumeLabel()};
}
let protectionPromise=null;
function confirmWorkProtection(action='切换数据',{formOnly=false}={}){
 if(protectionPromise)return protectionPromise;
 const state=workProtectionState({formOnly});if(!state.needsProtection)return Promise.resolve(true);
 const focus=document.activeElement,modal=document.getElementById('modal'),oldRoot=root.inert,oldModal=modal.inert;
 const host=document.createElement('div');host.id='work-protection';host.className='modal';host.dataset.testid='work-protection-dialog';
 host.setAttribute('role','alertdialog');host.setAttribute('aria-modal','true');host.setAttribute('aria-labelledby','protection-title');
 host.innerHTML='<div class="box"><h3 id="protection-title">'+esc(action)+'前，请保留当前工作</h3><ul>'+state.reasons.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'+ 
  '<p>完整JSON包含当前数据集已提交的台账、分析历史和未登记草稿；不包含未提交的表单，也不包含其他数据集。下载仅表示已发起，不能确认落盘。</p><div class="mact">'+
  actionButton('取消，继续当前工作','protection-cancel')+actionButton('下载当前完整JSON','protection-backup')+actionButton('明确放弃未保存内容后继续','protection-discard')+'</div><p role="status" id="protection-status"></p></div>';
 root.inert=true;modal.inert=true;document.body.appendChild(host);
 protectionPromise=new Promise(resolve=>{
  const done=ok=>{host.remove();root.inert=oldRoot;modal.inert=oldModal;protectionPromise=null;if(focus?.isConnected)focus.focus();resolve(ok);};
  host.addEventListener('click',e=>{const act=e.target.closest('[data-act]')?.dataset.act;
   if(act==='protection-cancel')done(false);
   else if(act==='protection-discard')done(true);
   else if(act==='protection-backup'){exportFullBackup();host.querySelector('#protection-status').textContent=document.getElementById('toast').textContent;}
  });
  host.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();done(false);}
   if(e.key==='Tab'){const list=[...host.querySelectorAll('button:not([disabled])')],first=list[0],last=list.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
  });
 });
 host.querySelector('[data-act=protection-cancel]').focus();return protectionPromise;
}
function withWorkProtection(action,label){
 if(!workProtectionState().needsProtection)return action();
 return confirmWorkProtection(label).then(ok=>ok?action():false);
}
function resumeNeedsWarning(){return workProtectionState().needsProtection;}
function personalSeedIsFictional(){
 const seed=document.getElementById('resume-seed');if(!seed)return false;
 try{const m=JSON.parse(seed.textContent).meta;return m.kind===meta.kind&&m.datasetId===meta.datasetId;}catch(_){return false;}
}
root.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;
 if(b.dataset.act==='resume-open')resumeContinue(b.dataset.key);else if(b.dataset.act==='resume-return')resumeContinue();
 else if(b.dataset.act==='resume-toggle')resumeToggle();});
document.getElementById('modal').addEventListener('input',()=>{resumeFormChanged=true;});
