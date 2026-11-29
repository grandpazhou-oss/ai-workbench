// 只读投影：所有操作仍编辑原业务记录，不保存第二套行动数据。
function coordinationActions(db,{includeArchived=false}={}){
 const rows=[],text=v=>v==null?'':String(v),date=v=>validDate(normDate(v))?normDate(v):'';
 const projects=new Map(db.projects.map(p=>[p.id,p]));
 const visible=pid=>!pid||includeArchived||!projects.get(pid)||projects.get(pid).archived!=='是';
 const add=(table,r,projectId,title,owner,due,closed,category,detail,action='edit',kind=table)=>{
  if(!visible(projectId)&&table!=='apps'&&!(table==='pending'&&r.major==='是'&&!closed))return;
  rows.push({key:JSON.stringify([kind,text(r.id)]),table,id:text(r.id),projectId:text(projectId),title:text(title),owner:text(owner),due:date(due),closed:!!closed,category,detail:text(detail),action});
 };
 for(const p of db.projects){
  if(!visible(p.id))continue;
  const missing=[blank(p.nextAction)?'下一动作待补充':'',!date(p.nextDue)?'截止日待补充':'',blank(p.nextActionOwner)?'下一动作负责人待确认':''].filter(Boolean);
  add('projects',p,p.id,p.nextAction||'补充项目下一动作',p.nextActionOwner,p.nextDue,false,'下一动作',missing.join('；'));
 }
 for(const r of db.pending){
  const closed=pendingClosed(r),notes=[r.status==='搁置'?'已登记搁置，仍未关闭':'',r.status==='已确认'&&!closed?'关闭待核验：须有唯一主责任人、真实关闭日期和有效结论':'',r.major==='是'?'重大问题':'',blank(r.owner)?'主责任人待补充':'',!date(r.due)?'截止日待补充':''];
  add('pending',r,r.projectId,r.item||'待确认事项',r.owner,r.due,closed,'待确认',notes.filter(Boolean).join('；'));
 }
 for(const r of db.milestones){
  const closed=DateService.fact(r.actualEnd);
  add('milestones',r,r.projectId,r.name||'里程碑',r.owner,r.planEnd,closed,'里程碑',[closed?'实际完成 '+date(r.actualEnd):'计划节点，完成情况以原记录为准',!date(r.planEnd)?'计划完成日待补充':'',blank(r.owner)?'负责人待补充':''].filter(Boolean).join('；'));
 }
 for(const r of db.apps){
  const obligation=runtimeObligation(r);if(!obligation)continue;
  add('apps',r,r.projectId,(r.name||'应用')+'：'+obligation.kind,r.owner,obligation.due,false,'复审',[r.status?'运行状态：'+r.status:'运行状态待补充',!date(r.reviewDate)?'复审日期待补充':'复审后请在原记录登记新的复审日期和更新说明',blank(r.owner)?'运行负责人待补充':''].filter(Boolean).join('；'));
 }
 for(const p of db.projects){
  if(!visible(p.id))continue;
  const g=gate(db,p.id),version=g.acceptance.version;
  const current=currentAcceptance(db,p.id,version),effective=new Map(current.rows.map(r=>[r.checkpointId||JSON.stringify([r.item,r.check]),r]));
  const candidates=db.acceptance.filter(r=>registered(r)&&r.projectId===p.id&&(!version||r.version===version||blank(r.version))),groups=new Map();
  for(const r of candidates){const key=JSON.stringify([r.version||'',r.item,r.check]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)}
  const required=steps((db.params.find(r=>r.id===p.id)||{}).requiredChecks);
  for(const list of groups.values()){
   const first=list[0],known=!!version&&first.version===version,key=first.checkpointId||JSON.stringify([first.item,first.check]);
   const selected=known?effective.get(key):null,replaced=new Set(list.map(r=>r.supersedesId).filter(Boolean));
   const heads=list.filter(r=>!replaced.has(r.id)),check=latestRecord(list);
   for(const r of selected?[selected]:(heads.length?heads:list)){
    const confirmed=known&&!!selected&&!recordProblems('acceptance',r).length&&!!r.confirmer&&DateService.fact(r.date);
    const closed=confirmed&&(r.status==='通过'||r.status==='不适用'&&!required.includes(r.item)&&goodEvidence(r.naReason));
    const notes=[!known?'适用版本待核验':'适用版本：'+version,!selected&&known?check.reason:'',r.status?'原状态：'+r.status:'状态待补充',...recordProblems('acceptance',r),r.status==='不适用'&&required.includes(r.item)?'必过验收项不能用不适用代替通过':''];
    // 确认日期不是计划截止日；没有单独的验收截止字段，保持待排期。
    add('acceptance',r,p.id,(r.item||'验收')+'：'+(r.check||'检查点待补充'),r.confirmer,'',closed,'验收',notes.filter(Boolean).join('；'));
   }
  }
  const reviewReady=g.decision.valid?g:gate(db,p.id,'',settingOf(db,'报告截至日'),true);
  if(reviewReady.result==='可提交评审'&&!g.decision.valid){
   add('reviews',{id:p.id},p.id,'登记人工决定：'+p.name,'','',false,'待决策','评审准备条件已齐备；当前人工决定：'+g.decision.label+'。决定人、日期及范围须人工登记。','review','decision');
   rows[rows.length-1].id='';
  }
 }
 return rows;
}

function coordinationWeek(referenceDate,offset=0){
 const reference=normDate(referenceDate);
 if(!validDate(reference)||!Number.isSafeInteger(offset))throw new Error('周视图需要真实管理基准日和整数周偏移');
 const d=new Date(reference+'T00:00:00Z'),day=(d.getUTCDay()+6)%7;
 const startMs=d.getTime()+(offset*7-day)*86400000;
 const days=Array.from({length:7},(_,i)=>{const value=new Date(startMs+i*86400000);if(!Number.isFinite(value.getTime()))throw new Error('周视图日期超出支持范围');const iso=value.toISOString().slice(0,10);if(!validDate(iso))throw new Error('周视图日期超出支持范围');return iso});
 return {start:days[0],end:days[6],days};
}
