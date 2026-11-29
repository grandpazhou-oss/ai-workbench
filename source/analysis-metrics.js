function analysisGroups(rows,key) {
  const result=new Map();
  for (const row of rows) {
    const k=key(row);
    if (!result.has(k)) result.set(k,[]);
    result.get(k).push(row);
  }
  return result;
}
const analysisRefs=(table,rows)=>rows.map(row=>analysisRef(table,row.id));
function analysisWork({source,dates,cite}) {
  const rows=calendarProjection(source,dates.referenceDate).filter(r=>r.layer==='work'&&!r.closed&&
    (!r.archived||r.persistent)&&r.target.action==='record');
  const byKey=new Map();
  for (const r of rows) {
    const row=source[r.sourceTable].find(row=>row.id===r.sourceId);
    const ref=cite(r.sourceTable,row);
    if (!ref) continue;
    const prev=byKey.get(r.workKey);
    const item=r.due||!prev?{...r,ref}:prev;
    if (r.dateRole==='计划区间'&&r.startDate) item.interval=[r.startDate,r.endDateInclusive];
    else if (prev?.interval) item.interval=prev.interval;
    byKey.set(r.workKey,item);
  }
  return [...byKey.values()];
}
function analysisResponsibility(context,work) {
  const {measure,signal}=context;
  for (const [owner,list] of analysisGroups(work,r=>r.owner||null)) {
    const refs=list.map(r=>r.ref), id=measure(['owner',owner],owner?owner+' · 待推进事项':'待补主责任人',
      list.length,'项',refs,'按原登记的主责任人分组');
    if (!owner) signal('risk','主责任人缺失','请在原记录确认主责任人，再安排跟进。',refs,[id],'action');
    else if (list.length>1) signal('finding','责任人集中','同一负责人有多项待推进记录，协调时可核对各事项的交付顺序。',refs,[id],'resource');
  }
}
function analysisScheduleCounts(context,work) {
  const {measure,signal,dates}=context;
  const overdue=work.filter(r=>r.overdue), undated=work.filter(r=>!r.startDate&&!r.interval?.[0]&&!r.issues.length);
  const refs=overdue.map(r=>r.ref), late=measure('overdue','逾期待处理',overdue.length,'项',refs,'按管理参考日及原截止日计算');
  for (const r of overdue) measure(['delay',r.ref],r.title+' · 延期',
    (Date.parse(dates.referenceDate)-Date.parse(r.endDateInclusive))/86400000,'天',[r.ref],'管理参考日减原截止日');
  if (refs.length) signal('risk','优先核对逾期事项','原截止日已过，建议联系原责任人确认推进条件和下次反馈。',refs,[late],'action');
  measure('unscheduled','无登记日期的待处理事项',undated.length,'项',undated.map(r=>r.ref));
}
function analysisPortfolio(c) {
  const {source,dates,measure,signal,missing,scope}=c;
  const active=source.projects.filter(r=>r.archived!=='是'),refs=analysisRefs('projects',active);
  const count=measure('projects','推进中项目',active.length,'个',refs,'当前登记，含未排期项目');
  const archived=source.projects.filter(r=>r.archived==='是');
  measure('archived','已归档项目',archived.length,'个',analysisRefs('projects',archived));
  for (const stage of STAGES) {
    const group=active.filter(p=>p.stage===stage);
    measure(['stage',stage],stage,group.length,'个',analysisRefs('projects',group));
  }
  const work=analysisWork(c), pending=work.filter(r=>r.sourceTable==='pending');
  measure('pending','未关闭待确认',pending.length,'项',pending.map(r=>r.ref));
  const departmentOnly=scope.kind==='department';
  const blocked=active.filter(p=>gate(source,p.id,'',dates.end,departmentOnly).result==='需整改/复核'||goodEvidence(p.risk));
  const blockRefs=analysisRefs('projects',blocked);
  const block=measure('blocked','有登记风险或需整改/复核',blocked.length,'个',blockRefs,
    departmentOnly?'项目风险与范围内评审条件，运行依赖单列待核验':'项目风险字段及现有阶段门');
  const running=departmentOnly?active.filter(p=>['上线','跟踪'].includes(p.stage)):[];
  if (running.length) {
    measure('runtime-unobserved','运行版本与决定的跨部门覆盖',null,'个',analysisRefs('projects',running),'范围外应用及其发布未纳入核验');
    missing.push('部门范围的运行依赖可能跨部门，运行决定和应用条件待核验。');
  }
  if (blocked.length) signal('risk','优先复核有阻断的项目','检查项目已登记的风险及阶段门原因，确认需要协调的条件。',blockRefs,[block],'risk');
  for (const [owner,list] of analysisGroups(active,p=>p.owner||null)) {
    const effort=list.map(p=>num(p.devDays)).filter(n=>n!=null), refs=analysisRefs('projects',list);
    measure(['project-owner',owner],(owner||'负责人待补')+' · 负责项目',list.length,'个',refs);
    measure(['effort',owner],(owner||'负责人待补')+' · 已登记开发投入',
      effort.length?effort.reduce((a,b)=>a+b,0):null,'人日',refs,'已填项目 '+effort.length+' / '+list.length+'，没有人员容量口径');
  }
  signal('finding','项目阶段分布','阶段来自项目台账；结合待确认及延期事项确定关注顺序。',refs,[count]);
  analysisScheduleCounts(c,work);analysisResponsibility(c,work);
  missing.push('项目依赖与人员容量未结构化登记。');
}
function analysisMeasurement(c,p) {
  const {source,dates,cite,measure,signal,missing}=c;
  const m=calculate(source,p.id,'',dates.end);
  const refs=[cite('projects',p),cite('batches',m.batch),cite('evaluations',m.evaluation)];
  const prefix=p.name+' · ';
  if (m.evaluation&&m.evaluation.valueType!=='效率') return;
  const inWindow=m.batch&&analysisInterval(m.batch.baseStart,m.batch.baseEnd,dates)&&
    analysisInterval(m.batch.trialStart,m.batch.trialEnd,dates);
  const values=m.batch&&(inWindow||dates.history==='all');
  const volumeInWindow=inWindow&&analysisInterval(m.batch.volumeStart,m.batch.volumeEnd,dates);
  const confirmedInTime=m.batch&&analysisObserved(normDate(m.batch.confirmDate),dates,false);
  const netInWindow=volumeInWindow&&confirmedInTime;
  const priceInWindow=analysisObserved(normDate(settingOf(source,'内部单价确认日期')),dates,false);
  const data=[
    ['baseline-count','基线完整有效样本',m.nB,'件'],
    ['trial-count','试用完整有效样本',m.nR,'件'],
    ['baseline','基线全流程均值',m.b,'分钟/件'],
    ['trial','试用全流程均值',m.t,'分钟/件'],
    ['short','测量缩短率',m.short==null?null:m.short*100,'%'],
    ['quality-base','基线差错率',m.eB==null?null:m.eB*100,'%'],
    ['quality-trial','试用差错率',m.eR==null?null:m.eR*100,'%'],
    ['hours','净释放估算',netInWindow?m.net:null,'小时'],
    ['capacity-value','产能价值估算',netInWindow&&priceInWindow?m.amt:null,'元（内部单价）']
  ];
  const ids=data.map(([key,label,value,unit])=>measure([key,p.id,m.batch?.id||'',m.evaluation?.id||''],
    prefix+label,values?value:null,unit,refs,m.provisional||!confirmedInTime?'测量口径在观察截至日待核验；可用均值为暂估参考':'按既有测量公式和有效整件样本复算'));
  if (!values||m.short==null||!netInWindow||m.net==null) {
    const reason=!m.batch?'未登记测量批次':!values?'查询窗口未覆盖完整基线和试用期间':
      !volumeInWindow?'查询窗口未覆盖业务量期间':!confirmedInTime?'观察截至日内缺少有效的测量口径确认':
      m.flags.join('；')||'效率估算条件待核验';
    missing.push(prefix+reason);
    signal('risk','效率证据待补','回看基线和试用批次，核对有效样本、业务量和计时口径。',refs,[ids[4]],'action');
  } else signal('finding','效率测量可复算','净释放和产能价值属于估算，应与单独登记的财务确认分开阅读。',refs,[ids[4],ids[7],ids[8]]);
  if (m.net!=null&&(!priceInWindow||m.amt==null)) missing.push(prefix+'观察截至日内没有有效的内部单价确认。');
}
function analysisDeepDive(c) {
  const {source,dates,listed,measure,signal,cite,missing}=c;
  const p=source.projects[0], ref=cite('projects',p);
  const g=gate(source,p.id,'',dates.end);
  const basis=[ref,cite('evaluations',g.calc.evaluation),cite('batches',g.calc.batch)];
  const stage=measure('gate-reasons','当前阶段门待处理原因',g.reasons.length,'项',basis,g.result);
  if (g.reasons.length) {
    missing.push(...g.reasons.map(s=>p.name+' · '+s));
    signal('risk','核对项目阻断','请依据项目当前阶段门，核实缺失条件、验收证据和适用版本。',basis,[stage],'risk');
  } else signal('finding','评审准备条件','查看原项目的阶段门及当前人工决定，确认后续安排。',basis,[stage],'action');
  const running=runningAssessments(source,p);
  const contradictions=running.filter(x=>!x.decision.valid);
  const refs=[ref,...contradictions.map(x=>cite('apps',x.app)),...contradictions.map(x=>cite('releases',x.release,true))];
  const mismatch=measure('release-review','运行版本与适用决定待核验',contradictions.length,'个',refs,'按现有发布关系与人工决定指纹核验');
  if (contradictions.length) signal('risk','运行发布需复核','当前应用发布缺少可核验的适用决定，建议核对版本与登记历史。',refs,[mismatch],'release');
  for (const [table,label] of [['requirements','关联需求'],['milestones','关联里程碑'],['pending','待确认记录'],
    ['evaluations','关联版本评估'],['apps','关联应用'],['releases','窗口内登记发布']]) {
    measure(table,label,listed[table].length,'条',analysisRefs(table,listed[table]));
  }
  analysisScheduleCounts(c,analysisWork(c));
  analysisMeasurement(c,p);
}
function analysisQuality(c) {
  const {source,listed,dates,cite,measure,signal,missing}=c;
  const eligible=source.acceptance.filter(r=>registered(r)&&analysisObserved(r.date,dates,false));
  const historical={...source,acceptance:eligible};
  const passed=r=>r.status==='通过'&&!recordProblems('acceptance',r).length;
  for (const p of source.projects) {
    const e=evaluationFor(source,p), batch=source.batches.find(b=>b.projectId===p.id&&b.id===(e?.batchId||p.activeBatch));
    const version=e?.version||batch?.trialVersion||'';
    const checks=source.checkpoints.filter(r=>r.projectId===p.id);
    const current=currentAcceptance(historical,p.id,version,e?.id);
    const base=[cite('projects',p),cite('evaluations',e),...analysisRefs('checkpoints',checks)];
    const valid=current.rows.filter(passed), covered=checks.filter(k=>valid.some(r=>r.checkpointId===k.id));
    const failed=current.rows.filter(r=>r.status==='不通过');
    const issues=eligible.filter(r=>r.projectId===p.id&&r.version===version&&(!e||r.evaluationId===e.id));
    const heads=issues.filter(r=>!issues.some(s=>s.supersedesId===r.id));
    const usable=valid.map(r=>cite('acceptance',r,true));
    const coverage=measure(['coverage',p.id,e?.id||version],p.name+' · 有效通过证据覆盖率',
      checks.length&&version?covered.length/checks.length*100:null,'%',base.concat(usable),
      '已登记有效通过 '+covered.length+' / '+checks.length+' 个检查点，按适用版本及截至日复算');
    measure(['evidenced',p.id],p.name+' · 有效通过记录',version?valid.length:null,'条',base.concat(usable));
    const different=listed.acceptance.filter(r=>r.projectId===p.id&&(!version||r.version!==version||e&&r.evaluationId!==e.id));
    measure(['acceptance-version',p.id],p.name+' · 其他版本或适用关系待核验',different.length,'条',
      base.concat(analysisRefs('acceptance',different)),'窗口内未纳入当前版本覆盖率的登记');
    const failureRefs=failed.map(r=>cite('acceptance',r,true));
    const fail=measure(['fail',p.id],p.name+' · 有效未通过记录',version?failed.length:null,'条',base.concat(failureRefs));
    const remediated=issues.filter(r=>analysisObserved(r.date,dates)&&passed(r)&&
      issues.some(prev=>prev.id===r.supersedesId&&prev.status==='不通过'));
    measure(['retest',p.id],p.name+' · 登记复测通过',remediated.length,'条',base.concat(remediated.map(r=>cite('acceptance',r))),
      '只计窗口内直接更正未通过记录的有效通过');
    if (failed.length) signal('risk','仍有未通过记录','查看适用版本的原检查点及整改证据，复测后按原流程追加记录。',failureRefs,[fail],'risk');
    if (!version||!checks.length||covered.length<checks.length||current.issues.length||heads.length!==current.rows.length) {
      missing.push(p.name+' · 检查点、适用版本或有效证据仍待核验。');
      signal('risk','验收证据待核验','核对检查点、更正链及适用版本后再提交人工复核。',base,[coverage],'action');
    } else signal('finding','检查点证据已登记','可通过原检查点和有效通过记录复核证据覆盖。',usable,[coverage]);
  }
  const approvals=listed.reviews.filter(r=>r.decision==='批准上线'), unresolved=[];
  for (const r of approvals) {
    const e=source.evaluations.find(e=>e.id===r.evaluationId&&e.projectId===r.projectId&&e.version===r.version);
    const rules=e||source.params.find(p=>p.id===r.projectId);
    const required=steps(rules?.requiredChecks), ruleReady=rules?.ruleVersion===r.version&&validDate(rules.ruleDate)&&rules.ruleDate<r.date;
    const release=source.releases.find(s=>s.id===r.releaseId);
    const earlier=currentAcceptance({...historical,acceptance:eligible.filter(a=>a.date<r.date)},r.projectId,r.version,e?.id);
    if (!e||!ruleReady||!required.length||earlier.issues.length||
        required.some(k=>!earlier.rows.some(a=>a.item===k&&passed(a))||earlier.rows.some(a=>a.item===k&&!passed(a)))||
        !release||release.evaluationId!==r.evaluationId||!analysisObserved(release.releaseDate,dates,false)||release.releaseDate<=r.date) unresolved.push(r);
    else for (const row of earlier.rows) cite('acceptance',row,true);
  }
  const refs=analysisRefs('reviews',unresolved);
  const id=measure('approval-order','批准先后待复核',unresolved.length,'条',refs,
    '只比较窗口内批准，含同日无时序、版本关系缺失或早于证据的待核验项');
  if (refs.length) signal('risk','批准顺序待复核','对照登记日期、适用规则、有效验收与发布记录，请人工复核先后。',refs,[id],'release');
}
function analysisValue(c) {
  const {source,listed,dates,cite,measure,signal,missing}=c;
  for (const p of source.projects) analysisMeasurement(c,p);
  for (const type of VALUE_TYPES) {
    const rows=listed.evaluations.filter(e=>e.valueType===type);
    measure(['value-type',type],type+' · 登记评估',rows.length,'条',analysisRefs('evaluations',rows),'按评估记录计数，不跨版本合计收益');
  }
  for (const row of listed.evaluationMetrics) {
    const e=listed.evaluations.find(r=>r.id===row.evaluationId);
    const refs=[cite('evaluations',e),cite('evaluationMetrics',row)];
    const ready=analysisObserved(row.confirmedDate,dates,false)&&!!row.confirmedBy&&goodEvidence(row.targetEvidence)&&
      !blank(row.target)&&!!row.unit&&goodEvidence(row.evidence)&&!blank(row.actual);
    const sourceLabel=ready?'业务登记（人工判定）':'确认或证据待核验';
    const note=ready?'原登记结果：'+String(row.method==='人工判定'?(row.verdict||'待确认'):row.actual).slice(0,100):'指标目标、业务确认和实际证据待核验';
    measure(['indicator',row.id],(e?.valueType||'价值类型待核验')+' · '+row.name,
      ready&&row.method!=='人工判定'?num(row.actual):null,row.unit||'单位待确认',refs,note,sourceLabel);
    if (!ready) missing.push(row.name+' · 目标口径或实际证据缺失。');
  }
  for (const r of listed.finance) {
    const confirmed=financeConfirmed(r);
    measure(['finance',r.id],r.period+' · 财务确认节约',confirmed?num(r.amount):null,r.currency||'币种待确认',
      [cite('finance',r)],'按确认期间与范围单条列示','财务登记（人工确认）');
  }
  if (!listed.finance.some(financeConfirmed)) missing.push('窗口内无可复核的独立财务确认节约，金额未知。');
  const refs=analysisRefs('evaluations',listed.evaluations);
  if (refs.length) signal('finding','业务价值按类型复核','逐项核对证据与业务确认口径；不同评估版本分别阅读。',refs,[],'resource');
}
function analysisCost(c) {
  const {listed,measure,signal,missing}=c;
  const rows=listed.costs;
  const groups=analysisGroups(rows,r=>JSON.stringify([r.month,
    !blank(r.amountByCurrency)||!blank(r.currency)?r.currency||'':'CNY',r.costStatus||'待确认']));
  for (const [key,list] of groups) {
    const [month,currency,status]=JSON.parse(key), refs=analysisRefs('costs',list);
    const amounts=list.map(r=>num(!blank(r.amountByCurrency)||!blank(r.currency)?r.amountByCurrency:r.amount));
    const known=amounts.filter(n=>n!=null), missingCount=list.length-known.length;
    const id=measure(['cost',key],month+' · '+(currency||'币种待确认')+' · '+status,
      currency&&known.length?known.reduce((a,b)=>a+b,0):null,currency||'币种待确认',refs,
      '按原费用状态汇总。金额已知 '+known.length+' / '+list.length+' 笔，原字段“元”按 CNY');
    const gap=measure(['cost-missing',key],month+' · '+(currency||'币种待确认')+' · 金额缺失',missingCount,'笔',refs);
    if (missingCount||!currency) signal('risk','费用口径待核查','按来源确认币种、金额和覆盖期间，再补充费用依据。',refs,[id,gap],'budget');
    else signal('finding','已登记费用待分类','请核实记录属于预算、实际、承诺或预测，再做管理比较。',refs,[id],'budget');
  }
  if (!rows.length) missing.push('历史窗口内没有费用记录，金额未知。');
  for (const kind of ['预算','实际','承诺','预测']) measure(['cost-category',kind],kind+'金额',null,'币种待确认',[],
    '现有台账没有此计费分类，须由业务或财务补证');
  missing.push('预算、实际、承诺、预测与正式凭证来源待确认。');
}
function analysisApplications(c) {
  const {source,listed,dates,cite,measure,signal,missing}=c;
  const apps=listed.apps, active=apps.filter(a=>runtimeObligation(a));
  const refs=analysisRefs('apps',apps);
  const id=measure('apps','登记应用',apps.length,'个',refs);
  measure('releases','窗口内登记发布',listed.releases.length,'条',analysisRefs('releases',listed.releases));
  const health=[
    ['review','复审已到期',a=>validDate(a.reviewDate)&&a.reviewDate<=dates.referenceDate],
    ['owner','运行负责人待补',a=>!a.owner],
    ['review-date','复审日待补',a=>!validDate(a.reviewDate)],
    ['sop','SOP 规则版本待核验',a=>!a.sopVer],
    ['release','当前发布待核验',a=>{const r=currentReleaseFor(source,a);return !r||!analysisObserved(r.releaseDate,dates,false)||releaseConflict(source,r);}]
  ];
  for (const [key,label,test] of health) {
    const rows=active.filter(test), refs=analysisRefs('apps',rows);
    const id=measure(key,label,rows.length,'个',refs,'当前台账登记，含归档项目的运行义务');
    if (refs.length) signal('risk',label,'回到应用台账核对当前运行责任、复审条件和适用发布。',refs,[id],'release');
  }
  const usages=listed.usageSummaries, covered=new Set(usages.map(r=>r.appId));
  measure('usage-coverage','窗口内有使用摘要的应用',covered.size,'个',analysisRefs('usageSummaries',usages),
    '只纳入完整落在观察窗口的来源期间，覆盖率不代表实际使用率');
  if (!usages.length) missing.push('观察窗口内无完整使用摘要，实际使用次数未知。');
  for (const row of usages) {
    const refs=[cite('usageSummaries',row)];
    const label=source.apps.find(a=>a.id===row.appId)?.name||row.appId;
    const kinds={app_open:'打开',task_started:'启动',task_completed:'完成',task_failed:'失败'};
    for (const [k,title] of Object.entries(kinds)) {
      measure(['usage',row.id,k],label+' · '+row.batchKey+' · '+title,num(row[k]),'次',refs,
        row.source+' '+row.periodStart+' 至 '+row.periodEnd,'导入摘要（登记值）');
    }
  }
  if (usages.some(r=>USAGE_TYPES.some(k=>num(r[k])==null))) missing.push('部分使用摘要的计数字段未提供。');
  missing.push('缺少应用级故障监测与明细，故障频度未知。');
  signal('finding','应用运行及使用记录','使用摘要只反映登记来源覆盖的期间；结合复审和版本记录复核。',refs,[id],'release');
}
function analysisDemand(c) {
  const {source,listed,measure,signal,missing}=c;
  const rows=listed.requirements, projects=new Map(source.projects.map(p=>[p.id,p]));
  for (const [dept,list] of analysisGroups(rows,r=>r.dept||null)) measure(['department',dept],dept||'部门待补',
    list.length,'条',analysisRefs('requirements',list));
  for (const path of [...PATHS,'待确认']) {
    const group=rows.filter(r=>(projects.get(r.projectId)?.path||'待确认')===path);
    measure(['route',path],path,group.length,'条',analysisRefs('requirements',group),'依据关联项目已登记路线');
  }
  const priority=['高','中','低','待评估'];
  for (const key of priority) {
    const group=rows.filter(r=>(r.priority||'待评估')===key),refs=analysisRefs('requirements',group);
    const id=measure(['priority',key],'原登记优先级 · '+key,group.length,'条',refs);
    if (refs.length) signal(key==='待评估'?'risk':'finding',key==='待评估'?'补充需求排序依据':'查看原登记优先级',
      key==='待评估'?'请补充部门、痛点、频次和立项依据。':'建议按原需求优先级讨论，结合痛点和频次记录复核。',refs,[id],'resource');
  }
  const incomplete=rows.filter(r=>!r.dept||!r.problem||!r.freq);
  measure('demand-gaps','部门、痛点或频次缺失',incomplete.length,'条',analysisRefs('requirements',incomplete));
  if (incomplete.length) missing.push('部分需求缺少部门、痛点或频次说明。');
  missing.push('业务量、价值、难度和依赖尚无独立结构化字段。');
}
function analysisSchedule(c) {
  const {dates,measure,signal,missing,listed}=c,work=analysisWork(c);
  const upcoming=work.filter(r=>{
    const [start,end]=r.interval||[r.startDate,r.endDateInclusive];
    return start&&start<=dates.scheduleEnd&&end>=dates.referenceDate;
  });
  const refs=upcoming.map(r=>r.ref), id=measure('upcoming','计划窗口内待推进',upcoming.length,'项',refs,
    dates.referenceDate+' 至 '+dates.scheduleEnd+'，按原事项去重');
  for (const [category,list] of analysisGroups(upcoming,r=>r.category)) {
    measure(['schedule-category',category],category,list.length,'项',list.map(r=>r.ref));
  }
  for (const r of upcoming) {
    const [start,end]=r.interval||[r.startDate,r.endDateInclusive];
    measure(['scheduled',r.ref],r.title,null,'',[r.ref],start===end?start:start+' 至 '+end,'原排期登记');
  }
  measure('released-history','观察窗口内已登记发布活动',listed.releases.length,'条',analysisRefs('releases',listed.releases));
  if (refs.length) signal('finding','查看近期推进事项','对照原截止日、里程碑和复审日期安排协调，先确认关键节点。',refs,[id],'action');
  analysisScheduleCounts(c,work);analysisResponsibility(c,upcoming);
  missing.push('人员工时容量及独立活动未登记，无法判断是否超负荷。');
}
const ANALYSIS_BUILDERS=Object.freeze({
  portfolio_overview:analysisPortfolio,project_deep_dive:analysisDeepDive,
  quality_acceptance:analysisQuality,business_value:analysisValue,cost_budget:analysisCost,
  application_health:analysisApplications,strategy_demand:analysisDemand,schedule_coordination:analysisSchedule
});
