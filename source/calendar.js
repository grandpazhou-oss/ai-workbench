const CALENDAR_CATEGORIES = ['下一动作','待确认','里程碑','SOP复审','待决策','验收'];
const CALENDAR_NO_DEPARTMENT='__aiwb_no_department__';
function calendarDepartment(project,app=null) {
  const projectDept=String(project?.dept||'').trim(),applicationDept=String(app?.dept||'').trim();
  const dept=app?applicationDept||projectDept:projectDept;
  return {dept,projectDept,applicationDept,
    departmentSource:app&&applicationDept?'应用适用部门':dept?(app?'回退来源项目':'来源项目部门'):'未指定部门'};
}
function calendarDepartmentMatches(dept,filter) {
  return !filter||(filter===CALENDAR_NO_DEPARTMENT?!dept:dept===filter);
}
function calendarProjection(db,reference=DateService.businessDay()) {
  const projects = new Map(db.projects.map(p=>[p.id,p])),apps = new Map(db.apps.map(a=>[a.id,a]));
  const events = [];
  function add(table,row,projectId,role,title,owner,start,end,category,layer,closed=false,target=null) {
    const project=projects.get(projectId),app=table==='apps'?row:table==='releases'?apps.get(row.appId):null;
    const department=calendarDepartment(project,app),first=normDate(start),last=normDate(end||start);
    const invalid=!!(first||last)&&(!validDate(first)||!validDate(last)||last<first);
    const notOccurred=layer==='history'&&!invalid&&!!first&&!DateService.fact(last);
    const sourceId=row.id,eventId=JSON.stringify([table,sourceId,role]);
    const due=['截止','SOP复审日期','待决策'].includes(role);
    const overdue=due&&!closed&&!invalid&&!!last&&last<reference;
    const archived=project?.archived==='是',persistent=table==='apps'||table==='pending'&&row.major==='是'&&!closed;
    const status=invalid||notOccurred?'待核验':closed?'已登记完成':overdue?'逾期':!first?'待排期':'待处理';
    events.push({eventId,sourceTable:table,sourceId,projectId,dateRole:role,title,owner:owner||'',...department,
      projectName:project?.name||'',appId:app?.id||'',
      startDate:invalid||notOccurred?'':first,endDateInclusive:invalid||notOccurred?'':last,
      category,layer,status,closed,overdue,archived,persistent,workKey:JSON.stringify([table,sourceId]),due,
      issues:invalid?['日期无效，原值 '+(start||'—')+' 至 '+(end||'—')]:notOccurred?['事实尚未发生，原值 '+last]:[],
      target:target||{action:'record',table,id:sourceId,projectId}});
  }
  for(const p of db.projects)add('projects',p,p.id,'截止',p.nextAction||'补充下一动作 · '+p.name,p.nextActionOwner,p.nextDue,'','下一动作','work');
  for(const r of db.pending){
    const closed=pendingClosed(r);
    add('pending',r,r.projectId,'截止',r.item,r.owner,r.due,'','待确认','work',closed);
    if(r.closedDate)add('pending',r,r.projectId,'实际关闭',r.item,r.owner,r.closedDate,'','待确认','history',closed);
  }
  for(const r of db.milestones){
    const closed=DateService.fact(r.actualEnd);
    add('milestones',r,r.projectId,'计划区间',r.name,r.owner,r.planStart,r.planEnd,'里程碑','work',closed);
    add('milestones',r,r.projectId,'截止',r.name,r.owner,r.planEnd,'','里程碑','work',closed);
    if(r.actualEnd)add('milestones',r,r.projectId,'实际完成',r.name,r.owner,r.actualEnd,'','里程碑','history',closed);
  }
  for(const a of db.apps){
    const obligation=runtimeObligation(a);
    if(obligation)add('apps',a,a.projectId,'SOP复审日期',a.name+' · '+obligation.kind,a.owner,obligation.due,'','SOP复审','work');
    if(a.releaseDate&&!db.releases.some(r=>r.legacyAppId===a.id))add('apps',a,a.projectId,'旧版发布日期',a.name+' · 旧发布来源',a.owner,a.releaseDate,'','发布','history',true);
  }
  for(const r of db.releases){
    const a=db.apps.find(a=>a.id===r.appId);
    if(a)add('releases',r,a.projectId,'登记发布日期',a.name+' '+r.version,a.owner,r.releaseDate,'','发布','history',true);
  }
  for(const b of db.batches)for(const [role,start,end,layer] of [
    ['基线窗口','baseStart','baseEnd','measurement'],['试用窗口','trialStart','trialEnd','measurement'],
    ['业务量期间','volumeStart','volumeEnd','volume']
  ])if(b[start]||b[end])add('batches',b,b.projectId,role,b.name+' · '+role,'',b[start],b[end],'测量',layer);
  for(const r of formalRows(db,'acceptance'))if(r.date)add('acceptance',r,r.projectId,'验收确认',r.check,r.confirmer,r.date,'','验收','history',true);
  for(const r of formalRows(db,'reviews'))if(r.date)add('reviews',r,r.projectId,'人工决定',r.decision||'评审记录',r.decider,r.date,'','决定','history',true);
  for(const r of coordinationActions(db,{includeArchived:true}).filter(r=>r.category==='待决策')){
    const p=projects.get(r.projectId);
    add('projects',p,p.id,'待决策',r.title,'','','','待决策','work',false,{action:'new-decision',projectId:p.id});
  }
  return events;
}
function calendarFilter(rows,f) {
  return rows.filter(r=>{
    const archive=f.archive||'active';
    if(archive==='archived'&&!r.archived||archive==='active'&&r.archived&&!r.persistent)return false;
    if(!r.issues.length&&(r.layer==='history'&&!f.history||r.layer==='measurement'&&!f.measurement||r.layer==='volume'&&!f.volume))return false;
    if(f.category&&r.category!==f.category||f.project&&r.projectId!==f.project||!calendarDepartmentMatches(r.dept,f.dept)||
      f.owner&&(f.owner==='__empty__'?!!r.owner:r.owner!==f.owner)||f.status&&r.status!==f.status)return false;
    const query=(f.search||'').trim().toLowerCase();
    return !query||[r.title,r.owner,r.dept,r.dateRole,r.sourceId,r.projectId].join(' ').toLowerCase().includes(query);
  });
}
const intersects = (event,from,to) => !!event.startDate&&event.startDate<=to&&event.endDateInclusive>=from;
const distinctWork = rows => new Set(rows.map(r=>r.workKey)).size;
function calendarRanges(day,view) {
  if(view!=='month')return coordinationWeek(day);
  const start=day.slice(0,7)+'-01',date=new Date(start+'T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+1);
  return {start,end:DateService.add(date.toISOString().slice(0,10),-1)};
}
function calendarSummaries(rows,range) {
  return {
    due:distinctWork(rows.filter(r=>r.due&&intersects(r,range.start,range.end))),
    previous:rows.filter(r=>r.overdue&&r.endDateInclusive<range.start),
    undated:rows.filter(r=>!r.startDate&&!r.issues.length&&!r.closed&&r.layer==='work'),
    problems:rows.filter(r=>r.issues.length)
  };
}
function calendarPreferences() {
  if(ui.calendar)return ui.calendar;
  let saved={};
  try{saved=JSON.parse(localStorage.getItem('aiwb.v12.calendar.'+meta.datasetId)||'{}')||{};}catch(_){}
  const day=DateService.businessDay();
  const filters=Object.fromEntries(['project','dept','owner','category','status','archive','search'].map(k=>[k,typeof saved.filters?.[k]==='string'?saved.filters[k]:'']));
  for(const k of ['history','measurement','volume','reference'])filters[k]=saved.filters?.[k]===true;
  return ui.calendar={view:['month','week','agenda'].includes(saved.view)?saved.view:innerWidth<=700?'agenda':'month',
    day:validDate(saved.day)?saved.day:day,filters,selected:'',bucket:'day'};
}
function saveCalendarPreferences() {
  const {view,day,filters}=calendarPreferences();
  try{localStorage.setItem('aiwb.v12.calendar.'+meta.datasetId,JSON.stringify({view,day,filters}));}catch(_){}
}
let calendarMount=null, calendarVisibleRows=[];
function calendarDestroy(){if(calendarMount){calendarMount.destroy();calendarMount=null;}}
function calendarSelect(name,label,values,value){
  return '<label>'+esc(label)+'<select data-cal-filter="'+name+'"><option value="">全部</option>'+
    values.map(x=>{const [id,title]=Array.isArray(x)?x:[x,x];return '<option value="'+esc(id)+'"'+(value===id?' selected':'')+'>'+esc(title)+'</option>';}).join('')+'</select></label>';
}
function calendarDisplayRows(rows){
  const intervals=new Set(rows.filter(r=>r.dateRole==='计划区间'&&r.startDate).map(r=>r.workKey));
  return rows.filter(r=>!(r.sourceTable==='milestones'&&r.dateRole==='截止'&&r.startDate&&intervals.has(r.workKey)));
}
function calendarRow(r) {
  return '<button type="button" class="calendar-item" data-act="cal-event" data-event="'+esc(r.eventId)+'"><span>'+esc(r.title)+'</span><small>'+
    esc(r.dateRole+' · '+r.status+' · '+(r.owner||'负责人待确认'))+'</small></button>';
}
function calendarDetails(r) {
  return '<div class="calendar-event-details"><h3>'+esc(r.title)+'</h3><dl class="record-detail">'+
    [['状态',r.status],...(r.projectName?[['来源项目',r.projectName]]:[]),
      ...(r.appId?[['应用适用部门',r.applicationDept||'未指定部门']]:[]),
      ...(r.projectName?[['来源项目部门',r.projectDept||'未指定部门']]:[]),
      ['本事项筛选部门',r.dept||'未指定部门'],['部门归属来源',r.departmentSource],['负责人',r.owner||'待确认'],['日期含义',r.dateRole],
      ['日程',r.startDate?(r.startDate===r.endDateInclusive?r.startDate:r.startDate+' 至 '+r.endDateInclusive):'未排期'],
      ['原记录',SCHEMA[r.sourceTable].sheet+' '+r.sourceId]].map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>').join('')+
    '</dl>'+(r.issues.length?'<p class="flag">'+esc(r.issues.join('；'))+'</p>':'')+
    '<div class="tools">'+actionButton(r.target.action==='new-decision'?'登记人工决定':'打开原记录','cal-open','data-event="'+esc(r.eventId)+'"','pri')+
    (r.projectId?actionButton('查看关联项目','cal-project','data-event="'+esc(r.eventId)+'"'):'')+'</div></div>';
}
function calendarPanel(rows,state,summary) {
  const selected=rows.find(r=>r.eventId===state.selected);
  const bucket=state.bucket,items=bucket==='day'?calendarDisplayRows(rows).filter(r=>intersects(r,state.day,state.day)):summary[bucket]||[];
  const label={day:state.day,previous:'此前逾期',undated:'待排期',problems:'数据问题'}[bucket];
  return '<section class="calendar-details" aria-label="事项详情"><div class="tools"><h3>'+esc(label)+' · '+items.length+' 项</h3>'+
    actionButton('关闭详情','cal-close')+'</div>'+
    (state.notice?'<p class="flag">'+esc(state.notice)+'</p>':'')+(selected?calendarDetails(selected):'')+(items.length?items.map(calendarRow).join(''):'<p class="muted">该范围暂无事项</p>')+'</section>';
}
function calendarMonthlyCosts(day,filters){
  if(filters.owner||filters.status||(filters.category&&filters.category!=='费用'))return '';
  const month=day.slice(0,7),query=(filters.search||'').trim().toLowerCase();
  const costs=DB.costs.filter(r=>{
    const p=DB.projects.find(x=>x.id===r.projectId);
    return r.month===month&&(!filters.project||r.projectId===filters.project)&&calendarDepartmentMatches(calendarDepartment(p).dept,filters.dept)&&
      (filters.archive==='all'||(filters.archive==='archived')===(p?.archived==='是'))&&
      (!query||[r.note,r.type,r.projectId,p?.name].join(' ').toLowerCase().includes(query));
  });
  if(!costs.length)return '';
  const g=costGroups({costs});
  return '<details class="calendar-cost-summary"><summary>'+esc(month)+' 费用摘要 · '+costs.length+' 条</summary>'+
    '<ul>'+g.money.map(x=>'<li>'+esc(x.key)+' · 已知小计 '+(x.known?f1(x.total):'未知')+' · 缺失 '+x.missing+'</li>').join('')+'</ul></details>';
}
function calendarPage() {
  const s=calendarPreferences(),f=s.filters,reference=f.reference?today():DateService.businessDay();
  const all=calendarProjection(DB,reference);
  const rows=calendarFilter(all,f),range=calendarRanges(s.day,s.view),summary=calendarSummaries(rows,range);
  calendarVisibleRows=rows;
  if(s.selected&&!rows.some(r=>r.eventId===s.selected)){s.notice='事项已失效或不再符合当前筛选';s.selected='';}
  const unique=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
  const departments=unique(all.map(r=>r.dept)),invalidDepartment=!!f.dept&&f.dept!==CALENDAR_NO_DEPARTMENT&&!departments.includes(f.dept);
  const departmentOptions=[[CALENDAR_NO_DEPARTMENT,'未指定部门'],...departments,...(invalidDepartment?[[f.dept,f.dept+'（当前筛选已失效）']]:[])];
  const title=s.view==='month'?s.day.slice(0,7):range.start+' 至 '+range.end;
  const agenda=s.view==='agenda'?'<div class="calendar-agenda"><div class="calendar-daybar">'+range.days.map(d=>
    '<button type="button" class="btn" aria-pressed="'+(d===s.day)+'" data-act="cal-day" data-day="'+d+'">'+d.slice(5)+'</button>').join('')+
    '</div>'+range.days.map(d=>{
      const dayRows=calendarDisplayRows(rows).filter(r=>intersects(r,d,d));
      return '<section class="agenda-day" data-agenda-day="'+d+'"><h3>'+d+' <span>'+dayRows.length+' 项</span></h3>'+
        (dayRows.length?dayRows.map(calendarRow).join(''):'<p class="muted">无事项</p>')+'</section>';
    }).join('')+'</div>':'<div id="calendar-grid" aria-label="推进日历"></div>';
  return '<div class="calendar-page'+(s.panelOpen?' calendar-panel-open':'')+'">'+
    '<header class="calendar-title"><div><h2>推进日历</h2><p class="muted">'+esc(f.reference?'按管理参考日期计算提醒；事项状态来自当前记录。':'逾期基准为本机时钟的上海业务日。')+' '+esc(reference)+'</p></div>'+
    '<div class="tools">'+[['month','月'],['week','周'],['agenda','议程']].map(([key,label])=>
      '<button type="button" class="btn" data-act="cal-view" data-view="'+key+'" aria-pressed="'+(s.view===key)+'">'+label+'</button>').join('')+'</div></header>'+
    '<div class="calendar-toolbar tools">'+actionButton('上一期','cal-prev')+'<strong>'+esc(title)+'</strong>'+actionButton('下一期','cal-next')+
    actionButton('今天','cal-today')+'<label>跳转日期 <input type="date" data-cal-day value="'+s.day+'"></label></div>'+
    '<details class="calendar-filter"'+(s.filtersOpen?' open':'')+'><summary>筛选与图层</summary><div class="calendar-filters">'+
    calendarSelect('project','项目',DB.projects.map(p=>[p.id,p.name]),f.project)+calendarSelect('dept','部门',departmentOptions,f.dept)+
    calendarSelect('owner','负责人',[['__empty__','待确认'],...unique(all.map(r=>r.owner))],f.owner)+
    calendarSelect('category','类型',[...CALENDAR_CATEGORIES,'测量','发布','决定','费用'],f.category)+
    calendarSelect('status','状态',['待处理','逾期','待排期','待核验','已登记完成'],f.status)+
    '<label>归档范围<select data-cal-filter="archive">'+[['active','未归档及持续运行责任'],['all','全部项目'],['archived','仅归档项目']].map(([k,label])=>'<option value="'+k+'"'+((f.archive||'active')===k?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
    '<label>搜索<input data-cal-filter="search" type="search" value="'+esc(f.search)+'" placeholder="事项、编号或负责人"></label></div><div class="tools">'+
    [['history','历史事实'],['measurement','测量窗口'],['volume','业务量期间'],['reference','管理参考日']].map(([k,label])=>'<label><input type="checkbox" data-cal-filter="'+k+'"'+(f[k]?' checked':'')+'> '+label+'</label>').join('')+'</div></details>'+
    (invalidDepartment?'<p class="flag" role="status">当前部门筛选已失效：'+esc(f.dept)+'。未自动更换部门，请重新选择。</p>':'')+
    '<div class="calendar-summary tools"><strong>当前筛选 · 期间到期 '+summary.due+' 项</strong>'+
    [['previous','此前逾期'],['undated','待排期'],['problems','数据问题']].map(([k,label])=>actionButton(label+' '+distinctWork(summary[k]),'cal-bucket','data-bucket="'+k+'"','sm')).join('')+
    '<small>此前逾期早于所选期间；月内到期按业务事项去重。</small></div>'+
    '<div class="calendar-workspace">'+agenda+calendarPanel(rows,s,summary)+'</div>'+calendarMonthlyCosts(s.day,f)+'</div>';
}
function mountCalendar() {
  const el=document.getElementById('calendar-grid');
  if(!el||!globalThis.FullCalendar)return;
  const state=calendarPreferences();
  calendarMount=new FullCalendar.Calendar(el,{
    initialView:state.view==='month'?'dayGridMonth':'dayGridWeek',initialDate:state.day,now:DateService.businessDay(),
    timeZone:'UTC',locale:'zh-cn',firstDay:1,headerToolbar:false,editable:false,selectable:false,height:'auto',dayMaxEvents:innerWidth<=700?1:3,
    events:calendarDisplayRows(calendarVisibleRows).filter(r=>r.startDate).map(r=>({
      id:r.eventId,title:r.title,start:r.startDate,end:DateService.add(r.endDateInclusive,1),allDay:true,interactive:true,
      color:r.overdue?'#982c33':r.closed?'#59677b':'#176299',contrastColor:'#ffffff',classNames:[r.closed?'cal-complete':'cal-normal'],extendedProps:{label:r.title+' · '+r.startDate+' · '+r.status}
    })),
    eventContent(info){
      const span=document.createElement('span');span.className='calendar-event-text';span.textContent=info.event.title;
      return {domNodes:[span]};
    },
    eventDidMount(info){info.el.setAttribute('aria-label',info.event.extendedProps.label);},
    eventClick(info){const id=info.event.id;const day=info.el.closest('[data-date]')?.dataset.date;queueMicrotask(()=>chooseCalendarEvent(id,day));},
    moreLinkContent(info){return '＋'+info.num+'项';},
    dateClick(info){queueMicrotask(()=>selectCalendarDay(info.dateStr));},
    moreLinkClick(info){queueMicrotask(()=>selectCalendarDay(info.date.toISOString().slice(0,10)));},
    dayCellTopContent(info){
      const day=info.date.toISOString().slice(0,10),today=day===DateService.businessDay();
      const button=document.createElement('button');button.type='button';button.className='calendar-date-button'+(today?' is-today':'');
      button.textContent=String(Number(day.slice(8)))+'日';button.setAttribute('aria-label',day+(today?' 今天':''));
      button.addEventListener('click',e=>{e.stopPropagation();queueMicrotask(()=>selectCalendarDay(day));});
      return {domNodes:[button]};
    },
    dayCellClass(info){return info.date.toISOString().slice(0,10)===state.day?'calendar-selected-day':'';}
  });
  calendarMount.render();
}
function refreshCalendar(selector) {
  saveCalendarPreferences();render();if(selector)pageEl.querySelector(selector)?.focus({preventScroll:true});
}
function selectCalendarDay(day) {
  if(!validDate(day))return;
  Object.assign(calendarPreferences(),{day,selected:'',bucket:'day',panelOpen:true});
  refreshCalendar();
  (pageEl.querySelector('.calendar-details button')||pageEl.querySelector('[data-cal-day]'))?.focus({preventScroll:true});
}
function chooseCalendarEvent(id,day) {
  const r=calendarVisibleRows.find(r=>r.eventId===id);
  if(!r){toast('事项已失效');return;}
  const s=calendarPreferences();
  if(day&&validDate(day))s.day=day;
  else if(r.startDate&&!intersects(r,s.day,s.day)&&s.bucket==='day')s.day=r.startDate;
  s.selected=id;s.notice='';s.panelOpen=true;refreshCalendar('[data-act="cal-open"]');
}
const NavigationService=Object.freeze({
  open(r,projectOnly=false){
    const target=r.target;
    if(projectOnly){
      if(!DB.projects.some(p=>p.id===r.projectId)){toast('关联项目已失效');return;}
      ui.calendarReturn={datasetId:meta.datasetId,scroll:window.scrollY,eventId:r.eventId};
      ui.detailProject=r.projectId;ui.projectTab='overview';cur='project';render();window.scrollTo(0,0);pageEl.focus();
    }else if(target.action==='new-decision'){
      if(!DB.projects.some(p=>p.id===target.projectId)){toast('关联项目已失效');return;}
      openForm('reviews',null,target.projectId);
    }else{
      const row=DB[target.table]?.find(x=>x.id===target.id);
      if(!row){calendarPreferences().selected='';refreshCalendar();toast('原记录已失效');return;}
      openForm(target.table,row,row.projectId||'');
    }
  },
  back(){
    const saved=ui.calendarReturn;if(saved?.datasetId!==meta.datasetId)return;
    cur='week';ui.calendarReturn=null;refreshCalendar();window.scrollTo(0,saved.scroll);
    const button=pageEl.querySelector('[data-act="cal-open"]')||pageEl.querySelector('[data-act="cal-today"]');
    button?.focus({preventScroll:true});
  }
});
function moveCalendar(step) {
  const s=calendarPreferences();
  if(s.view==='month'){
    const d=new Date(s.day.slice(0,7)+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+step);
    s.day=d.toISOString().slice(0,10);
  }else s.day=DateService.add(s.day,step*7);
  s.selected='';s.bucket='day';
}
function openCalendarTarget(button,projectOnly) {
  const row=calendarVisibleRows.find(r=>r.eventId===button.dataset.event);
  if(row)NavigationService.open(row,projectOnly);else toast('事项已失效');
}
Object.assign(UI_ACTIONS,{
  'cal-back':()=>NavigationService.back(),
  'cal-event':b=>chooseCalendarEvent(b.dataset.event),
  'cal-open':b=>openCalendarTarget(b,false),
  'cal-project':b=>openCalendarTarget(b,true),
  'cal-day':b=>{
    selectCalendarDay(b.dataset.day);
    pageEl.querySelector('[data-agenda-day="'+b.dataset.day+'"]')?.scrollIntoView({block:'nearest'});
  },
  'cal-view':b=>{
    const s=calendarPreferences();
    s.view=b.dataset.view;s.selected='';s.panelOpen=false;
    refreshCalendar('[data-act="cal-view"][data-view="'+s.view+'"]');
  },
  'cal-prev':()=>{moveCalendar(-1);refreshCalendar('[data-act="cal-prev"]');},
  'cal-next':()=>{moveCalendar(1);refreshCalendar('[data-act="cal-next"]');},
  'cal-today':()=>{
    const s=calendarPreferences();
    s.day=DateService.businessDay();s.selected='';s.bucket='day';
    refreshCalendar('[data-act="cal-today"]');
  },
  'cal-close':()=>{
    const s=calendarPreferences();
    s.panelOpen=false;s.selected='';s.bucket='day';refreshCalendar('[data-cal-day]');
  },
  'cal-bucket':b=>{
    const s=calendarPreferences();
    s.bucket=b.dataset.bucket;s.selected='';s.panelOpen=true;refreshCalendar('[data-act="cal-close"]');
  }
});
root.addEventListener('change',e=>{
  const el=e.target,s=ui.calendar;
  if(!s)return;
  if(el.hasAttribute('data-cal-day')){if(validDate(el.value))selectCalendarDay(el.value);return;}
  const key=el.dataset.calFilter;
  if(key){
    s.filtersOpen=true;s.filters[key]=el.type==='checkbox'?el.checked:el.value;
    refreshCalendar('[data-cal-filter="'+key+'"]');
  }
});
root.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&cur==='week'&&ui.calendar?.panelOpen&&!document.querySelector('#modal [role=dialog]')){
    ui.calendar.panelOpen=false;refreshCalendar('[data-act="cal-today"]');
  }
});
PAGES.week=calendarPage;

