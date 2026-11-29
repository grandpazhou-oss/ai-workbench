// 工作总览只组织既有提醒与原记录；不写入第二套行动或改变阶段门。
const OVERVIEW_GROUPS=['待决策','阻断 / 待确认','逾期','无人负责','待补证据','复审到期','历史关闭待核验','评审待准备'];
function overviewAlerts(){
 const active=DB.projects.filter(p=>p.archived!=='是'),todayDate=today(),alerts=[];
 const projectMap=new Map(active.map(p=>[p.id,p])),activeRecord=r=>!r.projectId||projectMap.has(r.projectId)||r.major==='是'&&!pendingClosed(r);
 const add=(category,r,t,title,detail,owner,due,projectId,action='edit')=>alerts.push({category,id:r.id,t,title,detail:Array.isArray(detail)?detail:[detail].filter(Boolean),owner:owner||'',due:due||'',projectId:projectId||'',action});
 const decisions=coordinationActions(DB).filter(r=>r.category==='待决策');
 for(const r of decisions)add('待决策',r,'reviews',r.title,r.detail,r.owner,r.due,r.projectId,'review');
 for(const p of active){
  const g=gate(DB,p.id,'',setting('报告截至日'));
  const early=['需求','选择','开发测试'].includes(p.stage),registeredDecision=DB.reviews.some(r=>r.projectId===p.id&&['提交评审','批准上线','不批准','暂缓','撤销批准'].includes(r.decision));
  const preparation=early&&!registeredDecision&&['待规则确认','待补数据/证据'].includes(g.result);
  if(g.result!=='可提交评审')add(preparation?'评审待准备':'阻断 / 待确认',p,'projects',p.name,g.reasons,p.nextActionOwner,p.nextDue,p.id,'project');
  const planning=[blank(p.nextAction)?'下一动作待补充':'',!validDate(normDate(p.nextDue))?'下一动作截止日待补充':''].filter(Boolean);
  if(planning.length)add('阻断 / 待确认',p,'projects',p.name,planning,p.nextActionOwner,p.nextDue,p.id);
  if(!p.nextActionOwner)add('无人负责',p,'projects',p.nextAction||p.name,'下一动作负责人待确认',p.nextActionOwner,p.nextDue,p.id);
  if(p.nextDue&&p.nextDue<todayDate)add('逾期',p,'projects',p.nextAction||p.name,'项目下一动作已超过管理提醒基准日',p.nextActionOwner,p.nextDue,p.id);
 }
 for(const q of DB.pending.filter(q=>activeRecord(q)&&!pendingClosed(q))){
  if(!q.owner)add('无人负责',q,'pending',q.item,'待确认事项主责任人待补充',q.owner,q.due,q.projectId);
  if(q.due&&q.due<todayDate)add('逾期',q,'pending',q.item,'待确认事项尚未完整关闭',q.owner,q.due,q.projectId);
 }
 for(const q of DB.pending.filter(q=>activeRecord(q)&&q.status==='已确认'&&!pendingClosed(q)))add('历史关闭待核验',q,'pending',q.item,'原状态为已确认；主责任人、关闭日期或结论仍待核验',q.owner,q.due,q.projectId);
 for(const m of DB.milestones.filter(m=>activeRecord(m)&&!DateService.fact(m.actualEnd))){
  if(!m.owner)add('无人负责',m,'milestones',m.name,'里程碑负责人待补充',m.owner,m.planEnd,m.projectId);
  if(m.planEnd&&m.planEnd<todayDate)add('逾期',m,'milestones',m.name,'里程碑尚未登记实际完成日期',m.owner,m.planEnd,m.projectId);
 }
 for(const a of DB.acceptance.filter(a=>activeRecord(a)&&registered(a)&&a.status==='通过'&&(!a.confirmer||!goodEvidence(a.evidence)||!DateService.fact(a.date)||!a.version)))add('待补证据',a,'acceptance',a.check,'已登记通过，但确认人、证据、日期或适用版本不完整',a.confirmer,'',a.projectId);
 for(const a of DB.acceptance.filter(a=>activeRecord(a)&&a.status==='不适用'&&blank(a.naReason)))add('待补证据',a,'acceptance',a.check,'不适用理由待补充',a.confirmer,'',a.projectId);
 for(const a of DB.apps.filter(a=>runtimeObligation(a)&&a.reviewDate&&a.reviewDate<=todayDate))add('复审到期',a,'apps',a.name,'SOP复审日期到期；复审后在原记录更新日期',a.owner,a.reviewDate,a.projectId);
 return {active,alerts};
}
// 只合并同一原记录的提醒；尚未建立决定记录时以项目构成独立派生键。
function overviewGroupedAlerts(alerts){
 const groups=new Map();
 for(const alert of alerts){
  const key=JSON.stringify(alert.action==='review'?['decision',alert.projectId]:[alert.t,String(alert.id)]);
  if(!groups.has(key))groups.set(key,{...alert,key,categories:[],details:[],actions:[]});
  const row=groups.get(key);
  if(!row.categories.includes(alert.category))row.categories.push(alert.category);
  for(const text of alert.detail)if(!row.details.some(d=>d.category===alert.category&&d.text===text))row.details.push({category:alert.category,text});
  if(!row.actions.some(a=>a.action===alert.action))row.actions.push(alert);
 }
 return [...groups.values()].map(row=>({...row,preparation:row.categories.every(c=>c==='评审待准备')}));
}
function overviewAlertAction(r){
 if(r.action==='review')return actionButton('登记决定','add','data-t="reviews" data-pid="'+esc(r.projectId)+'"','sm');
 if(r.action==='project')return actionButton('查看条件','project','data-id="'+esc(r.id)+'"','sm');
 const quick=['projects','pending','milestones','apps'].includes(r.t);
 return actionButton(quick?'快捷更新':'处理',quick?'quick-edit':'edit','data-t="'+esc(r.t)+'" data-id="'+esc(r.id)+'"','sm');
}
function overviewAlertRows(rows){
 if(!rows.length)return '<div class="overview-empty"><strong>当前分类暂无需处理事项</strong><p>提醒依据已登记的数据生成；没有提醒不代表资料已获业务确认。</p>'+actionButton('查看协调行动','navigate','data-to="actions"','sm')+'</div>';
 return '<div class="overview-alert-list">'+rows.map(r=>{
  const project=DB.projects.find(p=>p.id===r.projectId),source=r.action==='review'?'项目派生待决策':(SCHEMA[r.t]||{}).sheet||'派生提醒';
  return '<article class="overview-alert" data-overview-record="'+esc(r.key)+'">'+
   '<div class="overview-alert-main"><div class="overview-alert-heading"><span class="overview-alert-tags">'+r.categories.map(badge).join('')+'</span><strong>'+esc(r.title||'事项待补充')+'</strong></div>'+
   '<div class="overview-alert-context">'+(project?actionButton(project.name,'project','data-id="'+esc(project.id)+'"','overview-inline-link'):'<span>未关联项目</span>')+'<span>'+esc(r.owner||'责任人待确认')+'</span><time>'+esc(r.due||'无到期日')+'</time></div>'+
   '<details class="overview-alert-detail"><summary>查看完整说明'+(r.details.length>1?' · '+r.details.length+' 项':'')+'</summary><div><p class="overview-full-title">'+esc(r.title||'事项待补充')+'</p>'+r.categories.map(category=>'<section><strong>'+esc(category)+'</strong><ul>'+r.details.filter(d=>d.category===category).map(d=>'<li>'+esc(d.text)+'</li>').join('')+'</ul></section>').join('')+'<p class="muted">来源：'+esc(source)+(r.id?' · '+esc(r.id):' · '+esc(r.projectId)+'；尚未建立决定记录')+'</p></div></details></div><div class="overview-alert-op">'+r.actions.map(overviewAlertAction).join('')+'</div></article>';
 }).join('')+'</div>';
}
function overviewProjectList(projects){
 if(!projects.length){const archived=DB.projects.length>0;return '<div class="overview-empty"><strong>'+(archived?'项目均已归档':'从第一个项目开始')+'</strong><p>'+(archived?'关联记录仍保留，可在项目页面恢复。':'先登记项目及负责人，再安排下一动作。已有数据可通过顶部文件菜单打开 Excel。')+'</p>'+actionButton(archived?'查看项目':'登记项目',archived?'navigate':'add',archived?'data-to="progress"':'data-t="projects"','pri')+'</div>'}
 return '<div class="overview-project-list">'+projects.map(p=>{const g=gate(DB,p.id),c=g.calc;
  return '<article class="overview-project" data-overview-project="'+esc(p.id)+'"><div class="overview-project-heading">'+actionButton(p.name,'project','data-id="'+esc(p.id)+'"','overview-project-name')+badge(p.stage)+'</div>'+
   '<p class="overview-project-owner">业务负责人：'+esc(p.businessOwner||'待补充')+'</p><p class="overview-project-next">'+esc(p.nextAction||'下一动作待补充')+'</p><p class="overview-project-due">下一动作截止：'+esc(p.nextDue||'待补充')+'</p>'+
   '<div class="overview-project-update">'+actionButton('更新推进安排','quick-edit','data-t="projects" data-id="'+esc(p.id)+'"','sm')+'</div>'+
   '<dl class="overview-project-states"><div><dt>系统建议</dt><dd>'+badge(g.result)+'</dd></div><div><dt>人工决定</dt><dd>'+badge(g.decision.label)+'</dd></div></dl>'+
   '<details class="overview-project-detail"><summary>测量与条件摘要</summary><p>有效样本：基线 '+c.nB+' / 试用 '+c.nR+(c.provisional?'（暂估）':'')+'</p><p>效率缩短率：'+pct(c.short)+(c.provisional?'（暂估）':'')+'；不代表推广批准。</p>'+(g.reasons.length?'<ul>'+g.reasons.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<p>准备条件已齐备，正式决定仍以当前人工登记为准。</p>')+'<div class="tools">'+actionButton('打开项目详情','project','data-id="'+esc(p.id)+'"','sm')+actionButton('编辑项目','edit','data-t="projects" data-id="'+esc(p.id)+'"','sm')+'</div></details></article>';
 }).join('')+'</div>';
}
// A read-only count of registered stages, never a completion or approval score.
function overviewStageMap(projects){
 if(!projects.length)return '';
 const counts=new Map();for(const p of projects){const stage=p.stage||'未填写';counts.set(stage,(counts.get(stage)||0)+1)}
 const rows=[...counts];
 return '<div class="stage-map"><div class="stage-map-title">'+brandIcon('chart-bar')+'<span>项目阶段分布</span></div><div class="stage-map-bar" aria-hidden="true">'+rows.map(([name,n])=>'<span style="flex:'+n+'"></span>').join('')+'</div><div class="stage-map-legend">'+rows.map(([name,n])=>'<span>'+esc(name)+' <b>'+n+'</b></span>').join('')+'</div><small>按登记阶段计数 · 不代表完成率</small></div>';
}
function workspaceOverview(){
 const data=overviewAlerts(),alerts=overviewGroupedAlerts(data.alerts),groups=OVERVIEW_GROUPS;
 const selected=groups.includes(ui.overviewCategory)?ui.overviewCategory:'';
 const order=['待决策','逾期','阻断 / 待确认','待补证据','无人负责','复审到期','历史关闭待核验','评审待准备'];
 const priority=r=>Math.min(...r.categories.map(c=>order.indexOf(c)));
 const filtered=alerts.filter(r=>!selected||r.categories.includes(selected)).sort((a,b)=>priority(a)-priority(b)||(a.due||'9999-12-31').localeCompare(b.due||'9999-12-31'));
 const current=filtered.filter(r=>!r.preparation),preparation=filtered.filter(r=>r.preparation),shown=ui.overviewExpanded?current:current.slice(0,8);
 const counts=Object.fromEntries(groups.map(g=>[g,alerts.filter(r=>r.categories.includes(g)).length]));
 return '<div class="workspace-overview"><header class="overview-heading"><div><h2>工作总览</h2><p class="lead">业务有变化时更新一次；提醒与本周安排引用原记录。</p></div><div class="overview-heading-actions"><div class="overview-heading-buttons">'+actionButton('快速记需求','quick-requirement','','pri')+actionButton('登记项目','add','data-t="projects"')+'</div><span class="overview-reference">'+brandIcon('clock')+' 管理基准日 <strong>'+esc(today())+'</strong></span></div></header>'+
  '<section class="overview-metrics" aria-label="优先处理分类">'+groups.slice(0,6).map((g,i)=>'<button type="button" class="overview-metric'+(selected===g?' is-selected':'')+'" data-act="overview-filter" data-alert-category="'+esc(g)+'" aria-pressed="'+(selected===g)+'"><span class="overview-metric-caption">'+esc(g)+'</span><strong>'+counts[g]+'</strong><span class="overview-metric-foot">'+['查看待登记决定','核对当前推进条件','查看超期未关闭事项','补充原记录责任人','核验原记录证据','处理应用运行复审'][i]+'</span></button>').join('')+'</section>'+
  '<div class="overview-workspace"><div class="overview-reminders"><section class="overview-panel overview-priorities" data-overview-section="current" aria-labelledby="overview-priority-title"><header class="overview-panel-head"><div><h3 id="overview-priority-title">当前需处理</h3><p>'+esc(selected||'全部当前事项')+' · '+current.length+' 条原记录</p></div>'+actionButton('协调行动池','navigate','data-to="actions"','sm')+'</header>'+
  '<div class="overview-filterbar"><button type="button" class="overview-filter'+(!selected?' is-selected':'')+'" data-act="overview-filter" data-alert-category="" aria-pressed="'+(!selected)+'">全部</button>'+['历史关闭待核验','评审待准备'].map(g=>'<button type="button" class="overview-filter'+(selected===g?' is-selected':'')+'" data-act="overview-filter" data-alert-category="'+g+'" aria-pressed="'+(selected===g)+'">'+g+'：'+counts[g]+' 项</button>').join('')+'<span>同一原记录显示一次；分类数不可相加</span></div>'+
  overviewAlertRows(shown)+(current.length>8?'<div class="overview-list-footer">'+actionButton(ui.overviewExpanded?'收起为前 8 条':'展开全部 '+current.length+' 条','overview-expand','','sm')+'</div>':'')+'</section>'+
  '<details class="overview-panel overview-preparation" data-overview-section="preparation"'+(selected==='评审待准备'||ui.overviewPreparationOpen?' open':'')+'><summary><span>后续评审待准备</span><span>'+preparation.length+' 条原记录</span></summary><div class="overview-preparation-note">早期项目的评审资料按需准备，阶段门要求保持不变。有逾期、无人负责或当前阻断的同一记录已列在上方，不重复展示。</div>'+(preparation.length?overviewAlertRows(preparation):'<p class="overview-preparation-empty">当前筛选下没有单独列出的准备事项。</p>')+'</details></div>'+
  '<section class="overview-panel overview-projects" aria-labelledby="overview-projects-title"><header class="overview-panel-head"><div><h3 id="overview-projects-title">项目概况</h3><p>'+data.active.length+' 个推进中项目</p></div>'+actionButton('全部项目','navigate','data-to="progress"','sm')+'</header>'+overviewStageMap(data.active)+overviewProjectList(data.active)+'</section></div>'+
  '<details class="overview-context"><summary>提醒与人工登记说明</summary><p>本页按管理提醒基准日显示期限提醒，报告截至日不用于判断逾期。系统建议最高为“可提交评审”；确认、决定、身份及权限均由人工登记或核验。</p><p>只合并同一原记录的提醒，不合并不同事项。各分类分别计数，数量不能相加为独立任务总数。折叠说明不代表事项已关闭；归档项目默认不进入本页，历史关闭待核验提醒保留。</p><p>仅需求、选择、开发测试阶段且未登记正式评审或决定时，规则和数据准备不足可单列为后续评审待准备。需整改/复核、试用及后续阶段、已登记评审或决定仍在当前处理区；原阶段门与全部原因保持可查。</p></details></div>';
}
PAGES.overview=workspaceOverview;
root.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(!b)return;
 if(b.dataset.act==='overview-filter'){
  const value=b.dataset.alertCategory||'';ui.overviewCategory=value;ui.overviewExpanded=false;render();
  const next=[...pageEl.querySelectorAll('[data-act="overview-filter"]')].find(x=>x.dataset.alertCategory===value);if(next)next.focus();
 }else if(b.dataset.act==='overview-expand'){
  ui.overviewExpanded=!ui.overviewExpanded;render();const next=pageEl.querySelector('[data-act="overview-expand"]');if(next)next.focus();
 }
});

root.addEventListener('toggle',e=>{if(e.target.matches('[data-overview-section="preparation"]'))ui.overviewPreparationOpen=e.target.open},true);
