const BACKUP_FORMAT = 'AIWB-full-backup';
const PROJECT_FORMAT = 'AIWB-project-evidence-v1.3.0';
const PROJECT_FORMAT_V12 = 'AIWB-project-evidence-v1.2.0';
const projectEvidenceFormat=format=>format===PROJECT_FORMAT||format===PROJECT_FORMAT_V12;
const HISTORICAL_RESTORE=Symbol('确认历史恢复');
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
const LEGACY_TABLES = ['projects','milestones','timings','params','acceptance','reviews','pending','requirements','apps','costs','settings','batches','snapshots','finance'];
const FROZEN_MEASURES=['nB','nR','b','t','short','eB','eR','vol','mh','rw','net','price','amt'];
function frozenProjectResult(g) {
  const c=g.calc;
  return {
    result:g.result, reasons:g.reasons,
    calc:{batch:c.batch?{id:c.batch.id}:null,par:{ruleVersion:String(c.par.ruleVersion||'')},trace:c.trace,
      provisional:c.provisional,partial:c.partial,
      ...Object.fromEntries(FROZEN_MEASURES.map(key=>[key,Number.isFinite(c[key])?c[key]:null]))},
    decision:{label:g.decision.label,reason:g.decision.reason,valid:g.decision.valid,recordId:g.decision.record?.id||''},
    acceptance:g.acceptance
  };
}
function validateProjectEnvelope(value,row) {
  const shape=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&
    keys.every(key=>Object.hasOwn(obj,key));
  const strings=(obj,keys)=>keys.every(key=>typeof obj[key]==='string');
  const g=value.result,c=g.calc,d=g.decision,a=g.acceptance;
  if (!shape(value,['format','scope','ruleVersion','version','projectId','asOf','created','reason','revision','meta','source','result'])||
      !strings(value,['ruleVersion','version','projectId','asOf','created','reason'])||value.created!==row.created||
      !shape(value.meta,['schema','datasetId','revision','kind','created'])||
      value.revision!==num(row.revision)||value.revision!==value.meta.revision||
      !shape(g,['result','reasons','calc','decision','acceptance'])||typeof g.result!=='string'||g.reasons.some(x=>typeof x!=='string')||
      !shape(c,['batch','par','trace','provisional','partial',...FROZEN_MEASURES])||typeof c.trace!=='string'||
      typeof c.provisional!=='boolean'||typeof c.partial!=='boolean'||
      FROZEN_MEASURES.some(key=>c[key]!==null&&!Number.isFinite(c[key]))||
      c.batch!==null&&(!shape(c.batch,['id'])||!value.source.batches.some(b=>b.id===c.batch.id))||
      !shape(c.par,['ruleVersion'])||typeof c.par.ruleVersion!=='string'||
      !shape(d,['label','reason','valid','recordId'])||!strings(d,['label','reason','recordId'])||typeof d.valid!=='boolean'||
      d.recordId&&!value.source.reviews.some(r=>r.id===d.recordId)||
      !shape(a,['version','status'])||!strings(a,['version','status']))
    throw new Error('单项目快照包含不支持的元数据、结果字段或范围外引用');
}
function projectSlice(db, id, {strictScope=true}={}) {
  const out = emptyDB();
  for (const table of TABLES) {
    if (table === 'snapshots' || table === 'settings') continue;
    out[table] = db[table].filter(row => table === 'projects' || table === 'params' ? row.id === id : row.projectId === id);
  }
  const appIds = new Set(out.apps.map(row => row.id));
  const evalIds = new Set(out.evaluations.map(row => row.id));
  out.releases = db.releases.filter(row => appIds.has(row.appId));
  out.usageSummaries = db.usageSummaries.filter(row => appIds.has(row.appId));
  out.evaluationMetrics = db.evaluationMetrics.filter(row => evalIds.has(row.evaluationId));
  if (strictScope&&out.pending.some(hasAnalysisOrigin)) {
    const localRefs=new Set(TABLES.flatMap(table=>out[table].map(row=>JSON.stringify([table,row.id]))));
    out.pending=out.pending.map(row=>{
      if (!hasAnalysisOrigin(row)) return row;
      let refs;
      try {refs=JSON.parse(row['_x:来源证据编号']);} catch (_) {}
      return {...row,'_x:来源证据编号':JSON.stringify(Array.isArray(refs)?refs.filter(ref=>localRefs.has(ref)):[])};
    });
  }
  const keep = ['数据类型','报告截至日','内部单价','内部单价确认人','内部单价确认日期','内部单价依据'];
  out.settings = db.settings.filter(r => keep.includes(r.id)).map(({id,val}) => ({id,val}));
  const ids=restoredDecisionIds(db).filter(id=>out.reviews.some(r=>r.id===id));
  if(ids.length)out.settings.push({id:'恢复时决定编号',val:JSON.stringify(ids)});
  for(const table of TABLES){
    if (strictScope) {
      const fields=new Set(SCHEMA[table].cols.map(c=>c.k));
      out[table]=out[table].map(row=>Object.fromEntries(Object.entries(row).filter(([key,value])=>
        (fields.has(key)||key.startsWith('_x:')||key==='__row'&&Number.isSafeInteger(value))&&
        (value===null||['string','number','boolean'].includes(typeof value)))));
    }
    const names=(db._extraHeaders?.[table]||[]).filter(h=>out[table].some(r=>Object.hasOwn(r,'_x:'+h)));
    if(names.length)out._extraHeaders[table]=names;
  }
  return clone(out);
}
function validateSnapshot(value, row) {
  if (!value || !(projectEvidenceFormat(value.format)||['AIWB-snapshot-v1.1','AIWB-snapshot-v1.1.1'].includes(value.format)) ||
      !value.source || !value.meta || !value.result?.calc || !Array.isArray(value.result.reasons) || value.projectId !== row.projectId ||
      !validDate(value.asOf) || value.asOf !== row.asOf || !Number.isFinite(Date.parse(value.created))) throw new Error('快照结构、项目或日期无效');
  const current = projectEvidenceFormat(value.format);
  if (current && (value.scope !== '项目' || value.meta.schema !== DATA_VERSION)) throw new Error('项目证据范围不符');
  const keys = current ? TABLES : LEGACY_TABLES;
  if (keys.some(k => !Array.isArray(value.source[k]))) throw new Error('快照缺少业务表');
  if (value.format===PROJECT_FORMAT) validateProjectEnvelope(value,row);
  if (value.source.snapshots.length) throw new Error('快照不能嵌套历史快照');
  if (current && (value.source.projects.length !== 1 || value.source.projects[0].id !== value.projectId ||
    JSON.stringify(projectSlice(value.source,value.projectId,{strictScope:value.format===PROJECT_FORMAT})) !== JSON.stringify(value.source))) throw new Error('快照含范围外数据');
  const migrated = current ? {db:value.source,meta:value.meta} : migrate(clone(value.source),clone(value.meta));
  const errors = [...validateMeta(migrated.meta,migrated.db),...validateData(migrated.db,{checkSize:false})];
  if (!migrated.db.projects.some(p=>p.id===value.projectId) || errors.length) throw new Error('快照内部引用无效：'+errorText(errors.slice(0,3)));
}
function snapshotRead(db,id) {
  const rows = db.snapshots.filter(r => r.snapshotId === id).sort((a,b) => num(a.part)-num(b.part));
  if (!rows.length || rows.length !== num(rows[0].parts) || rows.some((r,i) => num(r.part)!==i+1 || num(r.parts)!==rows.length ||
      ['projectId','asOf','created','revision'].some(k=>r[k]!==rows[0][k]))) throw new Error('快照片段缺失、重复或不一致');
  const value = JSON.parse(rows.map(r=>r.payload).join(''));
  validateSnapshot(value,rows[0]);
  return value;
}
function backupValue(db, m, now=new Date()) {
  return {format:BACKUP_FORMAT,formatVersion:2,programVersion:PROGRAM_VERSION,exportedAt:now.toISOString(),meta:clone(m),db:clone(db),analysis:analysisBundle(m)};
}
function prepareBackup(value) {
  if (!value || value.format!==BACKUP_FORMAT || ![1,2].includes(value.formatVersion) || !Number.isFinite(Date.parse(value.exportedAt))) throw new Error('不是支持的完整备份格式');
  if(value.formatVersion===1&&Object.hasOwn(value,'analysis'))throw new Error('旧版备份不能包含未声明的分析记录');
  if(value.formatVersion===2&&Object.keys(value).sort().join(',')!=='analysis,db,exportedAt,format,formatVersion,meta,programVersion')throw new Error('完整备份包含缺失或不支持的字段');
  if(value.formatVersion===2&&new Date(value.exportedAt).toISOString()!==value.exportedAt)throw new Error('完整备份导出时间无效');
  if (!value.meta || !value.db) throw new Error('备份缺少元数据或业务表');
  const old = normalizeMeta(value.meta), source = clone(value.db);
  const errors = validateMeta(old,source);
  if (errors.length) throw new Error(errorText(errors));
  const tables = old.schema===DATA_VERSION ? TABLES : LEGACY_TABLES;
  if (tables.some(k=>!Array.isArray(source[k])) || Object.keys(source).some(k=>!TABLES.includes(k)&&k!=='_extraHeaders')) throw new Error('备份缺表或包含未知业务表');
  const staged = migrate(source,old), issues = validateData(staged.db);
  if (issues.length) throw new Error(errorText(issues));
  const analysis=value.formatVersion===2?validateAnalysisBundle(value.analysis,staged.meta):null;
  return {...staged,analysis,exportedAt:value.exportedAt};
}
function exportFullBackup() {
  try {
    if(analysisActive)throw new Error('请等待当前分析完成或取消后再备份');
    const value=backupValue(DB,meta),blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'});
    if(blob.size>MAX_BACKUP_BYTES)throw new Error('完整备份超过20 MiB，请缩小数据集后重试');
    dl(blob,'AI推进工作台_完整备份_'+filePrefix()+stamp()+'.json');
    toast('已发起完整备份下载，含 '+value.analysis.reports.length+' 份分析和 '+value.analysis.drafts.length+' 条草稿；未确认落盘，未清除未保存风险，请检查下载目录');
  }catch(e){toast('备份未导出：'+e.message);}
}
async function restoreFullBackup(file) {
  if (!file || file.size>MAX_BACKUP_BYTES) {toast('备份超过20 MiB或未选择文件');return false;}
  const context=BusinessCommands.context(),token=session,analysisToken=analysisRevision;
  try {
    if(analysisActive)throw new Error('请等待当前分析完成或取消后再恢复');
    const staged=prepareBackup(JSON.parse(await file.text()));
    if(session!==token || context.revision!==meta.revision||analysisRevision!==analysisToken||analysisActive) throw new Error('读取期间当前数据或分析记录发生变化');
    const archive=staged.analysis?prepareAnalysisMerge(staged.meta,staged.analysis):null;
    const history=staged.meta.datasetId===meta.datasetId?historyIssues(DB,staged.db):[];
    const message='完整备份：'+staged.meta.kind+'；导出 '+staged.exportedAt+'；修订 '+staged.meta.revision+
      '；项目 '+staged.db.projects.length+'。'+(history.length?'\n已知登记历史存在差异，将按历史恢复并标记待复核：\n'+errorText(history.slice(0,15)):'')+
      (archive?'\n含分析 '+staged.analysis.reports.length+' 份、草稿 '+staged.analysis.drafts.length+' 条，将合并到此数据集本机历史（新增 '+archive.added.reports+' / '+archive.added.drafts+'），相同记录不重复，草稿不会自动登记。':'\n旧版备份只包含业务数据，没有分析历史或业务草稿；本机已有分析记录保留。')+
      '\n恢复会替换当前内存数据，解除原文件绑定。继续？';
    if(!await confirmWorkProtection('恢复完整JSON备份'))return false;
    if(session!==token||context.revision!==meta.revision||analysisRevision!==analysisToken||analysisActive)throw new Error('确认期间当前数据或分析记录发生变化');
    if(!confirm(message))return false;
    // Restored backups have an explicit historical context. A new registration can provide fresh authority.
    staged.meta.historyReview=JSON.stringify({at:staged.exportedAt,revision:staged.meta.revision,scope:'全库',changeCount:history.length,changed:history.slice(0,100).map(x=>({sheet:x.sheet,id:x.id,reason:x.reason}))});
    installData(staged.db,staged.meta,{allowHistorical:HISTORICAL_RESTORE,commit:archive?.commit,warnings:['已恢复全库备份，范围及时间：'+staged.exportedAt+'。人工历史请按适用版本复核。',archive?'分析和草稿已保存到本机；证据失效时须重新分析，草稿仍需人工登记。':'此旧版备份不含分析记录。',...staged.migrationNotes,...businessWarnings(staged.db)]});
    toast('完整备份已恢复'+(archive?'，分析和草稿已保存到本机':'（旧版业务备份）')+'；原文件绑定已解除，请另存文件');
    return true;
  } catch(e) {toast('恢复未完成：'+e.message);return false;}
}

