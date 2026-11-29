function analysisTemplate(id) {
  if (!Object.hasOwn(ANALYSIS_REGISTRY,id)) throw new Error('请选择分析模板');
  return ANALYSIS_REGISTRY[id];
}
function analysisScopeOptions(db, kind) {
  if (kind==='project') return db.projects.map(p=>[p.id,p.name]);
  if (kind==='app') return db.apps.map(a=>[a.id,a.name]);
  if (kind==='department') return [...new Set([...db.projects,...db.requirements,...db.apps].map(r=>r.dept).filter(Boolean))].sort().map(d=>[d,d]);
  return [];
}
function analysisScope(db, template, requested) {
  const kind=requested?.kind, id=kind==='region'?'':requested?.id;
  if (!template.scopes.includes(kind)) throw new Error('请选择此模板支持的数据范围');
  const option=kind==='region'?['','全区']:analysisScopeOptions(db,kind).find(([key])=>key===id);
  if (!option) throw new Error('所选范围未登记或已失效');
  const projects=db.projects.filter(p=>kind==='region'||kind==='project'&&p.id===id||kind==='department'&&p.dept===id);
  const projectIds=new Set(projects.map(p=>p.id));
  const parent=p=>p?projectIds.has(p):kind==='region';
  const apps=db.apps.filter(a=>kind==='app'?a.id===id:
    kind==='department'?(!a.dept||a.dept===id)&&(a.projectId?parent(a.projectId):a.dept===id):parent(a.projectId));
  const appIds=new Set(apps.map(a=>a.id));
  const evaluationIds=new Set(db.evaluations.filter(e=>projectIds.has(e.projectId)).map(e=>e.id));
  const releases=db.releases.filter(r=>appIds.has(r.appId));
  const releaseIds=new Set(releases.map(r=>r.id));
  function contains(table,row) {
    if (table==='projects'||table==='params') return projectIds.has(row.id);
    if (table==='apps') return appIds.has(row.id);
    if (table==='releases') return appIds.has(row.appId);
    if (table==='usageSummaries') return appIds.has(row.appId)&&releaseIds.has(row.releaseId);
    if (table==='evaluationMetrics') return evaluationIds.has(row.evaluationId);
    if (table==='requirements'&&kind==='department') return (!row.projectId||parent(row.projectId))&&
      (row.dept?row.dept===id:projectIds.has(row.projectId));
    return kind!=='app'&&table!=='settings'&&table!=='snapshots'&&parent(row.projectId);
  }
  return {selection:{kind,id,label:option[1]}, contains};
}

