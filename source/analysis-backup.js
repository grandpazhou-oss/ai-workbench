// Portable analysis records use one atomic localStorage write during full restore.
const analysisArchiveKey=data=>analysisStoragePrefix(data,'archive').slice(0,-1);
let analysisRevision=0;
function analysisArchive(data) {
  const raw=localStorage.getItem(analysisArchiveKey(data));
  if (raw===null) return {reports:[],drafts:[]};
  const value=JSON.parse(raw);
  if (!value||!Array.isArray(value.reports)||!Array.isArray(value.drafts)) throw new Error('本机分析归档结构损坏');
  return value;
}
function analysisCanonical(value) {
  if (Array.isArray(value)) return '['+value.map(analysisCanonical).join(',')+']';
  if (value&&typeof value==='object') return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+analysisCanonical(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
function validateAnalysisBundle(bundle,metadata) {
  const shape=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.split(' ').length&&keys.split(' ').every(k=>Object.hasOwn(o,k));
  const str=v=>typeof v==='string', text=v=>str(v)&&v.trim().length>0;
  const id=v=>text(v)&&v.length<=500&&!/[\x00-\x1f]/.test(v);
  const stamp=v=>str(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  const strings=v=>Array.isArray(v)&&v.every(str);
  const nullable=v=>v===null||str(v);
  const data=d=>shape(d,'datasetId kind schema revision')&&d.datasetId===metadata.datasetId&&d.kind===metadata.kind&&d.schema===metadata.schema&&count(d.revision);
  const unique=(rows,label)=>{
    const ids=new Set();
    for(const row of rows){if(!row||!id(row.id)||ids.has(row.id))throw new Error(label+'编号缺失或重复');ids.add(row.id);}
    return ids;
  };
  const fail=(label,reason)=>{throw new Error(label+'：'+reason);};
  if(!shape(bundle,'formatVersion reports drafts')||bundle.formatVersion!==1||!Array.isArray(bundle.reports)||!Array.isArray(bundle.drafts))fail('分析备份','格式或版本不支持');
  unique(bundle.reports,'分析报告');unique(bundle.drafts,'分析草稿');
  for(const r of bundle.reports){
    const label='分析报告 '+r.id;
    if(!shape(r,'format formatVersion id programVersion createdAt completedAt status error result snapshotDigest data template scope dates question counts evidence metrics missing limitations provider usage')||
      r.format!=='AIWB-analysis-report'||r.formatVersion!==1||!text(r.programVersion)||!stamp(r.createdAt)||!stamp(r.completedAt)||
      !['成功','失败','未配置','已取消'].includes(r.status)||!nullable(r.error)||!data(r.data)||!/^([a-f0-9]{64})$/.test(r.snapshotDigest))fail(label,'结构、数据集、数据性质或版本无效');
    const template=Object.hasOwn(ANALYSIS_REGISTRY,r.template?.id)&&ANALYSIS_REGISTRY[r.template.id];
    if(!shape(r.template,'id version')||!template||r.template.version!==template.version||
      !shape(r.scope,'kind id label')||!template.scopes.includes(r.scope.kind)||!str(r.scope.label)||
      (r.scope.kind==='region'?r.scope.id!=='':!id(r.scope.id))||!str(r.question)||r.question.length>300)fail(label,'模板或分析范围无效');
    const d=r.dates;
    if(!shape(d,'businessDate referenceDate reportDate frozenAt history start end horizon scheduleEnd')||!stamp(d.frozenAt)||
      !['businessDate','referenceDate','reportDate','end'].every(k=>validDate(d[k]))||!['7','30','90','all'].includes(d.history)||
      !(d.history==='all'?d.start===null:validDate(d.start)&&d.start<=d.end)||
      !(r.template.id==='schedule_coordination'?[7,14,30].includes(d.horizon)&&validDate(d.scheduleEnd):d.horizon===null&&d.scheduleEnd===null))fail(label,'日期口径无效');
    if(!r.counts||Array.isArray(r.counts)||typeof r.counts!=='object'||Object.entries(r.counts).some(([k,v])=>!Object.hasOwn(template.fields,k)||!count(v))||
      !Array.isArray(r.evidence)||!Array.isArray(r.metrics)||!strings(r.missing)||!strings(r.limitations))fail(label,'指标、证据或缺失项结构无效');
    const refs=unique(r.evidence,label+'证据');unique(r.metrics,label+'指标');
    for(const e of r.evidence){
      if(!shape(e,'id table recordId title anchor outsideWindow')||!Object.hasOwn(template.fields,e.table)||!id(e.recordId)||
        e.id!==analysisRef(e.table,e.recordId)||!str(e.title)||!strings(e.anchor)||e.anchor.length!==5||typeof e.outsideWindow!=='boolean'||
        r.scope.kind==='project'&&e.anchor[0]!==r.scope.id||
        r.scope.kind==='app'&&!(e.table==='apps'?e.recordId===r.scope.id:['releases','usageSummaries'].includes(e.table)&&e.anchor[1]===r.scope.id))fail(label,'证据编号、锚点或范围不符');
    }
    for(const m of r.metrics)if(!shape(m,'id label value unit authority evidenceIds note')||
      !['label','unit','authority','note'].every(k=>str(m[k]))||!(m.value===null||Number.isFinite(m.value))||
      !strings(m.evidenceIds)||new Set(m.evidenceIds).size!==m.evidenceIds.length||m.evidenceIds.some(ref=>!refs.has(ref)))fail(label,'指标来源或数值无效');
    const p=r.provider,u=r.usage;
    if(!shape(p,'type supplier state endpointId region model version')||!['mock','disabled'].includes(p.type)||
      !['supplier','endpointId','region','model','version'].every(k=>nullable(p[k]))||!str(p.state)||
      !shape(u,'model templateVersion inputTokens outputTokens cost currency calledAt localDurationMs')||
      u.templateVersion!==r.template.version||!count(u.localDurationMs)||
      ['model','inputTokens','outputTokens','cost','currency','calledAt'].some(k=>u[k]!==null))fail(label,'Provider 或用量格式不支持');
    if(r.status==='成功')validateAnalysisResult(r.result,r);
    else if(r.result!==null)fail(label,'未成功报告不能含成功结论');
  }
  const reports=new Map(bundle.reports.map(r=>[r.id,r]));
  for(const d of bundle.drafts){
    const label='分析草稿 '+d.id,r=reports.get(d.analysisId);
    if(!shape(d,'format formatVersion id createdAt data analysisId snapshotDigest index type title text evidenceIds')||
      d.format!=='AIWB-analysis-draft'||d.formatVersion!==1||!stamp(d.createdAt)||!data(d.data)||!r||
      analysisCanonical(d.data)!==analysisCanonical(r.data)||d.snapshotDigest!==r.snapshotDigest)fail(label,'来源报告缺失或数据集不一致');
    const item=draftRecommendation(r,d.index);
    if(d.type!==item.draftType||d.title!==item.title||d.text!==item.text||
      analysisCanonical(d.evidenceIds)!==analysisCanonical(item.evidenceIds))fail(label,'草稿与来源建议不一致');
  }
  return clone(bundle);
}
function analysisBundle(metadata) {
  return validateAnalysisBundle({formatVersion:1,reports:localAnalyses(metadata,'report',true),drafts:localAnalyses(metadata,'draft',true)},metadata);
}
function prepareAnalysisMerge(metadata,incoming,{memoryOnly=false}={}) {
  // Preserve local-only history. Equal IDs are idempotent; conflicting content is never overwritten.
  const merged=analysisBundle(metadata),added={reports:0,drafts:0};
  for(const kind of ['reports','drafts']){
    const records=new Map(merged[kind].map(row=>[row.id,row]));
    for(const entry of incoming[kind]){
      const old=records.get(entry.id);
      if(old&&analysisCanonical(old)!==analysisCanonical(entry))throw new Error('分析记录同编号内容不一致：'+entry.id+'。请先导出当前完整备份，再在独立浏览器恢复此文件。');
      if(!old){merged[kind].push(entry);added[kind]++;}
    }
  }
  const serialized=JSON.stringify(merged);
  return {added,commit(){
    if(memoryOnly){
      for(const [kind,list] of [['report',merged.reports],['draft',merged.drafts]])
        for(const entry of list)analysisMemory.set(analysisStoragePrefix(metadata,kind)+entry.id,entry);
      analysisChanged(metadata);
      return;
    }
    try{localStorage.setItem(analysisArchiveKey(metadata),serialized);}
    catch(_){throw new Error('本机分析存储不足或不可写，原数据未改变。请释放空间或换浏览器后重试。');}
    for(const [kind,list] of [['report',merged.reports],['draft',merged.drafts]])
      for(const entry of list)analysisMemory.delete(analysisStoragePrefix(metadata,kind)+entry.id);
    analysisChanged(metadata);
  }};
}
