function restoredDecisionIds(db) {
  try {const ids=JSON.parse(settingOf(db,'恢复时决定编号')||'[]');return Array.isArray(ids)?ids:[];}
  catch (_) {return formalRows(db,'reviews').map(row=>row.id);}
}
function runBusinessUI(staged, message) {
  try {BusinessCommands.execute(staged);render();toast(message);return true;}
  catch(e){toast(e.message);return false;}
}
function referenceField(c,val,pid,t,id) {
  if (['candidateEvaluationId','currentReleaseId'].includes(c.k)) return '<input id="'+id+'" name="'+c.k+'" readonly value="'+esc(val)+'">';
  const lists={
    evaluationId:()=>DB.evaluations.filter(x=>!pid||x.projectId===pid).map(x=>[x.id,projName(x.projectId)+' · '+(x.version||'版本待确认')+' · '+x.valueType]),
    checkpointId:()=>DB.checkpoints.filter(x=>!pid||x.projectId===pid).map(x=>[x.id,x.item+' · '+x.name]),
    batchId:()=>DB.batches.filter(x=>!pid||x.projectId===pid).map(x=>[x.id,x.name]),
    appId:()=>DB.apps.filter(x=>!pid||x.projectId===pid).map(x=>[x.id,x.name]),
    legacyAppId:()=>DB.apps.filter(x=>!pid||x.projectId===pid).map(x=>[x.id,x.name]),
    releaseId:()=>DB.releases.filter(x=>!pid||DB.apps.some(a=>a.id===x.appId&&a.projectId===pid)).map(x=>[x.id,(DB.apps.find(a=>a.id===x.appId)?.name||'')+' · '+x.version+' · '+x.releaseDate]),
    decisionId:()=>formalRows(DB,'reviews').filter(x=>!pid||x.projectId===pid).map(x=>[x.id,(x.version||'')+' · '+(x.decision||'')+' · '+(x.date||'')])
  };
  const rows=lists[c.k]?.()||[];
  return '<select id="'+id+'" name="'+c.k+'"><option value="">请选择</option>'+
    rows.map(([key,label])=>'<option value="'+esc(key)+'"'+(key===val?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select>';
}
function viewRegistered(table,row) {
  const fields=SCHEMA[table].cols.filter(c=>!blank(row[c.k]));
  showModal('<h3 id="modal-title">'+esc(SCHEMA[table].title)+' · 人工登记</h3>'+
    '<dl class="record-detail">'+fields.map(c=>'<div><dt>'+esc(c.l)+'</dt><dd>'+cellText(c,row[c.k])+'</dd></div>').join('')+'</dl>'+
    '<div class="mact">'+actionButton(table==='acceptance'?'追加复测或更正':'追加更正或撤销','append-history','data-t="'+table+'" data-id="'+esc(row.id)+'"','pri')+actionButton('关闭','close')+'</div>');
}
function formDefaults(t,pid,details={}) {
  const p=DB.projects.find(row=>row.id===pid), e=evaluationFor(DB,p);
  if(t==='evaluations')return {version:p?.version||'',projectVersion:p?.version||'',scope:p?.scope||'',valueType:'待确认',...details};
  if(t==='reviews'||t==='acceptance')return {version:e?.version||'',evaluationId:e?.id||'',...(t==='reviews'?{scope:e?.scope||p?.scope||'',releaseId:DB.releases.find(r=>r.evaluationId===e?.id)?.id||''}:{}),...details};
  return details;
}
function evaluationPanel(p) {
  const evaluations=DB.evaluations.filter(e=>e.projectId===p.id),selected=ui.viewEvaluations?.[p.id], current=evaluations.find(e=>e.id===selected)||evaluationFor(DB,p)||evaluations[0]||null;
  const tools=actionButton('新增版本评估','add','data-t="evaluations" data-pid="'+esc(p.id)+'"','pri')+
    (current?actionButton('编辑所选评估','edit','data-t="evaluations" data-id="'+esc(current.id)+'"')+
    actionButton('设为候选评估','use-evaluation','data-id="'+esc(current.id)+'"'): '');
  const assessment=current?gate(DB,p.id,current.batchId,setting('报告截至日'),true,current.id):null;
  return '<section class="card ledger-section"><div class="tools"><h3>版本评估</h3>'+tools+'</div>'+
    (current?'<label for="view-evaluation">查看评估</label><select id="view-evaluation" data-change="view-evaluation" data-project="'+esc(p.id)+'">'+
      evaluations.map(e=>'<option value="'+esc(e.id)+'"'+(e.id===current.id?' selected':'')+'>'+esc((e.version||'版本待确认')+' · '+e.valueType+(e.id===p.candidateEvaluationId?' · 候选':''))+'</option>').join('')+'</select>'+
      '<p>候选评估 '+esc(evaluationFor(DB,p)?.version||'待选择')+' · 所选评估 '+esc(assessment.result)+'</p><p class="muted">'+esc(assessment.reasons.join('；'))+'</p>'+
      (current.valueType==='效率'?'<details><summary>效率计算</summary><div class="trace">'+esc(assessment.calc.trace)+'</div></details>':
      actionButton('新增指标','new-metric','data-id="'+esc(current.id)+'"')+table('evaluationMetrics',DB.evaluationMetrics.filter(m=>m.evaluationId===current.id),['evaluationId'])):
      '<p>登记适用版本、范围和价值类型。</p>')+'</section>';
}
function releaseStatus(app,r) {
  if(!r)return '当前使用发布待核验'+(app.version?'；旧版 '+app.version:'');
  const p=DB.projects.find(p=>p.id===app.projectId), e=DB.evaluations.find(e=>e.id===r.evaluationId);
  const b=DB.batches.find(b=>b.id===e?.batchId), d=e?decisionState(DB,p,b,e,r):{label:'评估待核验'};
  return r.version+' · '+d.label+(releaseConflict(DB,r)?' · 文件hash冲突':'');
}
function safeReference(value,label) {
  try {
    const url=new URL(value);
    if(['https:','http:','file:'].includes(url.protocol))return '<a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';
  } catch (_) {}
  return value?'<span>'+esc(value)+'</span>':'';
}
function appPublication(app) {
  const rows=DB.releases.filter(r=>r.appId===app.id);
  const current=currentReleaseFor(DB,app);
  const summaries=DB.usageSummaries.filter(r=>r.appId===app.id);
  return '<section class="card ledger-section"><div class="tools"><h3>'+esc(app.name)+'</h3>'+badge(app.status||'待确认')+
    actionButton('编辑应用','edit','data-t="apps" data-id="'+esc(app.id)+'"')+
    actionButton('登记发布','new-release','data-id="'+esc(app.id)+'"','pri')+'</div>'+
    '<p>当前使用发布 '+esc(releaseStatus(app,current))+'</p><p>项目 '+esc(projName(app.projectId))+
    ' · 维护 '+esc(app.owner||'待确认')+' · SOP复审 '+esc(app.reviewDate||'未排期')+'</p>'+
    (app.entry?'<p>'+safeReference(app.entry,'打开使用入口')+'</p>':'')+
    '<h4>发布记录</h4>'+(rows.length?rows.map(r=>'<article class="release-row"><div><strong>'+esc(r.version)+'</strong> '+esc(r.releaseDate)+
      (current?.id===r.id?badge('当前使用'):'')+(releaseConflict(DB,r)?badge('同版本文件hash冲突'):'')+
      '<p>'+esc(r.summary||'变更摘要待补充')+'</p><small>文件SHA-256 '+esc(r.sha256||'未知')+' · 测试引用 '+esc(r.testEvidence||'待核验')+
      ' · 决定 '+esc(r.decisionId||'待核验')+'</small>'+(r.artifact?'<p>'+safeReference(r.artifact,'查看制品引用')+'</p>':'')+'</div><div class="tools">'+
      actionButton('查看或编辑','edit','data-t="releases" data-id="'+esc(r.id)+'"')+
      (current?.id!==r.id?actionButton('登记为当前使用','use-release','data-id="'+esc(r.id)+'"'):'')+'</div></article>').join(''):'<p>暂无发布记录</p>')+
    '<details><summary>使用情况 · '+(summaries.length?'来源限定摘要':'未接入')+'</summary>'+
    (summaries.length?table('usageSummaries',summaries,['appId']):'<p>使用量未知。可导入注明期间与来源的本地摘要。</p>')+
    actionButton('导入本地使用摘要','import-usage')+'</details></section>';
}
function applicationsPage() {
  return head('应用台账与发布','当前使用发布由人工登记。SOP复审和运行责任独立于项目归档。')+
    '<div class="tools">'+actionButton('新增应用','add','data-t="apps"','pri')+'</div>'+
    (DB.apps.map(appPublication).join('')||'<p class="card empty">暂无应用登记</p>');
}
function editRules(pid) {
  const p=DB.projects.find(p=>p.id===pid),e=evaluationFor(DB,p);
  openForm('evaluations',e,pid,{defaults:formDefaults('evaluations',pid)});
}
function switchEvaluation(id) {
  const e=DB.evaluations.find(x=>x.id===id);
  if(!e||!confirm('采用 '+(e.version||'待核验版本')+' 作为项目候选评估？'))return;
  const staged=clone(DB);staged.projects.find(p=>p.id===e.projectId).candidateEvaluationId=id;
  runBusinessUI(staged,'候选评估已更新');
}
function switchRelease(id) {
  const r=DB.releases.find(x=>x.id===id);
  if(!r||!DateService.fact(r.releaseDate)||releaseConflict(DB,r)){toast('发布事实或同版本文件冲突待核验');return;}
  if(!confirm('将 '+r.version+' 登记为当前使用发布？'))return;
  const staged=clone(DB);staged.apps.find(a=>a.id===r.appId).currentReleaseId=id;
  runBusinessUI(staged,'当前使用发布已登记');
}
root.addEventListener('click',event=>{
  const button=event.target.closest('[data-act]');if(!button)return;
  const {act,id}=button.dataset;
  if(act==='use-evaluation')switchEvaluation(id);
  else if(act==='use-release')switchRelease(id);
  else if(act==='new-metric')openForm('evaluationMetrics',null,'',{defaults:{evaluationId:id}});
  else if(act==='new-release'){
    const app=DB.apps.find(a=>a.id===id);
    if(app)openForm('releases',null,app.projectId,{defaults:{appId:app.id,version:app.version||''}});
  }else if(act==='backup-full')exportFullBackup();
  else if(act==='restore-full')document.getElementById('backup-input').click();
  else if(act==='import-usage')document.getElementById('usage-input').click();
});
document.getElementById('modal').addEventListener('click',event=>{
  const b=event.target.closest('[data-act="append-history"]');if(!b)return;
  const {t,id}=b.dataset,row=DB[t].find(r=>r.id===id);
  if(!row)return;
  const defaults=Object.fromEntries(['projectId','version','scope','checkpointId','evaluationId','releaseId','item','check'].filter(k=>row[k]!==undefined).map(k=>[k,row[k]]));
  defaults.supersedesId=id;
  closeModal();openForm(t,null,row.projectId,{defaults});
});
root.addEventListener('change',event=>{
  const el=event.target;
  if(el.dataset.change==='view-evaluation'){
    (ui.viewEvaluations||={})[el.dataset.project]=el.value;render();
    pageEl.querySelector('#view-evaluation')?.focus();
  }
});
for(const [id,handler] of [['backup-input',restoreFullBackup],['usage-input',importUsageSummary]]) {
  document.getElementById(id).addEventListener('change',event=>{
    const file=event.target.files[0];event.target.value='';if(file)handler(file);
  });
}
PAGES.apps=applicationsPage;

