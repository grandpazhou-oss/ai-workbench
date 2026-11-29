// Local business rules. Dates are calendar dates, independent of the browser time zone.
const shanghaiDayFormat = new Intl.DateTimeFormat('en', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
const DateService = Object.freeze({
  businessDay(now = new Date()) {
    const parts = shanghaiDayFormat.formatToParts(now);
    const part = key => parts.find(x => x.type === key).value;
    return [part('year'), part('month'), part('day')].join('-');
  },
  add(day, count) {
    if (!validDate(day) || !Number.isInteger(count)) throw new Error('需要有效日期和整数天数');
    return new Date(Date.parse(day + 'T00:00:00Z') + count * 86400000).toISOString().slice(0,10);
  },
  fact(value, today = DateService.businessDay()) {
    const day = normDate(value);
    return validDate(day) && day <= today;
  }
});
const FACT_FIELDS = {
  milestones:['actualEnd'], timings:['date'], acceptance:['date'], reviews:['date'],
  pending:['closedDate'], apps:['releaseDate'], releases:['releaseDate'],
  batches:['confirmDate'], finance:['date'], params:['ruleDate','majorClosureDate'],
  evaluations:['ruleDate','majorClosureDate'], evaluationMetrics:['confirmedDate']
};
function factsOf(db) {
  const rows = [];
  for (const [table, fields] of Object.entries(FACT_FIELDS)) {
    for (const row of db[table] || []) {
      for (const field of fields) if (!blank(row[field])) rows.push({table,row,field,value:row[field]});
    }
  }
  const setting = db.settings.find(row => row.id === '内部单价确认日期');
  if (setting && !blank(setting.val)) rows.push({table:'settings',row:setting,field:'val',value:setting.val});
  return rows;
}
function futureFacts(db) {
  const today = DateService.businessDay();
  return factsOf(db).filter(x => validDate(normDate(x.value)) && !DateService.fact(x.value, today));
}
function factIssues(db, before = null) {
  return futureFacts(db).filter(x => !before || before[x.table]?.find(r => r.id === x.row.id)?.[x.field] !== x.value)
    .map(x => issue(x.table,x.row,SCHEMA[x.table].cols.find(c => c.k === x.field)?.l || x.field,x.value,'事实日期晚于上海业务日，尚未发生'));
}
const historyTables = ['acceptance','reviews'];
const registered = row => !!row && row.recordState !== '草稿';
const formalRows = (db, table) => (db[table] || []).filter(registered);
function recordContent(row) {
  return JSON.stringify(Object.entries(row).filter(([key,val]) => !key.startsWith('__') && !blank(val))
    .sort(([a],[b]) => a.localeCompare(b)).map(([key,val]) => [key,String(val)]));
}
function historyIssues(before, candidate) {
  return historyTables.flatMap(table => {
    const byId = new Map((candidate[table] || []).map(row => [row.id,row]));
    return formalRows(before,table).flatMap(row => {
      const next = byId.get(row.id);
      return !registered(next) || recordContent(next) !== recordContent(row)
        ? [issue(table,row,'登记历史',row.id,next?'已登记记录内容有差异':'缺少已登记记录')]
        : [];
    });
  });
}
function legacyKey(...values) {return '旧版-'+encodeURIComponent(JSON.stringify(values));}
function migrateV12(db, schema) {
  const notes = [];
  for (const t of TABLES) if (!Array.isArray(db[t])) db[t] = [];
  if (schema === DATA_VERSION) return notes;
  for (const t of historyTables) for (const row of db[t]) row.recordState = '已登记';
  for (const p of db.projects) {
    const batches = db.batches.filter(b => b.projectId === p.id);
    const params = db.params.find(x => x.id === p.id);
    for (const b of batches.length ? batches : [null]) {
      const scopedRules=Object.fromEntries(SCHEMA.evaluations.cols.filter(c=>params&&Object.hasOwn(params,c.k)&&c.k!=='id').map(c=>[c.k,params[c.k]]));
      const e = {...scopedRules,id:legacyKey(p.id,b?.id || ''),projectId:p.id,
        version:b?.trialVersion || p.version || '',scope:b?.scope || p.scope || '',
        batchId:b?.id || '',valueType:'效率',projectVersion:b?.projectVersion || p.version || ''};
      if (b && params?.ruleVersion && params.ruleVersion !== b.trialVersion) {
        for (const k of ['ruleOwner','ruleDate','ruleVersion']) e[k] = '';
      }
      db.evaluations.push(e);
    }
    const candidates = db.evaluations.filter(e => e.projectId === p.id);
    p.candidateEvaluationId = (candidates.find(e => e.batchId === p.activeBatch) || candidates[0]).id;
  }
  const groups = new Map();
  const byId = new Map(db.acceptance.map(r => [r.id,r]));
  for (const r of db.acceptance) {
    let first = r;
    const seen = new Set();
    while (first.supersedesId && byId.has(first.supersedesId) && !seen.has(first.id)) {
      seen.add(first.id);
      first = byId.get(first.supersedesId);
    }
    const id = legacyKey(first.projectId,first.item,first.check);
    if (!groups.has(id)) groups.set(id,{id,projectId:first.projectId,item:first.item,name:first.check});
    r.checkpointId = id;
  }
  db.checkpoints.push(...groups.values());
  for (const t of historyTables) for (const r of db[t]) {
    const candidates = db.evaluations.filter(e => e.projectId === r.projectId && e.version && e.version === r.version &&
      (t === 'acceptance' || e.scope === r.scope));
    if (candidates.length === 1) r.evaluationId = candidates[0].id;
  }
  notes.push('升级至 1.2.0，保留原记录编号、值和人工历史。旧运行版本待关联发布，下一动作负责人待确认。');
  if (db.reviews.some(r => r.decision === '批准上线')) notes.push('原批准及指纹原样保留。登记新版采用依据前须复核适用发布。');
  return notes;
}
function evaluationFor(db,p,batchId) {
  if (!p) return null;
  const rows = (db.evaluations || []).filter(e => e.projectId === p.id);
  return (batchId ? rows.find(e => e.batchId === batchId) : rows.find(e => e.id === p.candidateEvaluationId)) || null;
}
function runtimeObligation(app) {
  if (app.status === '停用') return null;
  if (['运行','试用','暂停'].includes(app.status)) return {kind:'SOP复审',due:app.reviewDate || ''};
  return {kind:'运行状态待核验',due:app.reviewDate || ''};
}
function versionScope(db, p, evaluation) {
  return evaluation ? {...p,version:evaluation.projectVersion || p.version,scope:evaluation.scope} : p;
}
function metricProblems(db, evaluation) {
  const metrics = (db.evaluationMetrics || []).filter(m => m.evaluationId === evaluation?.id);
  if (!metrics.length) return ['待补评估指标'];
  return metrics.flatMap(m => {
    const label = m.name || m.id;
    if (!m.unit || blank(m.target) || !m.confirmedBy || !DateService.fact(m.confirmedDate) || !goodEvidence(m.targetEvidence)) return [label+'：待规则确认'];
    if (blank(m.actual) || !goodEvidence(m.evidence)) return [label+'：待补证据'];
    if (m.method === '人工判定') return m.verdict === '达到' ? [] : [label+'：未确认达到目标'];
    const actual = num(m.actual), target = num(m.target);
    const met = actual !== null && target !== null && (m.method === '至少' ? actual >= target : m.method === '至多' ? actual <= target : actual === target);
    return met ? [] : [label+'：未达到目标或数值无效'];
  });
}
function domainReferences(db) {
  const errors = [];
  const maps = Object.fromEntries(['projects','apps','releases','evaluations','checkpoints','reviews','acceptance','batches'].map(t => [t,new Map(db[t].map(x => [x.id,x]))]));
  const check = (t,r,k,ok) => {if (!blank(r[k]) && !ok) errors.push(issue(t,r,k,r[k],'关联记录不存在或归属不一致'));};
  for (const p of db.projects) check('projects',p,'candidateEvaluationId',maps.evaluations.get(p.candidateEvaluationId)?.projectId === p.id);
  for (const e of db.evaluations) check('evaluations',e,'batchId',maps.batches.get(e.batchId)?.projectId === e.projectId);
  for (const r of db.acceptance) {
    check('acceptance',r,'checkpointId',maps.checkpoints.get(r.checkpointId)?.projectId === r.projectId && maps.checkpoints.get(r.checkpointId)?.item === r.item);
    check('acceptance',r,'evaluationId',maps.evaluations.get(r.evaluationId)?.projectId === r.projectId && maps.evaluations.get(r.evaluationId)?.version === r.version);
  }
  for (const r of db.reviews) {
    const e = maps.evaluations.get(r.evaluationId);
    check('reviews',r,'evaluationId',e?.projectId === r.projectId && e?.version === r.version && e?.scope === r.scope);
    check('reviews',r,'releaseId',maps.releases.get(r.releaseId)?.evaluationId === r.evaluationId && !!r.evaluationId);
  }
  for (const a of db.apps) check('apps',a,'currentReleaseId',maps.releases.get(a.currentReleaseId)?.appId === a.id);
  for (const r of db.releases) {
    const app = maps.apps.get(r.appId), evaluation = maps.evaluations.get(r.evaluationId);
    if (!app) errors.push(issue('releases',r,'appId',r.appId,'应用不存在'));
    check('releases',r,'evaluationId',evaluation?.projectId === app?.projectId && evaluation?.version === r.version);
    check('releases',r,'legacyAppId',r.legacyAppId === r.appId);
    const review = maps.reviews.get(r.decisionId);
    check('releases',r,'decisionId',registered(review) && review?.projectId === app?.projectId && review?.version === r.version && (!review.releaseId || review.releaseId === r.id));
  }
  for (const m of db.evaluationMetrics) if (!maps.evaluations.has(m.evaluationId)) errors.push(issue('evaluationMetrics',m,'evaluationId',m.evaluationId,'评估记录不存在'));
  const keys = new Set();
  for (const r of db.usageSummaries) {
    if (maps.releases.get(r.releaseId)?.appId !== r.appId) errors.push(issue('usageSummaries',r,'releaseId',r.releaseId,'发布不属于应用'));
    const key = usageKey(r);
    if (keys.has(key)) errors.push(issue('usageSummaries',r,'batchKey',r.batchKey,'来源、期间、批次及发布重复'));
    keys.add(key);
    if (r.periodEnd < r.periodStart) errors.push(issue('usageSummaries',r,'periodEnd',r.periodEnd,'结束早于开始'));
  }
  return errors;
}
function releaseConflict(db, release) {
  return !!release?.sha256 && db.releases.some(r => r.id !== release.id && r.appId === release.appId &&
    r.version === release.version && r.sha256 && r.sha256.toLowerCase() !== release.sha256.toLowerCase());
}
function currentReleaseFor(db, app) {return db.releases.find(r => r.id === app.currentReleaseId && r.appId === app.id);}
function prepareBusinessWrite(candidate, expected) {
  if (expected.datasetId !== meta.datasetId || expected.revision !== meta.revision) throw new Error('当前数据已修改或切换，请重新打开记录');
  const staged = normalizeData(clone(candidate));
  const errors = [...historyIssues(DB,staged),...factIssues(staged,DB),...validateData(staged)];
  for(const app of staged.apps){
    const prior=DB.apps.find(x=>x.id===app.id),release=currentReleaseFor(staged,app);
    if(app.currentReleaseId&&prior?.currentReleaseId!==app.currentReleaseId&&(!release||!DateService.fact(release.releaseDate)||releaseConflict(staged,release)))errors.push(issue('apps',app,'当前使用发布',app.currentReleaseId,'发布事实无效或存在同版本文件冲突'));
  }
  for(const p of staged.projects){
    const old=DB.projects.find(row=>row.id===p.id);
    if(!old||old.stage!==p.stage)for(const reason of stageChangeErrors(staged,old,p))errors.push(issue('projects',p,'阶段',p.stage,reason));
  }
  for(const t of ['pending','batches','finance'])for(const r of staged[t]){
    const prior=DB[t].find(old=>old.id===r.id);
    if(prior&&recordContent(prior)===recordContent(r))continue;
    for(const reason of recordProblems(t,r))errors.push(issue(t,r,'业务规则',r.id,reason));
  }
  for(const t of historyTables)for(const r of formalRows(staged,t)){
    if(formalRows(DB,t).some(old=>old.id===r.id))continue;
    for(const reason of recordProblems(t,r))errors.push(issue(t,r,'登记结果',r.id,reason));
    if(t==='acceptance'&&['通过','不通过','不适用'].includes(r.status)&&(!r.checkpointId||!r.evaluationId||!DateService.fact(r.date)||!r.confirmer||!goodEvidence(r.evidence)))errors.push(issue(t,r,'登记结果',r.id,'缺少适用评估、稳定检查点、确认人、事实日期或证据'));
    if(t==='reviews'&&r.decision==='批准上线'){
      const e=staged.evaluations.find(x=>x.id===r.evaluationId),release=staged.releases.find(x=>x.id===r.releaseId),p=staged.projects.find(x=>x.id===r.projectId);
      const g=e&&gate(staged,r.projectId,e.batchId,settingOf(staged,'报告截至日'),true,e.id);
      if(!g||!release||g.result!=='可提交评审'||!validApp(staged,p,g.calc.batch,e,release)||!validDecision(staged,p,g.calc.batch,e,release))errors.push(issue(t,r,'人工决定',r.decision,'评估、证据或发布尚未达到登记条件'));
    }
  }
  if (errors.length) throw new Error(errorText(errors));
  return staged;
}
const BusinessCommands = Object.freeze({
  context() {return {datasetId:meta.datasetId,revision:meta.revision};},
  execute(candidate, expected = this.context()) {
    const staged = prepareBusinessWrite(candidate, expected);
    if (JSON.stringify(staged) === JSON.stringify(DB)) return false;
    DB = staged;
    markDirty();
    return true;
  }
});