const ANALYSIS_FACT_DATES = Object.freeze({acceptance:'date',reviews:'date',releases:'releaseDate',finance:'date'});
function analysisDates(db, history, horizon, now) {
  if (!['7','30','90','all'].includes(history)) throw new Error('请选择历史观察窗口');
  const businessDate=DateService.businessDay(now);
  const ref=normDate(settingOf(db,'基准日期')), asOf=normDate(settingOf(db,'报告截至日'));
  const referenceDate=validDate(ref)?ref:businessDate, reportDate=validDate(asOf)?asOf:businessDate;
  const end=reportDate<businessDate?reportDate:businessDate;
  const start=history==='all'?null:DateService.add(end,1-Number(history));
  return {businessDate,referenceDate,reportDate,frozenAt:now.toISOString(),history,start,end,
    horizon,scheduleEnd:horizon==null?null:DateService.add(referenceDate,horizon-1)};
}
function analysisObserved(day,dates,lower=true) {
  return validDate(day)&&day<=dates.end&&(!lower||!dates.start||day>=dates.start);
}
function analysisInterval(start,end,dates) {
  return validDate(start)&&analysisObserved(end,dates)&&start<=end&&(!dates.start||start>=dates.start);
}
function analysisIncluded(table,row,dates,basis=false) {
  if (ANALYSIS_FACT_DATES[table]) {
    return (table!=='acceptance'&&table!=='reviews'||registered(row))&&analysisObserved(row[ANALYSIS_FACT_DATES[table]],dates,!basis);
  }
  if (table==='usageSummaries') return analysisInterval(row.periodStart,row.periodEnd,dates);
  if (table==='costs') return /^\d{4}-(0[1-9]|1[0-2])$/.test(row.month)&&
    row.month<=dates.end.slice(0,7)&&(!dates.start||row.month>=dates.start.slice(0,7));
  return true;
}
function analysisRef(table,id) { return JSON.stringify([table,id]); }
function analysisCell(table,row,key) {
  const value=row[key];
  return SCHEMA[table].cols.some(c=>c.k===key)&&['string','number','boolean'].includes(typeof value)?value:null;
}
function analysisProjectOf(db,table,row) {
  if (table==='projects') return row.id;
  if (table==='releases'||table==='usageSummaries') return db.apps.find(a=>a.id===row.appId)?.projectId||'';
  if (table==='evaluationMetrics') return db.evaluations.find(e=>e.id===row.evaluationId)?.projectId||'';
  return analysisCell(table,row,'projectId')||'';
}
function analysisAnchor(db,table,row) {
  return [analysisProjectOf(db,table,row),...['appId','releaseId','evaluationId','checkpointId'].map(key=>analysisCell(table,row,key)||'')];
}
function analysisTitle(table,row) {
  const title=['name','check','item','decision','version','month','periodStart','period','id'].map(key=>analysisCell(table,row,key)).find(value=>!blank(value));
  return String(title).slice(0,120);
}
function analysisFact(table,row,fields) {
  const keys=fields.split(' ');
  const info=Object.fromEntries(keys.map(key=>{
    const value=analysisCell(table,row,key);
    const numeric=SCHEMA[table].cols.find(c=>c.k===key)?.t==='num';
    return [key,numeric?num(value):blank(value)?null:typeof value==='string'?value.slice(0,480):value];
  }));
  if (['acceptance','reviews','finance','evaluationMetrics','releases'].includes(table)) {
    info.hasEvidence=goodEvidence(analysisCell(table,row,table==='releases'?'testEvidence':'evidence'));
  }
  return info;
}
async function createAnalysisSnapshot(db, metadata, request, now=new Date()) {
  const template=analysisTemplate(request.type);
  const scope=analysisScope(db,template,request.scope);
  const horizon=template.id==='schedule_coordination'?Number(request.horizon):null;
  if (horizon!=null&&![7,14,30].includes(horizon)) throw new Error('请选择未来 7、14 或 30 天');
  const dates=analysisDates(db,String(request.history),horizon,now);
  const question=String(request.question||'').trim();
  if (question.length>300) throw new Error('自定义问题最多 300 字');
  if (!metadata?.datasetId||!Number.isSafeInteger(metadata.revision)) throw new Error('数据集或修订号无效');

  // The domain rules receive a read-only scoped view. Only allowlisted facts leave this function.
  const source=Object.fromEntries(TABLES.map(table=>[table,table==='settings'?db.settings.filter(r=>
    ['报告截至日','内部单价','内部单价确认人','内部单价确认日期','内部单价依据','恢复时决定编号'].includes(r.id)):
    db[table].filter(row=>scope.contains(table,row))]));
  const evidence=new Map(), metrics=[], signals=[], missing=[];
  const facts=Object.fromEntries(Object.keys(template.fields).map(table=>[table,[]]));
  function cite(table,row,basis=false) {
    const fields=template.fields[table];
    if (!row||!fields||!scope.contains(table,row)||!analysisIncluded(table,row,dates,basis)) return null;
    const id=analysisRef(table,row.id);
    if (!evidence.has(id)) {
      const outsideWindow=basis&&!analysisIncluded(table,row,dates);
      evidence.set(id,{id,table,recordId:row.id,title:analysisTitle(table,row),anchor:analysisAnchor(source,table,row),outsideWindow});
      facts[table].push({evidenceId:id,id:row.id,...analysisFact(table,row,fields),outsideWindow});
    }
    return id;
  }
  const listed={};
  for (const table of Object.keys(facts)) {
    listed[table]=source[table].filter(row=>cite(table,row)!==null);
  }
  function measure(key,label,value,unit,refs=[],note='',authority='程序计算') {
    const id=typeof key==='string'?key:JSON.stringify(key);
    metrics.push({id,label,value:Number.isFinite(value)?value:null,unit,authority,
      evidenceIds:[...new Set(refs.filter(ref=>evidence.has(ref)))],note});
    return id;
  }
  function signal(level,title,text,refs,metricIds=[],draftType='') {
    const evidenceIds=[...new Set(refs.filter(ref=>evidence.has(ref)))].slice(0,8);
    if (evidenceIds.length||metricIds.length) signals.push({level,title,text,evidenceIds,metricIds,draftType:evidenceIds.length?draftType:''});
  }
  const build=ANALYSIS_BUILDERS[template.id];
  build({source,listed,dates,cite,measure,signal,missing,scope:scope.selection});
  const payload=freezeAnalysis({
    template:{id:template.id,version:template.version}, scope:scope.selection,
    data:{datasetId:metadata.datasetId,revision:metadata.revision,kind:metadata.kind,schema:metadata.schema},
    dates, question:question||template.questions[0], facts, metrics, signals, evidence:[...evidence.values()],
    missing:[...new Set(missing)], limitations:template.limits
  });
  const bytes=new TextEncoder().encode(JSON.stringify(payload));
  if (bytes.byteLength>ANALYSIS_DEFAULT_CONFIG.maxInputBytes) throw new Error('分析范围超过本地输入上限，请缩小范围或历史窗口');
  return freezeAnalysis({...payload,digest:await digest(bytes),inputBytes:bytes.byteLength});
}
function analysisResolveEvidence(report,id,db,metadata) {
  if (report?.data?.datasetId!==metadata.datasetId||report.data.kind!==metadata.kind) return null;
  const entry=report.evidence?.find(e=>e.id===id);
  if (!entry) return null;
  const template=analysisTemplate(report.template.id);
  if (!Object.hasOwn(template.fields,entry.table)||entry.id!==analysisRef(entry.table,entry.recordId)) return null;
  const row=db[entry.table].find(r=>r.id===entry.recordId);
  if (!row||!analysisScope(db,template,report.scope).contains(entry.table,row)||
    !analysisIncluded(entry.table,row,report.dates,entry.outsideWindow)||
    JSON.stringify(analysisAnchor(db,entry.table,row))!==JSON.stringify(entry.anchor)) return null;
  return {table:entry.table,row};
}
