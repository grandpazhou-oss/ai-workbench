const root=document.getElementById('wb'),pageEl=document.getElementById('page');
let previousFocus=null;
const projName=id=>{const p=DB.projects.find(x=>x.id===id);return p?p.name:(id||'未关联')};
const head=(title,description)=>'<header class="ledger-heading"><h2>'+esc(title)+'</h2><p class="lead">'+esc(description)+'</p></header>';
const badge=s=>'<span class="tag '+(/不通过|阻断|逾期|整改/.test(s)?'b-bad':/待|未|未知/.test(s)?'b-warn':'b-mut')+'">'+esc(s||'未填写')+'</span>';
function toast(message){const el=document.getElementById('toast');el.textContent=message;el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.hidden=true,6500)}
function renderTop(){
 const out=document.getElementById('fileinfo'),wasOpen=out.open;
 out.innerHTML='<summary aria-label="文件状态与修订详情"><span class="file-kind">'+esc(meta.kind)+'</span>'+(personalSeedIsFictional()?'<span class="fictional-origin" data-testid="fictional-origin">虚构演练数据 · 非公司真实成果</span>':'')+'<span class="file-state '+(dirty()&&(!resumeCurrent()||fileHandle)?'dirty':'')+'">'+(saving?'保存进行中 · ':'')+(dirty()?(resumeCurrent()?(fileHandle?'原 Excel 尚未写回':'本机工作副本 · 原文件未绑定'):'存在未确认写入的修改'):'当前修订已在打开的文件中')+'</span>'+
  (lastExportRev==null?'':'<span class="file-downloaded">下载已发起 · 修订 '+lastExportRev+'</span>')+'<span class="file-name">'+esc(fileName||'未绑定源文件 · 仅导出副本')+'</span><span class="resume-line '+(resumeState.error?'resume-error':'')+'" data-testid="resume-status">'+esc(resumeLabel())+'</span></summary>'+
  '<div class="file-detail"><p><b>文件与保存详情</b></p><p>数据集 '+esc(meta.datasetId)+'<br>当前修订 '+meta.revision+'；已确认源文件修订 '+(savedRev==null?'无':savedRev)+'</p><p>'+esc(fileName||'未绑定源文件')+'；'+(fileHandle&&canWrite?'可检查冲突后写回':'仅导出副本')+'</p><p>最近下载：'+(lastExportRev==null?'无':'修订 '+lastExportRev+'（仅已发起，未确认落盘）')+'</p><p>下载不代表原文件写回；请按保存反馈核对文件。</p></div>';out.open=wasOpen;
 document.querySelectorAll('nav [data-nav]').forEach(a=>{const on=a.dataset.nav===cur||(cur==='project'&&a.dataset.nav==='progress');a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 const b=document.getElementById('themebtn');const dark=document.documentElement.getAttribute('data-theme')==='dark',label=dark?'外观 · 深色（切换浅色）':'外观 · 浅色（切换深色）';b.innerHTML=brandIcon('theme')+'<span>'+label+'</span>';b.setAttribute('aria-label',label);b.title=label;b.setAttribute('aria-pressed',String(dark));
}
function setTheme(t){document.documentElement.setAttribute('data-theme',t);try{localStorage.setItem('aiwb-theme',t)}catch(_){}renderTop()}
function actionButton(text,act,more='',cls=''){return '<button type="button" class="btn '+cls+'" data-act="'+act+'" '+more+'>'+esc(text)+'</button>'}
function showModal(inner){
 resumeFormChanged=false;
 previousFocus=document.activeElement;const m=document.getElementById('modal'),drawer=inner.includes('id="edit-form"');
 m.innerHTML='<div class="modal'+(drawer?' drawer':'')+'" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="box">'+(drawer?'<button class="btn drawer-close" type="button" data-act="close" aria-label="关闭编辑面板">×</button>':'')+inner+'</div></div>';
 root.inert=true;document.body.classList.add('dialog-open');
 const focus=m.querySelector('input:not([readonly]),select,textarea')||m.querySelector('button,[tabindex]');if(focus)focus.focus();
}
function closeModal(committed=false){
 if(resumeFormChanged&&!committed)return confirmWorkProtection('关闭表单',{formOnly:true}).then(ok=>{if(ok)closeModal(true)});
 resumeFormChanged=false;
 const m=document.getElementById('modal');if(!m.firstChild)return;m.innerHTML='';root.inert=false;document.body.classList.remove('dialog-open');
 let target=previousFocus;for(let el=target;el;el=el.parentElement)if(el.tagName==='DETAILS'&&!el.open)target=el.querySelector(':scope > summary');
 if(!target||!target.isConnected||target.offsetParent===null)target=pageEl;target.focus({preventScroll:true});previousFocus=null;
}

function showIssues(title,errors){
 lastIssues=errors;showModal('<h3 id="modal-title">'+esc(title)+'</h3><p>发现 '+errors.length+' 处问题；请修正后重新导入。以下为原工作表行号及原值。</p><div class="trace" style="max-height:45vh;overflow:auto">'+esc(errorText(errors.slice(0,100)))+'</div>'+(errors.length>100?'<p>仅显示前100项，完整清单可导出。</p>':'')+'<div class="mact">'+actionButton('导出完整错误清单','errors')+actionButton('关闭','close')+'</div>');
}
function cellText(c,v){if(c.t==='proj')return esc(projName(v));if(c.t==='batch'){const b=DB.batches.find(x=>x.id===v);return esc(b?b.name+' ('+b.id+')':v||'未登记')}
 if(c.k==='status'||c.k==='stage'||c.k==='archived')return badge(v);return esc(blank(v)?'—':v)}
function table(t,rows,hide=[]){
 const S=SCHEMA[t],cols=S.cols.filter(c=>!hide.includes(c.k));
 if(!rows.length)return '<div class="card empty">暂无记录</div>';
 return '<div class="tw ledger-table" tabindex="0" role="region" aria-label="'+esc(S.title)+'，可横向滚动查看全部字段"><table class="data-table"><thead><tr>'+cols.map(c=>'<th>'+esc(c.l)+'</th>').join('')+(t==='finance'?'<th>人工登记核验状态</th>':'')+'<th>操作</th></tr></thead><tbody>'+
  rows.map(r=>'<tr>'+cols.map(c=>'<td>'+cellText(c,r[c.k])+(t==='acceptance'&&c.k==='status'&&r.status==='通过'&&(!r.confirmer||!validDate(normDate(r.date))||!r.version||!goodEvidence(r.evidence))?' '+badge('待核验证据'):'')+(t==='acceptance'&&c.k==='status'&&r.status==='不适用'&&blank(r.naReason)?' '+badge('理由待补'):'')+(t==='pending'&&c.k==='status'&&r.status==='已确认'&&!pendingClosed(r)?' '+badge('关闭待核验'):'')+'</td>').join('')+(t==='finance'?'<td>'+badge(financeConfirmed(r)?'已登记确认（人工）':'待核验')+'</td>':'')+'<td class="ops">'+
   (t==='projects'?actionButton('项目详情','project','data-id="'+esc(r.id)+'"','sm')+' ':'')+actionButton(historyTables.includes(t)&&registered(r)?'查看登记':'编辑','edit','data-t="'+t+'" data-id="'+esc(r.id)+'"','sm')+' '+
   (t==='projects'?actionButton(r.archived==='是'?'恢复':'归档','archive','data-id="'+esc(r.id)+'"','sm'):
    historyTables.includes(t)&&registered(r)?'':actionButton('删除','delete','data-t="'+t+'" data-id="'+esc(r.id)+'"','sm del'))+'</td></tr>').join('')+'</tbody></table></div>';
}
function projectSelect(selected,empty){return (empty?'<option value="">'+esc(empty)+'</option>':'')+DB.projects.map(p=>'<option value="'+esc(p.id)+'"'+(p.id===selected?' selected':'')+'>'+esc(p.name)+(p.archived==='是'?'（已归档）':'')+'</option>').join('')}
function batchSelect(selected,pid){return '<option value="">请选择批次</option>'+DB.batches.filter(b=>!pid||b.projectId===pid).map(b=>'<option value="'+esc(b.id)+'"'+(b.id===selected?' selected':'')+'>'+esc(b.name+' / '+b.id)+'</option>').join('')}
function field(c,value,pid,t){
 const id='f_'+c.k,val=value==null?'':value;let input='';
 if(c.k==='activeBatch')input='<input id="'+id+'" name="'+c.k+'" readonly value="'+esc(val)+'">';
 else if(c.t==='proj')input='<select id="'+id+'" name="'+c.k+'">'+projectSelect(String(val),'未关联')+'</select>';
 else if(c.t==='batch')input='<select id="'+id+'" name="'+c.k+'">'+batchSelect(String(val),pid)+'</select>';
 else if(c.t==='key')input=referenceField(c,val,pid,t,id);
 else if(c.t==='sel')input='<select id="'+id+'" name="'+c.k+'"><option value="">未填写 / 待确认</option>'+c.o.map(x=>'<option'+(x===val?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select>';
 else if(c.t==='area')input='<textarea id="'+id+'" name="'+c.k+'">'+esc(val)+'</textarea>';
 else input='<input id="'+id+'" name="'+c.k+'" type="text" '+(c.t==='date'?'placeholder="YYYY-MM-DD" ':'')+(c.t==='num'?'inputmode="decimal" ':'')+(['id','basisFingerprint','activeBatch','candidateEvaluationId','currentReleaseId'].includes(c.k)?'readonly ':'')+'value="'+esc(val)+'">';
 const label=t==='params'&&['volume','maintHours'].includes(c.k)?c.l+'（历史字段，不参与当前批次计算）':t==='reviews'&&c.k==='version'?'决定适用流程版本（原列名：项目或应用版本）':c.l;
 return '<div class="'+(c.t==='area'?'full':'')+'"><label for="'+id+'">'+esc(label)+(c.req?' *':'')+'</label>'+input+'</div>';
}
function openForm(t,row,pid,options={}){
 const context=BusinessCommands.context();
 const S=SCHEMA[t],isNew=!row,r=row?clone(row):{id:t==='params'?pid:nextId(t),...(S.cols.some(c=>c.k==='projectId')?{projectId:pid||''}:{}),...formDefaults(t,pid,options.defaults)};
 if(isNew&&historyTables.includes(t))r.recordState='已登记';
 if(isNew&&t==='evaluations')r.valueType=r.valueType||'待确认';
 if(!isNew&&historyTables.includes(t)&&registered(row)){viewRegistered(t,row);return;}
 const quick=!!options.quick&&!!QUICK_FIELDS[t];
 if(isNew&&t==='timings')r.batchId=ui.batch||'';
 const project=t==='projects'?r.id:(r.projectId||pid||'');
 const legacy=['volume','maintHours','conservative','basic','nextStep'];
 const main=t==='params'?S.cols.filter(c=>!legacy.includes(c.k)):S.cols;
 const legacyFields=t==='params'?'<details open><summary>查看旧版历史参数</summary><p class="muted">业务量和增量运营工时请在测量批次中填写；此处保留的旧值不参与当前计算。</p><div class="fg">'+S.cols.filter(c=>legacy.includes(c.k)).map(c=>field(c,r[c.k],project,t)).join('')+'</div></details>':'';
 const title=quick?(isNew?'快速记需求':'快捷更新 · '+S.title):(isNew?'新增':'编辑')+S.title;
 const intro=quick?(isNew?'先记名称、痛点和部门，其他资料可后补；保存后进入现有需求池，不自动立项。':'只更新发生变化的信息；更多资料可展开。')+'保存记录后仍需写回或下载备份。':'* 为表单必填；缺少业务确认的信息保持待补充。保存到当前数据后仍需写入或备份。';
 showModal('<form id="edit-form" data-mode="'+(quick?'quick':'full')+'" novalidate><h3 id="modal-title">'+esc(title)+'</h3><p class="muted form-intro">'+esc(intro)+'</p>'+(!isNew&&quick?'<p class="quick-context">'+esc(r.name||r.item||S.title)+' <span class="muted">· '+esc(r.id)+'</span></p>':'')+(t==='reviews'?'<p class="flag">登记“批准上线”前，请先在应用台账补齐当前版本、范围、运行负责人、复审日和回退说明，避免补资料后重复评审。资料未齐时可先登记“提交评审”。</p>':'')+(quick?quickFormSections(main,r,project,t):formSections(main,r,project,t))+legacyFields+'<div class="err" id="form-error" tabindex="-1" role="alert" aria-live="assertive"></div><div class="mact">'+actionButton('取消','close')+'<button class="btn pri" type="submit">保存记录</button></div></form>');
 const form=document.getElementById('edit-form');
 const initialValues=Object.fromEntries(S.cols.map(c=>[c.k,form.elements.namedItem(c.k)?.value]));
 form.addEventListener('submit',e=>{e.preventDefault();const o=clone(r),problems=[];form.querySelectorAll('[aria-invalid]').forEach(x=>x.removeAttribute('aria-invalid'));
  S.cols.forEach(c=>{const el=form.elements.namedItem(c.k);if(!el)return;let v=el.value.trim();if(c.req&&!v&&!(t==='reviews'&&c.k==='date'&&form.elements.recordState.value==='草稿')){problems.push('「'+c.l+'」不能为空');el.setAttribute('aria-invalid','true')}
   if(quick&&!isNew&&el.value===initialValues[c.k])return;
   if(c.t==='num'&&v!==''&&num(v)!=null)v=num(v);o[c.k]=v;
  });
  const staged=clone(DB),index=staged[t].findIndex(x=>x.id===r.id);
  if(context.datasetId!==meta.datasetId||context.revision!==meta.revision)problems.push('数据已变更，请重新打开表单');
  if(t==='acceptance'&&registered(o)){
   if(!o.evaluationId){
    const choices=staged.evaluations.filter(e=>e.projectId===o.projectId&&e.version===o.version);
    if(choices.length===1)o.evaluationId=choices[0].id;
   }
   if(!o.checkpointId&&o.projectId&&o.item&&o.check){
    const linked=staged.acceptance.find(a=>a.id===o.supersedesId);
    const existing=staged.checkpoints.find(k=>k.id===linked?.checkpointId)||
      staged.checkpoints.find(k=>k.projectId===o.projectId&&k.item===o.item&&k.name===o.check);
    o.checkpointId=existing?.id||nextId('checkpoints');
    if(!existing)staged.checkpoints.push({id:o.checkpointId,projectId:o.projectId,item:o.item,name:o.check});
   }
   if(['通过','不通过','不适用'].includes(o.status)&&(!o.evaluationId||!DateService.fact(o.date)||!o.confirmer||!goodEvidence(o.evidence)))problems.push('登记验收结果须选择适用评估，并填写已发生日期、确认人和证据');
  }
  if(index>=0)staged[t][index]=o;else staged[t].push(o);
  normalizeData(staged);
  if(t==='reviews'&&registered(o)&&['批准上线','不批准','暂缓','撤销批准'].includes(o.decision)){
   const p=staged.projects.find(x=>x.id===o.projectId),evaluation=staged.evaluations.find(x=>x.id===o.evaluationId),
    release=staged.releases.find(x=>x.id===o.releaseId);
   if(!evaluation||evaluation.projectId!==o.projectId||o.version!==evaluation.version||o.scope!==evaluation.scope)problems.push('决定须匹配评估的项目、版本和范围');
   if(['批准上线','撤销批准'].includes(o.decision)&&(!release||release.evaluationId!==evaluation?.id))problems.push('请选择该评估下的适用发布');
   if(o.decision==='批准上线'&&evaluation&&release){
    const g=gate(staged,o.projectId,evaluation.batchId,setting('报告截至日'),true,evaluation.id);
    if(g.result!=='可提交评审')problems.push('不能登记上线批准：'+g.reasons.join('；'));
    if(!validApp(staged,p,g.calc.batch,evaluation,release))problems.push('发布关联、运行负责人、范围、SOP复审日或回退说明待补充，或发布hash有冲突');
    o.basisFingerprint=projectFingerprint(staged,o.projectId,g.calc.batch?.id,evaluation,release.id);
    if(!validDecision(staged,p,g.calc.batch,evaluation,release))problems.push('本条不能成为当前有效批准：'+decisionState(staged,p,g.calc.batch,evaluation,release).reason);
   }
  }
  problems.push(...recordProblems(t,o));
  if(quick&&t==='pending'&&o.status==='已确认'&&!pendingClosed(o)){
   const invalid={owner:blank(o.owner)||multipleOwners(o.owner),closedDate:!validDate(normDate(o.closedDate)),result:!goodEvidence(o.result)};
   for(const k of Object.keys(invalid))if(invalid[k])form.elements.namedItem(k).setAttribute('aria-invalid','true');
  }
  if(t==='projects')problems.push(...stageChangeErrors(staged,isNew?{stage:'需求'}:r,o));
  const all=[...factIssues(staged,DB),...historyIssues(DB,staged),...validateData(staged)];const relevant=all;
  relevant.forEach(x=>{problems.push(x.field+'：'+x.reason+'（原值 '+x.value+'）');const c=S.cols.find(y=>y.l===x.field),el=c&&form.elements.namedItem(c.k);if(el)el.setAttribute('aria-invalid','true')});
  if(problems.length){document.getElementById('form-error').textContent=[...new Set(problems)].join('\n');const bad=form.querySelector('[aria-invalid]');if(bad)revealFormField(bad);else{if(quick)document.getElementById('quick-more').open=true;revealFormField(document.getElementById('form-error'))}return}
  if(quick&&!isNew&&JSON.stringify(staged)===JSON.stringify(DB)){closeModal(true);toast('没有变更，记录保持原样');return}
  try{BusinessCommands.execute(staged,context)}catch(e){document.getElementById('form-error').textContent=e.message;return}if(t==='batches'&&isNew){ui.tProj=o.projectId;ui.batch=o.id}closeModal(true);render();toast(quick&&isNew?'已记入需求池，可后续补充；当前修改尚未确认写入原文件':t==='batches'&&isNew?'已新增并切换到该批次；当前修改尚未确认写入原文件':'记录已更新；当前修改尚未确认写入原文件');
 });
}
function overview(){
 const active=DB.projects.filter(p=>p.archived!=='是'),todayDate=today(),alerts=[];
 const activeRecord=r=>!r.projectId||active.some(p=>p.id===r.projectId);
 for(const p of active){const g=gate(DB,p.id,'',setting('报告截至日'));
  if(g.result==='可提交评审'&&!validDecision(DB,p,g.calc.batch))alerts.push({name:'待决策',text:p.name+'：可提交评审',nav:'judge'});
  else if(g.result!=='可提交评审')alerts.push({name:'阻断 / 待确认',text:p.name+'：'+g.reasons.join('；'),nav:'judge'});
  if(!p.businessOwner)alerts.push({name:'无人负责',text:p.name+'：业务负责人待补',t:'projects',id:p.id});
  if(p.nextDue&&p.nextDue<todayDate)alerts.push({name:'逾期',text:p.name+'：下一动作 '+p.nextDue,t:'projects',id:p.id});
 }
 for(const q of DB.pending.filter(q=>activeRecord(q)&&!pendingClosed(q))){
  if(!q.owner)alerts.push({name:'无人负责',text:q.item,t:'pending',id:q.id});
  if(q.due&&q.due<todayDate)alerts.push({name:'逾期',text:q.item+'（'+q.due+'）',t:'pending',id:q.id});
 }
 for(const q of DB.pending.filter(q=>activeRecord(q)&&q.status==='已确认'&&!pendingClosed(q)))alerts.push({name:'历史关闭待核验',text:q.item+'：主责任人、关闭日期或结论待补',t:'pending',id:q.id});
 for(const m of DB.milestones.filter(m=>activeRecord(m)&&!m.actualEnd)){
  if(!m.owner)alerts.push({name:'无人负责',text:projName(m.projectId)+'：里程碑 '+m.name,t:'milestones',id:m.id});
  if(m.planEnd&&m.planEnd<todayDate)alerts.push({name:'逾期',text:projName(m.projectId)+'：里程碑 '+m.name+'（'+m.planEnd+'）',t:'milestones',id:m.id});
 }
 for(const a of DB.acceptance.filter(a=>activeRecord(a)&&a.status==='通过'&&(!a.confirmer||!goodEvidence(a.evidence)||!a.date||!a.version)))alerts.push({name:'待补证据',text:projName(a.projectId)+'：'+a.check,t:'acceptance',id:a.id});
 for(const a of DB.acceptance.filter(a=>activeRecord(a)&&a.status==='不适用'&&blank(a.naReason)))alerts.push({name:'待补证据',text:projName(a.projectId)+'：'+a.check+' 的不适用理由待补',t:'acceptance',id:a.id});
 for(const a of DB.apps.filter(a=>activeRecord(a)&&a.reviewDate&&a.reviewDate<=todayDate))alerts.push({name:'复审到期',text:a.name+'（'+a.reviewDate+'）',t:'apps',id:a.id});
 const groups=['待决策','阻断 / 待确认','逾期','无人负责','待补证据','复审到期','历史关闭待核验'];
 return head('总览','管理提醒基准日 '+todayDate+'。系统建议最高为“可提交评审”；决定、确认与身份均为人工登记。')+
  '<div class="card"><h3>优先处理</h3>'+groups.map(name=>{const list=alerts.filter(x=>x.name===name);
   return '<details class="alert-group"'+(name==='阻断 / 待确认'&&list.length?' open':'')+'><summary>'+esc(name)+'：'+list.length+' 项</summary><div class="list">'+
   (list.map(x=>'<div class="it"><span style="flex:1">'+esc(x.text)+'</span>'+
   (x.t?actionButton('处理','edit','data-t="'+x.t+'" data-id="'+esc(x.id)+'"','sm'):actionButton('查看','navigate','data-to="'+x.nav+'"','sm'))+'</div>').join('')||'<div class="muted">暂无</div>')+'</div></details>'}).join('')+'</div>'+
  '<div class="grid g3" style="margin-top:14px">'+active.map(p=>{const g=gate(DB,p.id),c=g.calc;
   return '<div class="card"><h3>'+esc(p.name)+' '+badge(p.stage)+'</h3><div class="row"><span class="k">系统建议</span><span>'+badge(g.result)+'</span></div><div class="row"><span class="k">当前人工决定</span><span>'+badge(g.decision.label)+'</span></div>'+
    '<div class="row"><span class="k">负责人</span><span>'+esc(p.businessOwner||'待补充')+'</span></div><div class="row"><span class="k">下一动作</span><span>'+esc(p.nextAction||'待补充')+' / '+esc(p.nextDue||'待补充')+'</span></div>'+
    '<div class="row"><span class="k">有效样本 基线 / 试用'+(c.provisional?'（暂估）':'')+'</span><span>'+c.nB+' / '+c.nR+'</span></div><div class="row"><span class="k">效率缩短率'+(c.provisional?'（暂估）':'')+'</span><span>'+pct(c.short)+'</span></div>'+
    '<div class="flag">'+esc(g.reasons.join('；')||'具备提交评审条件，决定由人工登记')+'</div>'+actionButton('项目详情','project','data-id="'+esc(p.id)+'"','sm')+' '+actionButton('编辑项目','edit','data-t="projects" data-id="'+esc(p.id)+'"','sm')+
    '<details><summary>项目详情：质量、证据和决定</summary><div class="row"><span class="k">试用质量</span><span>已评价 '+c.T.qualityN+'/'+c.T.total+'；差错率 '+pct(c.eR)+'</span></div>'+
    '<div class="row"><span class="k">技术 / 收益负责人</span><span>'+esc(p.techOwner||'待补充')+' / '+esc(p.benefitOwner||'待补充')+'</span></div>'+
    '<b>验收与证据</b><div class="list">'+(DB.acceptance.filter(a=>a.projectId===p.id).map(a=>'<div class="it"><span style="flex:1">'+esc(a.item+'：'+a.check+'｜'+a.status+'｜证据：'+(a.evidence||'待补')+'｜确认人：'+(a.confirmer||'待补'))+'</span>'+actionButton('处理','edit','data-t="acceptance" data-id="'+esc(a.id)+'"','sm')+'</div>').join('')||'<div class="muted">尚未登记</div>')+'</div>'+
    '<b>人工决定</b><div class="list">'+(DB.reviews.filter(r=>r.projectId===p.id).map(r=>'<div class="it"><span style="flex:1">'+esc((r.decision||'历史记录')+'｜'+(r.decider||'决定人待补')+'｜'+(r.date||'日期待补')+'｜版本 '+(r.version||'待补')+'｜依据 '+(r.evidence||'待补'))+'</span>'+actionButton('查看','edit','data-t="reviews" data-id="'+esc(r.id)+'"','sm')+'</div>').join('')||'<div class="muted">尚未关联人工决定</div>')+'</div>'+
    '<details><summary>计算明细</summary><div class="trace">'+esc(c.trace)+'</div></details></details></div>'}).join('')+'</div>';
}
function gantt(){
 const rows=DB.milestones.filter(m=>validDate(normDate(m.planStart))&&validDate(normDate(m.planEnd)));
 if(!rows.length)return '<div class="card empty">登记计划开始和完成日期后显示进度条。</div>';
 const day=s=>Date.parse(normDate(s)+'T00:00:00Z')/86400000,start=Math.min(...rows.map(m=>day(m.planStart))),end=Math.max(...rows.map(m=>day(m.planEnd)))+1,span=end-start;
 if(span>3660)return '<div class="card muted">里程碑跨度超过10年，请使用下方明细表查看。</div>';
 const lanes=DB.projects.map((p,i)=>{const list=rows.filter(m=>m.projectId===p.id);if(!list.length)return '';
  return '<div class="glane"><div class="nm">'+esc(p.name)+'</div><div class="gtrack" style="height:'+(list.length*21+3)+'px">'+list.map((m,j)=>{
   const left=(day(m.planStart)-start)/span*100,width=(day(m.planEnd)+1-day(m.planStart))/span*100,late=!DateService.fact(m.actualEnd)&&normDate(m.planEnd)<today();
   return '<div class="gbar" title="'+esc(m.name+'：'+m.planStart+' → '+m.planEnd)+'" style="top:'+(j*21)+'px;left:'+left+'%;width:max(6px,'+width+'%);background:'+(late?'#c0392b':COLORS[i%COLORS.length])+';opacity:'+(DateService.fact(m.actualEnd)?'.55':'1')+'">'+(DateService.fact(m.actualEnd)?'✓ ':'')+esc(m.name)+'</div>';
  }).join('')+'</div></div>';
 }).join('');
 return '<div class="gantt"><div class="gin"><div class="gh"><span>项目</span><span>'+esc(new Date(start*86400000).toISOString().slice(0,10))+' → '+esc(new Date((end-1)*86400000).toISOString().slice(0,10))+'</span></div>'+lanes+'</div></div><div class="muted">✓ 为已完成；红色为逾期未完成。可在下方明细编辑。</div>';
}
function progress(){
 const visible=['name','stage','businessOwner','nextDue','version'];
 return head('项目','从项目进入详情，查看下一动作、准备条件与关联记录。归档保留全部历史数据。')+
  '<div class="tools">'+actionButton('新增项目','add','data-t="projects"','pri')+actionButton('新增里程碑','add','data-t="milestones"')+'</div>'+
  '<div class="project-register">'+table('projects',DB.projects,SCHEMA.projects.cols.filter(c=>!visible.includes(c.k)).map(c=>c.k))+'</div>'+
  '<details class="project-conditions"><summary>查看各项目阶段条件 · '+DB.projects.length+'</summary>'+DB.projects.map(p=>{const g=gate(DB,p.id);return '<details class="card"><summary>'+esc(p.name)+' '+badge(g.result)+(STAGES.indexOf(p.stage)>=4&&g.result!=='可提交评审'?' '+badge('历史状态待核验 / 需复审'):'')+'</summary><ul>'+g.reasons.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></details>'}).join('')+'</details>'+
  '<h3 class="ledger-section-title">里程碑进度</h3>'+gantt()+'<details class="project-conditions"><summary>里程碑明细 · '+DB.milestones.length+'</summary>'+table('milestones',DB.milestones)+'</details>';
}
function timing(){
 if(!DB.projects.some(p=>p.id===ui.tProj))ui.tProj=(DB.projects[0]||{}).id||'';
 const batches=DB.batches.filter(b=>b.projectId===ui.tProj),project=DB.projects.find(p=>p.id===ui.tProj);
 if(!batches.some(b=>b.id===ui.batch))ui.batch=evaluationFor(DB,project)?.batchId||(project&&project.activeBatch)||(batches[0]||{}).id||'';
 const c=ui.tProj?calculate(DB,ui.tProj,ui.batch,setting('报告截至日')):null;
 const rows=DB.timings.filter(r=>r.projectId===ui.tProj&&(!ui.batch||r.batchId===ui.batch)&&(ui.tKind==='全部'||r.kind===ui.tKind));
 return head('计时记录与测量批次','样本按完整业务件计数；试用新增人工复核和异常处理均计入完整流程。')+
  '<div class="tools timing-toolbar"><div class="timing-selector"><label for="timing-project">项目</label><select id="timing-project" data-change="project">'+projectSelect(ui.tProj,'请选择')+'</select></div>'+
  '<div class="timing-selector"><label for="timing-batch">批次</label><select id="timing-batch" data-change="batch">'+batchSelect(ui.batch,ui.tProj)+'</select></div>'+
  actionButton('新增批次','add','data-t="batches" data-pid="'+esc(ui.tProj)+'"','pri')+
  (ui.batch?actionButton('编辑批次','edit','data-t="batches" data-id="'+esc(ui.batch)+'"'):'')+
  actionButton('新增计时','add','data-t="timings" data-pid="'+esc(ui.tProj)+'"')+actionButton('批量粘贴','paste')+'</div>'+
  (c?'<div class="grid g2 timing-summary"><div class="card"><h3>完整业务件与质量覆盖'+(c.provisional?'（待核验）':'')+'</h3><div class="trace">'+esc(c.trace)+'</div></div><div class="card"><h3>测量纳入 / 排除明细</h3>'+
   ['B','T'].map(k=>'<details><summary>'+esc(k==='B'?'基线':'试用')+'：'+c[k].valid+'/'+c[k].total+' 件完整</summary><div class="trace">'+esc(c[k].details.map(d=>d.key+'：'+(d.included?f1(d.minutes)+'分钟，'+d.quality:'排除：'+d.reason)).concat(c[k].excluded||[]).join('\n')||'暂无样本')+'</div></details>').join('')+'</div></div>':'')+
  '<div class="tools" style="margin-top:14px"><label for="kind">类型</label><select id="kind" data-change="kind">'+['全部','基线','试用'].map(x=>'<option'+(x===ui.tKind?' selected':'')+'>'+x+'</option>').join('')+'</select></div>'+table('timings',rows,['projectId']);
}
function judge(){
 return head('验收与判定','效率测量、系统建议与人工决定分开显示；当前计算使用测量批次内的业务量和运营工时，判定参数里的旧字段仅保留历史。实际身份和授权不由离线文件验证。')+
  (DB.projects.length?DB.projects.map(p=>{const g=gate(DB,p.id,'',setting('报告截至日')),c=g.calc;
   return '<section class="card acceptance-project"><div class="tools acceptance-heading"><h3>'+esc(p.name)+'</h3>'+
    actionButton('规则与参数','params','data-id="'+esc(p.id)+'"')+actionButton('新增验收','add','data-t="acceptance" data-pid="'+esc(p.id)+'"')+'</div>'+
    '<div class="acceptance-summary"><section><h4>当前验收</h4><p>'+badge(g.acceptance.version+' / '+g.acceptance.status)+'</p></section><section><h4>效率测量</h4><p>'+esc(f1(c.b))+' → '+esc(f1(c.t))+' 分钟 / 件，缩短 '+esc(pct(c.short))+'</p>'+(c.provisional?'<small>暂估，口径待核验</small>':'')+'</section><section><h4>系统建议</h4><p>'+badge(g.result)+'</p></section><section><h4>当前人工决定</h4><p>'+badge(g.decision.label)+'</p></section></div>'+
    '<div class="flag">'+esc(g.reasons.join('；')||(g.decision.valid?'当前条件与已登记人工批准匹配；人员身份与授权仍由人工核验。':'所有已登记条件齐备，仍需人工评审和决定'))+'</div><details><summary>计算明细</summary><div class="trace">'+esc(c.trace)+'</div></details>'+
    '<h4>验收记录</h4>'+table('acceptance',DB.acceptance.filter(a=>a.projectId===p.id),['projectId'])+
    '<h4>人工决定（历史文字保留）</h4>'+table('reviews',DB.reviews.filter(r=>r.projectId===p.id),['projectId'])+'</section>'}).join(''):'<div class="card empty">暂无项目</div>');
}
function effect(){
 const asOf=String(setting('报告截至日')||''),cs=DB.projects.map(p=>({p,g:gate(DB,p.id,ui.effectBatches?.[p.id]||'',asOf)})),cost=costGroups(DB);
 return head('效果、费用与版本快照','报告截至日：'+(asOf||'未设置，包含测量窗口内全部日期')+'；截至日仅裁剪测量日期，按生成时已登记的确认资料核验，不重建当时的知识状态。历史结果请使用冻结版本。')+
  '<div class="tools">'+actionButton('导出成果报告','report','', 'pri')+actionButton('新增财务确认','add','data-t="finance"')+'</div>'+
  '<div class="tw effect-table" tabindex="0" role="region" aria-label="测量结果与系统建议，可横向滚动查看全部字段"><table class="data-table"><thead><tr><th>项目</th><th>批次</th><th>基线 / 试用有效件</th><th>完整时间（分）</th><th>缩短率</th><th>质量评价</th><th>净释放估算（小时）</th><th>产能价值估算</th><th>系统建议</th><th>操作</th></tr></thead><tbody>'+
  cs.map(({p,g})=>{const c=g.calc;return '<tr><td>'+esc(p.name)+'</td><td><select aria-label="'+esc(p.name)+'当前批次" data-change="effect-batch" data-project="'+esc(p.id)+'">'+batchSelect(c.batch&&c.batch.id||'',p.id)+'</select></td><td>'+c.nB+' / '+c.nR+(c.provisional?'（暂估）':'')+'</td><td>'+f1(c.b)+' → '+f1(c.t)+(c.provisional?'（暂估）':'')+'</td><td>'+pct(c.short)+'</td><td>'+c.T.qualityN+'/'+c.T.total+'，差错率 '+pct(c.eR)+'</td><td>'+f1(c.net)+'</td><td>'+f1(c.amt)+'</td><td>'+badge(g.result)+(g.reasons.length?'<details class="effect-reasons"><summary>查看判定依据 · '+g.reasons.length+' 项</summary><div class="muted">'+esc(g.reasons.join('；'))+'</div></details>':'')+'<div>验收：'+esc(g.acceptance.version+' / '+g.acceptance.status)+'</div><div>决定：'+esc(g.decision.label)+'</div></td><td class="ops">'+actionButton('冻结快照','freeze','data-id="'+esc(p.id)+'"','sm')+'</td></tr>'}).join('')+'</tbody></table></div>'+
  '<p class="muted">不显示跨项目总成果：业务范围和期间可能重叠。产能价值估算不等于现金节约；财务确认节约单独登记。</p>'+
  cs.map(({p,g})=>'<details><summary>'+esc(p.name)+'：计算过程与缺失项</summary><div class="trace">'+esc(g.calc.trace+'\n'+g.reasons.join('\n'))+'</div></details>').join('')+
  '<h3 class="ledger-section-title">用量分组</h3><div class="tw" tabindex="0" role="region" aria-label="用量分组"><table><tr><th>期间 / 项目 / 类别 / 单位 / 计费维度</th><th>已知小计</th><th>缺失笔数</th></tr>'+cost.usage.map(x=>'<tr><td>'+esc(x.key)+'</td><td>'+(x.known?f1(x.total):'未知')+'</td><td>'+x.missing+'</td></tr>').join('')+'</table></div>'+
  '<h3 class="ledger-section-title">金额分组</h3><div class="tw" tabindex="0" role="region" aria-label="金额分组"><table><tr><th>期间 / 币种 / 状态</th><th>已知小计</th><th>缺失笔数</th><th>完整性</th></tr>'+cost.money.map(x=>'<tr><td>'+esc(x.key)+'</td><td>'+(x.known?f1(x.total):'未知')+'</td><td>'+x.missing+'</td><td>'+(x.missing?'不完整':'已填写')+'</td></tr>').join('')+'</table></div>'+
  '<h3 class="ledger-section-title">财务确认节约</h3>'+table('finance',DB.finance)+snapshotList();
}
function review(){
 return head('评审与待确认','决定、身份和权限均为人工登记。按适用版本/范围及日期判定当前决定；同日冲突须填写替代决定编号。验收更正同理，历史记录保留。')+
  '<section class="ledger-section"><div class="ledger-section-head tools"><h3>人工决定</h3>'+actionButton('新增评审或决定','add','data-t="reviews"','pri')+'</div>'+table('reviews',DB.reviews)+'</section>'+
  '<section class="ledger-section"><div class="ledger-section-head tools"><h3>待确认事项</h3>'+actionButton('新增待确认事项','add','data-t="pending"','pri')+'</div>'+table('pending',DB.pending)+'</section>';
}
function simplePage(t,description){return head(SCHEMA[t].title,description)+'<div class="tools">'+actionButton('新增'+SCHEMA[t].title,'add','data-t="'+t+'"','pri')+'</div>'+table(t,DB[t])}
function settingsPage(){
 return head('设置、备份与恢复','提交后自动保存本机工作；完整JSON用于跨浏览器或电脑迁移。示例始终单独保存。')+resumeSettings()+
  '<section class="card settings-section"><h3>管理基准与报告设置</h3><div class="fg">'+DB.settings.map((s,i)=>{const id='s_'+i;if(s.id==='恢复时决定编号')return '';
   if(s.id==='数据类型')return '<div><label>'+esc(s.id)+'</label><b>'+esc(meta.kind)+'</b><div class="muted">原文件标记：'+esc(s.val)+'；不可通过修改标签转换数据性质。</div></div>';
   return '<div><label for="'+id+'">'+esc(s.id)+'</label><input id="'+id+'" data-setting="'+i+'" value="'+esc(s.val)+'"><div class="muted">'+esc(s.note||'')+'</div></div>'}).join('')+'</div></section>'+
  '<section class="card settings-section"><h3>可选分析与使用统计</h3><p>外部模型未接入。使用事件未接入；可在应用台账导入来源明确的本地摘要。</p>'+actionButton('打开 AI 分析中心','navigate','data-to="analysis"')+'</section>'+
  '<section class="card settings-section"><h3>数据操作</h3><p>业务Excel：业务表、自定义列与冻结快照，不含分析历史和未登记草稿。完整JSON：当前数据集全库、分析历史与草稿，用于迁移和恢复。单份报告JSON：一份历史分析，不能代替完整备份。本机续接：同浏览器、同路径自动保存；原文件写回：仅更新已绑定业务Excel。下载已发起不代表已落盘。</p><div class="tools">'+actionButton('体验示例','sample')+actionButton('新建正式数据','blank')+actionButton('下载业务Excel','export')+actionButton('下载完整JSON备份','backup-full')+actionButton('恢复完整JSON备份','restore-full')+'</div>'+
  '<p>换电脑或浏览器请使用完整JSON备份：包含当前数据集的全部业务数据、分析历史和业务草稿。恢复会保留草稿待人工登记状态。Excel只备份业务台账。</p>'+
  '<p>Excel含额外工作表、格式或对象时，标准化副本只保留本工作台支持的数据；原文件不直接覆盖。公式和1904日期系统明确拒绝导入。</p>'+
  (loadWarn.length?'<div class="trace">'+esc(loadWarn.join('\n'))+'</div>':'')+'</section>'+
  '<details class="card settings-section"><summary>旧版手动草稿（兼容入口）</summary><label><input type="checkbox" data-change="draft"'+(draftEnabled?' checked':'')+'> 启用本机浏览器草稿（仅此浏览器；可能因隐私模式或配额失败）</label><p>'+esc(draftMessage)+'</p>'+
  '<div class="list">'+(drafts().map(d=>'<div class="it"><span style="flex:1">'+esc(d.kind+'｜'+d.id+'｜修订 '+d.revision+'｜'+d.at)+'</span>'+actionButton('恢复','restore','data-key="'+esc(d.key)+'"','sm')+actionButton('清除','clear-draft','data-key="'+esc(d.key)+'"','sm')+'</div>').join('')||'<div class="empty">没有本机草稿</div>')+'</div></details>';
}
const PAGES={analysis:analysisPage,overview,progress,timing,judge,effect,review,requirements:()=>simplePage('requirements','登记业务需求及关联项目。'),apps:()=>simplePage('apps','记录运行负责人、范围、版本、复审日和回退说明。'),costs:()=>simplePage('costs','金额按币种、期间和状态分组；用量按单位和计费维度分组。'),settings:settingsPage};
function render(){const focus=uiFocusKey();calendarDestroy();renderTop();const warning=meta.kind==='示例数据'?'所有数据仅供演示，不能写回正式文件。重开返回上次工作。':meta.kind==='来源待确认'?'来源待确认，仅可下载副本，不能写回原文件。':'';
 pageEl.innerHTML='<div class="page" data-view="'+esc(cur)+'">'+(resumeState.notice?'<div class="banner" role="status">'+esc(resumeState.notice)+'</div>':'')+(warning?'<div class="banner">数据性质：'+esc(meta.kind)+'。'+warning+(meta.kind==='示例数据'&&resumeState.active?actionButton('返回上次工作','resume-return'):'')+'</div>':'')+(ui.calendarReturn&&cur==='project'?'<div class="tools">'+actionButton('返回推进日历','cal-back')+'</div>':'')+(PAGES[cur]||PAGES.overview)()+'<p class="data-notice">责任、业务确认与决定均为人工登记；系统未验证身份或电子签署。</p></div>';mountCalendar();restoreUiFocus(focus)}

function openPaste(){
 const context=BusinessCommands.context();
 if(!ui.tProj||!ui.batch){toast('请先选择项目和测量批次');return}
 showModal('<form id="paste-form"><h3 id="modal-title">批量粘贴计时记录</h3><p>每行：类型、日期、样本编号、分项、单件分钟、需人工修正、有差错、返工分钟、记录人、轮次。列之间用Tab；空白质量保持未评价。</p><div class="fg"><div class="full"><label for="paste-data">粘贴内容</label><textarea id="paste-data" name="data" style="min-height:180px"></textarea></div></div><div class="err" id="paste-error" role="alert"></div><div class="mact">'+actionButton('取消','close')+'<button type="submit" class="btn pri">校验并导入</button></div></form>');
 document.getElementById('paste-form').addEventListener('submit',e=>{e.preventDefault();const rows=e.currentTarget.elements.data.value.split(/\r?\n/),staged=clone(DB),added=[];
  rows.forEach((line,i)=>{if(!line.trim()||(i===0&&line.startsWith('类型')))return;const c=line.split('\t').map(x=>x.trim());
   const o={id:nextId('timings',staged),projectId:ui.tProj,batchId:ui.batch,kind:c[0]||'',date:normDate(c[1]||''),caseNo:c[2]||'',sub:c[3]||'',minutes:c[4]||'',corrected:c[5]||'',error:c[6]||'',reworkMin:c[7]||'',recorder:c[8]||'',round:c[9]||'',__row:i+1};
   staged.timings.push(o);added.push(o);
  });
  if(!added.length){document.getElementById('paste-error').textContent='没有可导入的记录';return}
  normalizeData(staged);const issues=validateData(staged);if(issues.length){document.getElementById('paste-error').textContent='未导入，请修正：\n'+errorText(issues.slice(0,20));return}
  try{BusinessCommands.execute(staged,context)}catch(e){document.getElementById('paste-error').textContent=e.message;return}closeModal(true);render();toast('已校验并导入 '+added.length+' 条计时记录');
 });
}
function freezeSnapshot(pid){
 const context=BusinessCommands.context();
 const current=setting('报告截至日')||dateNow(),basis=gate(DB,pid);
 showModal('<form id="freeze-form"><h3 id="modal-title">生成版本快照</h3><p>范围 '+esc(projName(pid))+' 单项目 · 版本 '+esc(basis.acceptance.version||'待确认')+' · 规则 '+esc(basis.calc.par.ruleVersion||'待确认')+'。保留该项目复算依据。</p><div class="fg"><div><label for="freeze-date">报告截至日 *</label><input id="freeze-date" name="asOf" type="date" value="'+esc(current)+'"></div><div class="full"><label for="freeze-reason">版本原因（已有快照时必填）</label><textarea id="freeze-reason" name="reason"></textarea></div></div><div class="err" id="freeze-error" role="alert"></div><div class="mact">'+actionButton('取消','close')+'<button class="btn pri" type="submit">生成快照</button></div></form>');
 document.getElementById('freeze-form').addEventListener('submit',e=>{e.preventDefault();const form=e.currentTarget,asOf=form.elements.asOf.value,reason=form.elements.reason.value.trim(),previous=DB.snapshots.some(x=>x.projectId===pid);
  if(!validDate(asOf)||(previous&&!reason)){document.getElementById('freeze-error').textContent='须填写真实报告截至日；已有快照时须说明新版本或更正原因。';return}
  const source=projectSlice(DB,pid),result=frozenProjectResult(gate(source,pid,'',asOf));
  const data={format:PROJECT_FORMAT,scope:'项目',ruleVersion:result.calc.par.ruleVersion,version:result.acceptance.version,projectId:pid,asOf,created:new Date().toISOString(),reason:reason||'首次冻结',revision:meta.revision,meta:Object.fromEntries(['schema','datasetId','revision','kind','created'].map(k=>[k,meta[k]])),source,result};
  const text=JSON.stringify(data),parts=[];for(let i=0;i<text.length;){let end=Math.min(text.length,i+20000);if(end<text.length&&/[\uD800-\uDBFF]/.test(text[end-1])&&/[\uDC00-\uDFFF]/.test(text[end]))end--;parts.push(text.slice(i,end));i=end}
  const sid='S-'+uid();
  const staged=clone(DB);parts.forEach((payload,i)=>staged.snapshots.push({id:sid+'-'+(i+1),snapshotId:sid,projectId:pid,created:data.created,revision:data.revision,asOf,reason:data.reason,part:i+1,parts:parts.length,payload}));
  try{BusinessCommands.execute(staged,context)}catch(e){document.getElementById('freeze-error').textContent=e.message;return}
  closeModal(true);render();toast('已生成只读版本快照；请导出Excel备份以保留');
 });
}
function snapshotValue(id){return snapshotRead(DB,id);}
function snapshotList(){
 const first=DB.snapshots.filter(x=>num(x.part)===1);
 return '<h3 class="ledger-section-title">只读版本快照</h3><div class="list">'+(first.map(x=>'<div class="it"><span style="flex:1">'+esc(projName(x.projectId)+'｜'+x.snapshotId+'｜截至 '+x.asOf+'｜修订 '+x.revision+'｜'+x.reason)+'</span>'+
  actionButton('查看','view-snapshot','data-id="'+esc(x.snapshotId)+'"','sm')+' '+actionButton('导出JSON','export-snapshot','data-id="'+esc(x.snapshotId)+'"','sm')+'</div>').join('')||'<div class="empty">暂无快照</div>')+'</div>';
}
function showSnapshot(id){
 try{const v=snapshotValue(id),c=v.result.calc,current=gate(projectEvidenceFormat(v.format)?v.source:migrate(clone(v.source),clone(v.meta)).db,v.projectId,c.batch&&c.batch.id,v.asOf),name=(v.source.projects.find(p=>p.id===v.projectId)||{}).name||v.projectId;
  const changed=current.result!==v.result.result||JSON.stringify(current.reasons)!==JSON.stringify(v.result.reasons);
  showModal('<h3 id="modal-title">版本快照 '+esc(id)+'</h3><p>数据性质：'+esc(v.meta.kind)+'；范围：'+(projectEvidenceFormat(v.format)?'单项目':'旧版全库')+'；项目：'+esc(name)+'；截至 '+esc(v.asOf)+'；生成时修订 '+v.revision+'。</p><div class="trace">'+esc(c.trace+'\n冻结时系统建议：'+v.result.result+'\n'+v.result.reasons.join('\n')+'\n原因：'+v.reason)+'</div>'+(changed?'<div class="flag">'+esc('当前规则重新核验：'+current.result+'；'+current.reasons.join('；')+'。历史快照内容保持原样，请按当前规则复审。')+'</div>':'')+'<p>源数据和规则保存在此快照中；后续修改不会自动改变此版本。离线文件并非不可篡改。</p><div class="mact">'+actionButton('关闭','close')+'</div>')}
 catch(e){toast('快照读取失败：'+e.message)}
}
function exportSnapshot(id){try{const v=snapshotValue(id);if(!confirm('导出范围：'+(projectEvidenceFormat(v.format)?'单项目证据包':'旧版全库快照')+'；项目 '+projName(v.projectId)+'；版本 '+(v.version||v.result.acceptance?.version||'未知')+'；规则 '+(v.ruleVersion||v.result.calc.par?.ruleVersion||'未知')+'；截至 '+v.asOf+'。继续？'))return;const name='版本快照_'+(v.meta.kind==='示例数据'?'示例_':'')+id+'.json';dl(new Blob([JSON.stringify(v,null,2)],{type:'application/json'}),name);toast('已发起快照下载；浏览器未确认落盘')}catch(e){toast('快照导出失败：'+e.message)}}
function exportReport(){
 const asOf=String(setting('报告截至日')||''),rows=[],trace=[],samples=[];
 DB.projects.forEach(p=>{const g=gate(DB,p.id,'',asOf),c=g.calc;
  rows.push([meta.kind,p.id,p.name,c.batch&&c.batch.id||'',asOf||'未设置',c.B.total,c.B.valid,c.b,c.T.total,c.T.valid,c.t,c.short,c.B.qualityN,c.B.total,c.eB,c.T.qualityN,c.T.total,c.eR,c.net,c.amt,c.provisional?'待核验（暂估）':'已登记确认',g.result,g.reasons.join('；'),g.acceptance.version+'：'+g.acceptance.status,g.decision.label]);
  trace.push([p.id,c.trace+'\n'+g.reasons.join('\n')]);for(const [kind,m] of [['基线',c.B],['试用',c.T]]){m.details.forEach(x=>samples.push([p.id,kind,x.key,x.included?'纳入':'排除',x.minutes??'',x.quality||'',x.reason||'']));(m.excluded||[]).forEach(x=>samples.push([p.id,kind,'','排除','','',x]))}
 });
 const info=[['数据性质',meta.kind],['数据集ID',meta.datasetId],['数据修订',meta.revision],['报告截至日（测量）',asOf||'未设置，窗口内全部日期'],['知识范围','使用报告生成时登记的规则、验收和决定；不重建截至日当时的已知信息'],['生成时间',new Date().toISOString()],['用途','只读成果报告，不可作为工作台源数据导入'],['决策','系统建议不等于人工批准；身份和权限未经系统验证'],['口径','净释放=(基线全流程-试用全流程-未计入单件的返工)×同期间业务量/60-增量运营工时'],['价值','产能价值估算不等于财务确认节约、现金降本、利润或ROI']];
 const costs=costGroups(DB),decisions=DB.reviews.map(r=>[r.id,r.projectId||'',r.date||'',r.version||'',r.decision||'',r.decider||'',r.scope||'',r.conditions||'',r.evidence||'',r.actions||'',r.decisions||'',r.basisFingerprint||'',r.supersedesId||'']);
 const financial=DB.finance.map(r=>[r.id,r.projectId,r.period,r.currency,r.amount,r.confirmer,r.date,r.evidence,r.scope,financeConfirmed(r)?'已登记确认（人工）':'待核验']);
 const blob=buildXlsx([{name:'成果报告',header:['数据性质','项目ID','项目','批次','报告截至日','基线总件','基线有效件','基线分钟','试用总件','试用有效件','试用分钟','缩短率','基线已评价','基线应评价','基线差错率','试用已评价','试用应评价','试用差错率','净释放估算小时','产能价值估算','测量状态','系统建议','阻断原因','当前验收','当前人工决定'],rows},
  {name:'计算明细',header:['项目ID','过程'],rows:trace},{name:'样本纳入排除',header:['项目ID','类型','样本','处理','分钟','质量','排除原因'],rows:samples},
  {name:'用量汇总',header:['期间 / 项目 / 类别 / 单位 / 维度','已知小计','缺失笔数'],rows:costs.usage.map(x=>[x.key,x.known?x.total:'',x.missing])},
  {name:'金额汇总',header:['期间 / 币种 / 状态','已知小计','缺失笔数'],rows:costs.money.map(x=>[x.key,x.known?x.total:'',x.missing])},
  {name:'财务确认',header:['编号','项目','期间','币种','金额','确认人','确认日期','依据','范围','人工核验状态'],rows:financial},
  {name:'人工决定',header:['编号','项目','日期','版本','决定','决定人','范围','条件','依据','待办','历史决定文字','条件指纹','替代决定编号'],rows:decisions},
  {name:'报告说明',header:['项目','内容'],rows:info}]);
 dl(blob,'AI推进成果报告_'+(meta.kind==='示例数据'?'示例_':'')+stamp()+'.xlsx');toast('已发起只读成果报告下载，不改变源数据保存状态');
}
function deleteRecord(t,id){
 const row=DB[t].find(x=>x.id===id);if(!row)return;
 if(historyTables.includes(t)&&registered(row)){toast('该历史记录被替代关系引用，不能删除；请保留更正链');return}
 if(t==='batches'&&(DB.timings.some(x=>x.batchId===id)||DB.projects.some(p=>p.activeBatch===id))){toast('该批次仍被计时记录或项目引用，不能删除');return}
 if(!confirm('确定删除 '+SCHEMA[t].title+' '+id+'？此操作会修改当前数据。'))return;
 const staged=clone(DB);staged[t]=staged[t].filter(x=>x.id!==id);runBusinessUI(staged,'记录已删除');
}
root.addEventListener('click',e=>{
 const nav=e.target.closest('[data-nav]');if(nav){e.preventDefault();cur=nav.dataset.nav;render();window.scrollTo(0,0);return}
 const b=e.target.closest('[data-act]');if(!b)return;const act=b.dataset.act,t=b.dataset.t,id=b.dataset.id;
 if(act==='theme')setTheme(document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark');
 else if(act==='navigate'){cur=b.dataset.to;render();window.scrollTo(0,0)}
 else if(act==='open')doOpen();else if(act==='save')doSave();else if(act==='export')exportData();else if(act==='report')exportReport();
 else if(act==='sample')loadSample();else if(act==='blank')newBlank();else if(act==='paste')openPaste();
 else if(act==='add')openForm(t,null,b.dataset.pid||'');
 else if(act==='quick-requirement')openForm('requirements',null,b.dataset.pid||'',{quick:true});
 else if(act==='quick-edit'){const r=DB[t]&&DB[t].find(x=>x.id===id);if(r)openForm(t,r,r.projectId||'',{quick:true})}
 else if(act==='edit'){const r=DB[t].find(x=>x.id===id);if(r)openForm(t,r,r.projectId||'')}
 else if(act==='params')editRules(id);
 else if(act==='archive'){const p=DB.projects.find(x=>x.id===id);if(p){const staged=clone(DB),row=staged.projects.find(x=>x.id===p.id);row.archived=p.archived==='是'?'否':'是';runBusinessUI(staged,'项目已'+(row.archived==='是'?'归档':'恢复')+'；关联记录保留')}}
 else if(act==='delete')deleteRecord(t,id);else if(act==='freeze')freezeSnapshot(id);else if(act==='view-snapshot')showSnapshot(id);else if(act==='export-snapshot')exportSnapshot(id);
 else if(act==='restore')restoreDraft(b.dataset.key);else if(act==='clear-draft')clearDraft(b.dataset.key);
});
document.getElementById('modal').addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b&&b.dataset.act==='close'||e.target.classList.contains('modal'))closeModal();else if(b&&b.dataset.act==='errors')exportIssues()});
document.addEventListener('keydown',e=>{const dialog=document.querySelector('#modal [role=dialog]');if(!dialog||document.getElementById('work-protection'))return;if(e.key==='Escape'){e.preventDefault();closeModal();return}
 if(e.key==='Tab'){const items=[...dialog.querySelectorAll('button:not([disabled]),input:not([disabled]):not([readonly]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]')].filter(x=>x.offsetParent!==null);if(!items.length)return;
  if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items[items.length-1].focus()}else if(!e.shiftKey&&document.activeElement===items[items.length-1]){e.preventDefault();items[0].focus()}}
});
root.addEventListener('change',e=>{const el=e.target;
 if(el.dataset.change==='project'){ui.tProj=el.value;ui.batch='';render()}
 else if(el.dataset.change==='batch'){ui.batch=el.value;render()}
 else if(el.dataset.change==='effect-batch'){(ui.effectBatches||={})[el.dataset.project]=el.value;render()}
 else if(el.dataset.change==='kind'){ui.tKind=el.value;render()}
 else if(el.dataset.change==='draft')toggleDraft(el.checked);
 else if(el.dataset.setting!=null){const index=+el.dataset.setting,s=DB.settings[index],staged=clone(DB);staged.settings[index].val=el.value.trim();normalizeData(staged);const errs=validateData(staged).filter(x=>x.sheet==='设置'&&x.id===s.id);
  if(errs.length){toast('设置未修改：'+errorText(errs));el.value=s.val;return}runBusinessUI(staged,'设置已更新')}
});
document.getElementById('fileinput').addEventListener('change',async e=>{const f=e.target.files[0];if(f)await loadFile(f);e.target.value=''});
window.addEventListener('beforeunload',e=>{if(resumeNeedsWarning()){e.preventDefault();e.returnValue=''}});
