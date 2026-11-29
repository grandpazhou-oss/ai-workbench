// Local-only records, isolated by data nature and dataset ID. Never part of business writes.
const analysisMemory=new Map();
const analysisDatasetRevisions=new Map();
const analysisIdentity=data=>JSON.stringify([data.kind,data.datasetId]);
const analysisRevisionOf=data=>analysisDatasetRevisions.get(analysisIdentity(data))||0;
function analysisChanged(data){analysisRevision++;analysisDatasetRevisions.set(analysisIdentity(data),analysisRevisionOf(data)+1);}
function analysisStoragePrefix(data,kind) {
  return 'aiwb.v13.analysis.'+encodeURIComponent(data.kind)+'.'+encodeURIComponent(data.datasetId)+'.'+kind+'.';
}
function storeAnalysis(data,kind,entry) {
  analysisChanged(data);
  const key=analysisStoragePrefix(data,kind)+entry.id;
  try {
    localStorage.setItem(key,JSON.stringify(entry));
    analysisMemory.delete(key);
    if(data.datasetId===meta.datasetId&&data.kind===meta.kind)resumeCheckpoint();
    return true;
  } catch (_) {
    analysisMemory.set(key,entry);
    if(data.datasetId===meta.datasetId&&data.kind===meta.kind)resumeCheckpoint();
    return false;
  }
}
function localAnalyses(data,kind,strict=false) {
  const prefix=analysisStoragePrefix(data,kind), entries=new Map();
  try {
    for(const entry of analysisArchive(data)[kind==='report'?'reports':'drafts']) {
      if(entry?.data?.kind!==data.kind||entry.data.datasetId!==data.datasetId)throw new Error('本机分析归档数据集不一致');
      entries.set(prefix+entry.id,entry);
    }
    for (let i=0;i<localStorage.length;i++) {
      const key=localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      try {
        const entry=JSON.parse(localStorage.getItem(key));
        if (entry?.data?.kind===data.kind&&entry.data.datasetId===data.datasetId&&key===prefix+entry.id) entries.set(key,entry);
        else if(strict)throw new Error('本机分析记录的数据集或编号不一致');
      } catch (error) {if(strict)throw error;}
    }
  } catch (error) {if(strict)throw new Error('无法完整读取本机分析历史：'+error.message);}
  for (const [key,entry] of analysisMemory) if (key.startsWith(prefix)) entries.set(key,entry);
  return [...entries.values()].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))||String(b.id).localeCompare(String(a.id)));
}
function analysisReports(data) {
  return localAnalyses(data,'report').filter(r=>r.format==='AIWB-analysis-report'&&r.formatVersion===1&&
    Object.hasOwn(ANALYSIS_REGISTRY,r.template?.id)&&r.scope&&typeof r.dates?.frozenAt==='string'&&r.usage&&r.provider&&
    Array.isArray(r.metrics)&&Array.isArray(r.evidence)&&r.evidence.every(e=>e&&Object.hasOwn(SCHEMA,e.table))&&
    Array.isArray(r.missing)&&Array.isArray(r.limitations)&&
    (r.status!=='成功'||r.result&&['findings','risks','recommendations'].every(k=>Array.isArray(r.result[k]))));
}
function analysisPersisted(data,kind,id) {
  const entry=localAnalyses(data,kind).find(r=>r.id===id);
  return !!entry&&analysisEntryPersisted(data,kind,entry);
}
function analysisEntryPersisted(data,kind,entry){
  try{
    const direct=JSON.parse(localStorage.getItem(analysisStoragePrefix(data,kind)+entry.id)||'null');
    if(direct&&analysisCanonical(direct)===analysisCanonical(entry))return true;
    const archived=analysisArchive(data)[kind==='report'?'reports':'drafts'].find(r=>r.id===entry.id);
    if(archived&&analysisCanonical(archived)===analysisCanonical(entry))return true;
  }catch(_){}
  return resumeAnalysisSaved(data,kind,entry.id,entry);
}
