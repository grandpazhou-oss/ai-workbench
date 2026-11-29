// 协调视图只引用原记录；列表、页签和筛选均不写入业务数据。
function coordOptions(items,value,all){return '<option value="">'+esc(all)+'</option>'+items.map(x=>'<option value="'+esc(x.value)+'"'+(x.value===value?' selected':'')+'>'+esc(x.label)+'</option>').join('')}
function coordProjects(){const obligations=new Set(coordAll().map(r=>r.projectId));return DB.projects.filter(p=>ui.coordArchived||p.archived!=='是'||obligations.has(p.id))}
function coordAll(){return coordinationActions(DB,{includeArchived:!!ui.coordArchived})}
function coordNormalizeFilters(rows){
 if(ui.actionProject&&ui.actionProject!=='__none__'&&!coordProjects().some(p=>p.id===ui.actionProject))ui.actionProject='';
 if(ui.actionOwner&&ui.actionOwner!=='__none__'&&!rows.some(r=>r.owner===ui.actionOwner))ui.actionOwner='';
}
function coordSorted(rows){return rows.slice().sort((a,b)=>(a.due||'9999-12-31').localeCompare(b.due||'9999-12-31')||a.key.localeCompare(b.key))}
function coordFiltered(rows,withStatus=true){
 return rows.filter(r=>(!ui.actionProject||(ui.actionProject==='__none__'?!r.projectId:r.projectId===ui.actionProject))&&
  (!ui.actionOwner||(ui.actionOwner==='__none__'?!r.owner:r.owner===ui.actionOwner))&&
  (!withStatus||!ui.actionCategory||r.category===ui.actionCategory)&&
  (!withStatus||(ui.actionStatus||'open')==='all'||((ui.actionStatus||'open')==='closed'?r.closed:!r.closed))&&
  (!withStatus||!ui.coordSearch||[r.title,r.detail,r.owner,projName(r.projectId),r.id].join(' ').toLowerCase().includes(ui.coordSearch.toLowerCase())));
}
function coordHeading(title,description,tools=''){return '<header class="coord-page-heading"><div><h2>'+esc(title)+'</h2><p class="lead">'+esc(description)+'</p></div>'+(tools?'<div class="tools">'+tools+'</div>':'')+'</header>'}
function coordFilters(rows,full=true){
 const owners=[...new Set(rows.map(r=>r.owner).filter(Boolean))].sort();
 const select=(name,label,items,value,all)=>'<label>'+esc(label)+'<select data-change="'+name+'" aria-label="'+esc(label)+'">'+coordOptions(items,value||'',all)+'</select></label>';
 return '<div class="coord-filters">'+select('action-project','关联项目',coordProjects().map(p=>({value:p.id,label:p.name+(p.archived==='是'?'（归档）':'')})).concat([{value:'__none__',label:'未关联项目'}]),ui.actionProject,'全部项目')+
  select('action-owner','原记录责任人',owners.map(o=>({value:o,label:o})).concat([{value:'__none__',label:'未指定责任人'}]),ui.actionOwner,'全部责任人')+
  (full?select('action-category','行动来源',['下一动作','待确认','里程碑','验收','复审','待决策'].map(c=>({value:c,label:c})),ui.actionCategory,'全部来源')+
   select('action-status','处理状态',[{value:'open',label:'未关闭'},{value:'closed',label:'已关闭'},{value:'all',label:'全部'}],ui.actionStatus||'open','选择状态')+
   '<label class="coord-search">搜索<input data-coord-search aria-label="搜索行动" placeholder="搜索事项、项目或责任人" value="'+esc(ui.coordSearch||'')+'"></label>':'')+
  '<label class="coord-check"><input type="checkbox" data-change="coord-archived"'+(ui.coordArchived?' checked':'')+'> 包含归档项目</label></div>';
}
function coordActionButton(r){
 if(r.action==='review')return actionButton('登记决定','add','data-t="reviews" data-pid="'+esc(r.projectId)+'"','sm');
 if(r.action==='params')return actionButton('补充规则','params','data-id="'+esc(r.projectId)+'"','sm');
 if(r.action==='project')return actionButton('查看条件','project','data-id="'+esc(r.projectId)+'"','sm');
 if(!r.closed&&QUICK_FIELDS[r.table])return actionButton('快捷更新','quick-edit','data-t="'+esc(r.table)+'" data-id="'+esc(r.id)+'"','sm');
 return actionButton(r.closed?'查看 / 更正':'处理原记录','edit','data-t="'+esc(r.table)+'" data-id="'+esc(r.id)+'"','sm');
}
function coordCards(rows,compact=false){
 const ref=today(),labels=['事项','项目','责任人','截止 / 复审日','状态','操作'];
 const headRow=!compact&&rows.length?'<div class="coord-list-head" aria-hidden="true">'+labels.map(x=>'<span>'+x+'</span>').join('')+'</div>':'';
 return '<div class="coord-actions'+(compact?' compact':'')+'">'+headRow+(coordSorted(rows).map(r=>{
  const p=DB.projects.find(p=>p.id===r.projectId),late=!r.closed&&r.due&&r.due<ref;
  return '<article class="coord-action" data-action-key="'+esc(r.key)+'">'+
   '<details class="coord-row-details"><summary aria-label="展开事项：'+esc(r.title)+'"><span class="coord-item-title">'+esc(r.title)+'</span><svg class="coord-chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></summary><div class="coord-row-expanded"><p>'+esc(r.title)+'</p>'+(r.detail?'<p>'+esc(r.detail)+'</p>':'')+'<p class="muted">原记录：'+esc((SCHEMA[r.table]||{}).sheet||'派生提醒')+(r.id?' · '+esc(r.id):'')+'</p></div></details>'+
   '<div class="coord-row-project" data-label="项目">'+(p?actionButton(p.name,'project','data-id="'+esc(p.id)+'"','coord-project-link'):'<span class="muted">未关联项目</span>')+(p&&p.archived==='是'?'<small>已归档</small>':'')+'</div>'+
   '<div class="coord-row-owner" data-label="责任人">'+esc(r.owner||'待确认')+'</div>'+
   '<div class="coord-row-date'+(late?' is-late':'')+'" data-label="截止 / 复审日">'+(r.due?'<time datetime="'+esc(r.due)+'">'+esc(r.due)+'</time>':'<span class="muted">待排期</span>')+'</div>'+
   '<div class="coord-row-status" data-label="状态">'+badge(r.closed?'已关闭':r.category)+(late?badge('逾期'):'')+'</div>'+
   '<div class="coord-row-action">'+coordActionButton(r)+'</div></article>';
 }).join('')||'<p class="coord-empty">没有符合条件的行动。</p>')+'</div>';
}
function actionsPage(){
 const rows=coordAll();coordNormalizeFilters(rows);const shown=coordFiltered(rows),open=rows.filter(r=>!r.closed);
 return '<div class="brand-actions-page">'+coordHeading('协调行动池','更新一次原记录，各处同步。仅需独立处理的问题才新增待确认事项。',actionButton('新增待确认事项','add','data-t="pending" data-pid="'+esc(ui.actionProject&&ui.actionProject!=='__none__'?ui.actionProject:'')+'"','pri'))+
  '<div class="coord-summary" aria-label="筛选前行动汇总"><span>筛选前汇总</span><span>未关闭 <strong>'+open.length+'</strong></span><span>逾期 <strong>'+open.filter(r=>r.due&&r.due<today()).length+'</strong></span><span>未指定责任人 <strong>'+open.filter(r=>!r.owner).length+'</strong></span><span>无截止 / 复审日 <strong>'+open.filter(r=>!r.due).length+'</strong></span></div>'+
  '<section class="coord-workspace">'+coordFilters(rows)+'<div class="coord-list-caption"><p aria-live="polite">当前显示 <strong>'+shown.length+'</strong> 条 · 按期限排序</p><span>展开事项可查看完整说明；关闭仍须填写原记录。</span></div>'+coordCards(shown)+'</section></div>';
}
function coordSection(title,t,rows,pid){return '<details class="coord-section"><summary>'+esc(title)+' <span class="coord-count">'+rows.length+'</span></summary><div class="tools">'+actionButton('新增'+SCHEMA[t].title,'add','data-t="'+t+'" data-pid="'+esc(pid)+'"','sm')+'</div>'+table(t,rows)+'</details>'}
const COORD_TABS=[['overview','推进概况'],['measurement','评估与测量'],['review','验收与决定'],['operations','运行与费用'],['history','历史版本']];
function projectPage(){
 const projects=DB.projects;if(!projects.length)return coordHeading('项目详情','登记项目后，在这里查看推进、测量和决定。')+'<div class="card coord-empty-project"><h3>从第一个项目开始</h3><p>项目负责人、下一动作与截止日将成为推进的起点。</p>'+actionButton('登记第一个项目','add','data-t="projects"','pri')+'</div>';
 const p=projects.find(p=>p.id===ui.detailProject)||projects.find(p=>p.archived!=='是')||projects[0];ui.detailProject=p.id;
 const g=gate(DB,p.id),c=g.calc,rows=coordinationActions(DB,{includeArchived:true}).filter(r=>r.projectId===p.id&&!r.closed&&r.table!=='projects');
 const linked=t=>DB[t].filter(r=>r.projectId===p.id),snapshots=linked('snapshots').filter(r=>num(r.part)===1);
 const tab=COORD_TABS.some(x=>x[0]===ui.projectTab)?ui.projectTab:'overview';
 const rules='<details class="coord-section coord-rule-details"><summary>全部条件与计算明细 <span class="coord-count">'+g.reasons.length+' 项待处理</span></summary>'+(g.reasons.length?'<ul>'+g.reasons.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<p>当前条件已齐备；决定仍须人工登记。</p>')+'<div class="tools">'+actionButton('规则与参数','params','data-id="'+esc(p.id)+'"')+actionButton('计时记录','project-timing','data-id="'+esc(p.id)+'"')+'</div><details><summary>计算过程</summary><div class="trace">'+esc(c.trace)+'</div></details></details>';
 const panels={
  overview:()=>'<section class="coord-section coord-project-actions"><div class="coord-heading"><h3>待推进行动 <span>'+rows.length+'</span></h3>'+actionButton('新增待确认事项','add','data-t="pending" data-pid="'+esc(p.id)+'"','sm')+'</div>'+coordCards(rows)+'</section>'+coordSection('里程碑','milestones',linked('milestones'),p.id)+coordSection('待确认事项（含已关闭）','pending',linked('pending'),p.id)+coordSection('关联需求','requirements',linked('requirements'),p.id),
  measurement:()=>evaluationPanel(p)+'<div class="coord-panel-intro"><p>完整流程测量、适用版本和计算口径沿用原记录。</p><div class="tools">'+actionButton('计时记录','project-timing','data-id="'+esc(p.id)+'"','pri')+actionButton('规则与参数','params','data-id="'+esc(p.id)+'"')+'</div></div>'+coordSection('测量批次','batches',linked('batches'),p.id)+rules,
  review:()=>'<div class="coord-panel-intro"><p>系统建议最高为可提交评审；确认和批准均为人工登记。</p><div class="tools">'+actionButton('新增验收记录','add','data-t="acceptance" data-pid="'+esc(p.id)+'"','pri')+actionButton('登记人工决定','add','data-t="reviews" data-pid="'+esc(p.id)+'"')+'</div></div>'+coordSection('验收记录（含历史版本）','acceptance',linked('acceptance'),p.id)+coordSection('人工决定（保留更正链）','reviews',linked('reviews'),p.id)+rules,
  operations:()=>linked('apps').map(appPublication).join('')+coordSection('应用运行台账','apps',linked('apps'),p.id)+coordSection('费用原记录','costs',linked('costs'),p.id)+coordSection('财务确认','finance',linked('finance'),p.id),
  history:()=>'<section class="coord-section"><div class="coord-heading"><h3>冻结版本 <span>'+snapshots.length+'</span></h3>'+actionButton('冻结当前版本','freeze','data-id="'+esc(p.id)+'"','pri')+'</div><p class="muted">保留生成时的内容以供复核；离线快照不代表不可篡改证据。</p>'+(snapshots.map(s=>'<div class="it"><span>'+esc(s.asOf+' · '+s.reason)+'</span>'+actionButton('查看','view-snapshot','data-id="'+esc(s.snapshotId)+'"','sm')+actionButton('导出JSON','export-snapshot','data-id="'+esc(s.snapshotId)+'"','sm')+'</div>').join('')||'<p class="coord-empty">暂无冻结版本</p>')+'</section>'
 };
 return '<div class="brand-project-page"><header class="coord-page-heading coord-detail-heading"><div class="coord-detail-identity"><p class="coord-detail-kicker">项目详情 <span aria-hidden="true">/</span> '+esc(p.id)+'</p><div class="coord-project-title"><h2>'+esc(p.name)+'</h2>'+badge(p.stage)+(p.archived==='是'?badge('已归档'):'')+'</div><p class="coord-project-meta"><span>'+esc(p.dept||'部门待补充')+'</span><span>业务负责人 '+esc(p.businessOwner||'待补充')+'</span><span>推进负责人 '+esc(p.owner||'待补充')+'</span></p></div><div class="coord-detail-tools"><label class="coord-project-select">选择项目<select data-change="detail-project" aria-label="选择项目">'+projects.map(x=>'<option value="'+esc(x.id)+'"'+(x.id===p.id?' selected':'')+'>'+esc(x.name)+(x.archived==='是'?'（归档）':'')+'</option>').join('')+'</select></label><div class="tools">'+actionButton('编辑项目 / 阶段','edit','data-t="projects" data-id="'+esc(p.id)+'"')+actionButton(p.archived==='是'?'恢复项目':'归档项目','archive','data-id="'+esc(p.id)+'"','coord-tertiary')+'</div></div></header>'+
  '<section class="coord-project"><div class="coord-project-focus"><section class="coord-next"><span class="coord-eyebrow">'+brandIcon('arrow-right')+' 下一动作</span><h4>'+esc(p.nextAction||'待补充下一动作')+'</h4><div class="coord-next-bottom"><div class="coord-next-facts"><span>下一动作负责人 <strong>'+esc(p.nextActionOwner||'待确认')+'</strong></span><span>截止日 <strong>'+esc(p.nextDue||'待补充')+'</strong></span></div>'+actionButton('更新推进安排','quick-edit','data-t="projects" data-id="'+esc(p.id)+'"','sm pri')+'</div></section><section class="coord-blockers"><div class="coord-heading"><h4>'+(g.reasons.length?'当前阻断与待确认':'当前准备状态')+'</h4><span class="coord-count">'+g.reasons.length+' 项</span></div><p class="coord-blocker-summary">'+esc(g.reasons[0]||'准备条件已齐备，请核对人工决定。')+'</p><details class="coord-blocker-all"><summary>查看完整条件与依据</summary>'+(g.reasons.length?'<ul>'+g.reasons.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<p>当前没有待处理条件。</p>')+'<div class="tools">'+actionButton('规则与参数','params','data-id="'+esc(p.id)+'"','sm')+actionButton('计时记录','project-timing','data-id="'+esc(p.id)+'"','sm')+'</div></details></section></div>'+
  runningAssessments(DB,p).map(x=>'<p class="flag">'+esc(x.app.name)+' · 当前使用 '+esc(releaseStatus(x.app,x.release))+'</p>').join('')+
  '<div class="coord-status-strip"><section><h4>效率测量</h4><p><strong>'+f1(c.b)+' → '+f1(c.t)+'</strong> 分钟 / 件</p><small>缩短率 '+pct(c.short)+(c.provisional?'（暂估）':'')+' · 有效件 '+c.nB+' / '+c.nR+'</small></section><section><h4>验收与系统建议</h4><p>'+badge(g.result)+'</p><small>验收：'+esc(g.acceptance.status)+' · 测量不等于批准</small></section><section><h4>当前人工决定</h4><p>'+badge(g.decision.label)+'</p><small>人员身份及授权由人工核验</small></section></div>'+
  '<details class="coord-project-reference"><summary>项目资料 · '+esc(p.id)+'</summary><dl><div><dt>业务范围</dt><dd>'+esc(p.scope||'待补充')+'</dd></div><div><dt>项目版本</dt><dd>'+esc(p.version||'待补充')+'</dd></div><div><dt>部门</dt><dd>'+esc(p.dept||'待补充')+'</dd></div></dl></details></section>'+
  '<div class="coord-tabs" role="tablist" aria-label="项目内容">'+COORD_TABS.map(x=>'<button type="button" role="tab" id="project-tab-'+x[0]+'" data-act="project-tab" data-tab="'+x[0]+'" aria-controls="project-panel" aria-selected="'+(tab===x[0])+'" tabindex="'+(tab===x[0]?'0':'-1')+'">'+x[1]+'</button>').join('')+'</div><section id="project-panel" class="coord-tab-panel" role="tabpanel" aria-labelledby="project-tab-'+tab+'" tabindex="0">'+panels[tab]()+'</section></div>';
}
PAGES.project=projectPage;PAGES.actions=actionsPage;
root.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;
 if(b.dataset.act==='project'){ui.detailProject=b.dataset.id;ui.projectTab='overview';cur='project';render();window.scrollTo(0,0)}
 else if(b.dataset.act==='project-tab'){ui.projectTab=b.dataset.tab;render();pageEl.querySelector('[data-act="project-tab"][data-tab="'+ui.projectTab+'"]').focus()}
 else if(b.dataset.act==='project-timing'){ui.tProj=b.dataset.id;const p=DB.projects.find(x=>x.id===ui.tProj);ui.batch=evaluationFor(DB,p)?.batchId||p?.activeBatch||'';cur='timing';render();window.scrollTo(0,0)}

});
root.addEventListener('keydown',e=>{const tab=e.target.closest('[data-act="project-tab"]');if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const i=COORD_TABS.findIndex(x=>x[0]===tab.dataset.tab),n=e.key==='Home'?0:e.key==='End'?COORD_TABS.length-1:(i+(e.key==='ArrowRight'?1:-1)+COORD_TABS.length)%COORD_TABS.length;ui.projectTab=COORD_TABS[n][0];render();pageEl.querySelector('[data-act="project-tab"][data-tab="'+ui.projectTab+'"]').focus()});
root.addEventListener('change',e=>{const el=e.target,map={'detail-project':'detailProject','action-project':'actionProject','action-owner':'actionOwner','action-category':'actionCategory','action-status':'actionStatus'};
 if(map[el.dataset.change]){const name=el.dataset.change;ui[map[name]]=el.value;if(name==='detail-project')ui.projectTab='overview';render();pageEl.querySelector('[data-change="'+name+'"]').focus()}
 else if(el.dataset.change==='coord-archived'){ui.coordArchived=el.checked;ui.actionProject='';ui.actionOwner='';render();pageEl.querySelector('[data-change="coord-archived"]').focus()}
});
root.addEventListener('input',e=>{const el=e.target;if(!el.hasAttribute('data-coord-search'))return;const pos=el.selectionStart;ui.coordSearch=el.value;render();const input=pageEl.querySelector('[data-coord-search]');if(input){input.focus();input.setSelectionRange(pos,pos)}});
