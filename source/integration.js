const USAGE_TYPES = Object.freeze(['app_open','task_started','task_completed','task_failed']);
const USAGE_EVENT_CONTRACT = Object.freeze({version:1,types:USAGE_TYPES,fields:Object.freeze([
  'eventId','appId','releaseId','operationId','type','occurredAt','outcome','durationMs','version'
])});
const NoopUsageSink = Object.freeze({record(){return {status:'未接入'};}});
function usageKey(r) {
  return JSON.stringify([r.appId,r.releaseId,r.source,r.sourceKey,r.periodStart,r.periodEnd,r.batchKey]);
}
function addUsageSummary(db,input) {
  if(input?.format!=='AIWB-usage-summary'||input.version!==1||!Array.isArray(input.rows)||!input.rows.length||input.rows.length>1000) throw new Error('使用摘要格式或数量无效');
  const staged=clone(db);
  const fields=SCHEMA.usageSummaries.cols.map(c=>c.k).filter(k=>k!=='id');
  const compare=row=>JSON.stringify(fields.map(k=>row[k]==null||row[k]===''?null:USAGE_TYPES.includes(k)?Number(row[k]):String(row[k])));
  let added=0,duplicates=0;
  for(const source of input.rows){
    if(!source||Array.isArray(source)||typeof source!=='object'||Object.keys(source).some(k=>!fields.includes(k))) throw new Error('摘要包含不支持的字段');
    const row={id:nextId('usageSummaries')};
    for(const k of fields)if(Object.hasOwn(source,k))row[k]=source[k];
    const existing=staged.usageSummaries.find(r=>usageKey(r)===usageKey(row));
    if(existing){
      if(compare(existing)!==compare(row))throw new Error('同来源、期间与批次存在不同摘要');
      duplicates++;continue;
    }
    staged.usageSummaries.push(row);added++;
  }
  return {staged,added,duplicates};
}
async function importUsageSummary(file) {
  const context=BusinessCommands.context();
  try {
    if(!file||file.size>1024*1024)throw new Error('摘要超过1 MiB或未选择文件');
    const result=addUsageSummary(DB,JSON.parse(await file.text()));
    BusinessCommands.execute(result.staged,context);
    render();toast('使用摘要新增 '+result.added+' 条，识别重复 '+result.duplicates+' 条');
  } catch(e){toast('摘要导入未完成：'+e.message);}
}
const ANALYSIS_RESULT_FIELDS=Object.freeze(['status','summary','findings','recordRefs','limitations','providerVersion','modelVersion','templateVersion','generatedAt']);
class DisabledProvider {
  async analyze({templateVersion}){return {status:'未配置',summary:'',findings:[],recordRefs:[],limitations:['外部分析未接入'],providerVersion:null,modelVersion:null,templateVersion,generatedAt:null};}
}
class AnalysisService {
  constructor(provider=new DisabledProvider(), timeoutMs=30000){this.provider=provider;this.timeoutMs=timeoutMs;}
  async analyze(db,{type,projectIds,revision,asOf,templateVersion},signal){
    if(!type||!Array.isArray(projectIds)||!projectIds.length||!Number.isSafeInteger(revision)||!validDate(asOf)||!templateVersion) return {status:'范围无效'};
    const projects=db.projects.filter(p=>projectIds.includes(p.id)).map(p=>({id:p.id,stage:p.stage,evaluationId:p.candidateEvaluationId||''}));
    if(projects.length!==new Set(projectIds).size)return {status:'范围无效'};
    const request={type,projects,revision,asOf,templateVersion};
    const response=await runAnalysisAdapter(inner=>this.provider.analyze({...request,signal:inner}),this.timeoutMs,signal);
    return response.status==='返回'?response.value:{status:response.status};
  }
  async run(snapshot, options={}) {
    return executeAnalysis(this.provider,snapshot,options);
  }
}
async function runAnalysisAdapter(invoke,timeoutMs,signal) {
  if (signal?.aborted) return {status:'已取消'};
  const controller=new AbortController();
  let timer,onAbort;
  try {
    return await Promise.race([
      new Promise(resolve=>{
        onAbort=()=>{resolve({status:'已取消'});controller.abort();};
        signal?.addEventListener('abort',onAbort,{once:true});
        timer=setTimeout(()=>{resolve({status:'超时'});controller.abort();},timeoutMs);
      }),
      Promise.resolve().then(()=>controller.signal.aborted?{status:'已取消'}:
        Promise.resolve(invoke(controller.signal)).then(value=>({status:'返回',value}))).catch(()=>({status:'失败'}))
    ]);
  } finally {clearTimeout(timer);signal?.removeEventListener('abort',onAbort);}
}

