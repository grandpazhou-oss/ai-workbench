const ANALYSIS_CATEGORY = Object.freeze({
  projects:'project', milestones:'schedule', pending:'schedule', requirements:'demand',
  batches:'measurement', evaluations:'quality', evaluationMetrics:'quality', acceptance:'quality', checkpoints:'quality',
  reviews:'quality', finance:'cost', costs:'cost', apps:'application', releases:'application', usageSummaries:'usage'
});
function analysisProse(s,limit) {
  // Metrics, dates and counts are represented by IDs, never accepted as provider prose.
  if (typeof s!=='string'||!s.trim()||s.length>limit) return false;
  const text=s.normalize('NFKC');
  return !/\p{N}|百分之|[零〇一二三四五六七八九十百千万亿两壹贰叁肆伍陆柒捌玖拾佰仟]+[约余多来左右几又点零一二三四五六七八九\s]*(?:个|项|笔|件|小时|分钟|天|周|月|年|元|倍|人|次|条|种|成|人民币|美元|日元|欧元|港币)/u.test(text)&&
    !/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|hundred|thousand|million|billion|trillion|half|dozen)\b/i.test(text);
}
function validateAnalysisResult(result,snapshot,maxBytes=ANALYSIS_DEFAULT_CONFIG.maxOutputBytes) {
  if (!result||Object.keys(result).sort().join(',')!=='findings,recommendations,risks,summary'||
      !analysisProse(result.summary,600)||new TextEncoder().encode(JSON.stringify(result)).length>maxBytes)
    throw new Error('分析结果结构无效或含未经校验的数值');
  const evidence=new Set(snapshot.evidence.map(r=>r.id)), metrics=new Set(snapshot.metrics.map(m=>m.id));
  const template=analysisTemplate(snapshot.template.id);
  const refs=(items,allowed)=>Array.isArray(items)&&items.length<=8&&
    new Set(items).size===items.length&&items.every(id=>allowed.has(id));
  for (const key of ['findings','risks','recommendations']) {
    const recommendation=key==='recommendations',list=result[key];
    const keys=recommendation?'draftType,evidenceIds,metricIds,text,title':'evidenceIds,metricIds,text,title';
    if (!Array.isArray(list)||list.length>8) throw new Error('结果列表超出约定');
    for (const item of list) {
      if (!item||Object.keys(item).sort().join(',')!==keys||!analysisProse(item.title,120)||!analysisProse(item.text,600)||
        !refs(item.evidenceIds,evidence)||!refs(item.metricIds,metrics)||!item.evidenceIds.length&&!item.metricIds.length||
        recommendation&&(!item.evidenceIds.length||!template.draftTypes.includes(item.draftType)))
        throw new Error('结果包含无效字段、无来源数值或超范围证据');
    }
  }
  return freezeAnalysis(clone(result));
}
class MockProvider {
  async analyze({snapshot,signal}) {
    // A short local delay makes running and cancellation observable in the offline UI.
    await new Promise(resolve=>{
      let timer;
      const done=()=>{clearTimeout(timer);signal?.removeEventListener('abort',done);resolve();};
      timer=setTimeout(done,350);
      signal?.addEventListener('abort',done,{once:true});
      if (signal?.aborted) done();
    });
    const question=snapshot.question;
    const keywords=['阻断','费用','金额','预算','路线','优先级','负责人','延期','逾期','验收','证据','版本','复审','发布','使用','效率','财务','需求','顺序','近期'];
    const tokens=keywords.filter(word=>question.includes(word));
    const matches=x=>tokens.filter(word=>(x.title+x.text).includes(word)).length;
    const ordered=snapshot.signals.slice().sort((a,b)=>matches(b)-matches(a));
    const format=({title,text,evidenceIds,metricIds})=>({title,text,evidenceIds,metricIds});
    const findings=ordered.filter(x=>x.level==='finding').slice(0,5).map(format);
    const risks=ordered.filter(x=>x.level==='risk').slice(0,5).map(format);
    const recommendations=ordered.filter(x=>x.draftType).slice(0,8).map(x=>({...format(x),draftType:x.draftType}));
    return {
      summary:findings.length||risks.length?'依据所选范围的登记记录整理复核要点。请按证据核对相关发现、缺失项和后续建议。':'所选范围暂无可归纳的登记事实。请核对数据范围与历史窗口。',
      findings,risks,recommendations
    };
  }
}
async function executeAnalysis(provider,snapshot,{config=ANALYSIS_DEFAULT_CONFIG,signal,onState,id='AN-'+uid()}={}) {
  const start=new Date(), tick=performance.now();
  const job={
    format:'AIWB-analysis-report',formatVersion:1,id,programVersion:PROGRAM_VERSION,createdAt:start.toISOString(),completedAt:null,
    status:'待执行',error:null, result:null,
    snapshotDigest:snapshot.digest, data:snapshot.data, template:snapshot.template, scope:snapshot.scope,
    dates:snapshot.dates,question:snapshot.question,
    counts:Object.fromEntries(Object.entries(snapshot.facts).map(([table,rows])=>[table,rows.length])),
    evidence:snapshot.evidence,metrics:snapshot.metrics,missing:snapshot.missing,limitations:snapshot.limitations,
    provider:{type:config.provider,supplier:config.supplier,state:config.enabled?'本地模拟':'未配置',
      endpointId:config.endpointId,region:config.region,model:config.model,version:config.provider==='mock'?'1.0.0':null},
    usage:{model:null,templateVersion:snapshot.template.version,inputTokens:null,outputTokens:null,cost:null,currency:null,
      calledAt:null,localDurationMs:null}
  };
  const finish=(status,error=null)=>{
    job.status=status;
    job.error=error;
    job.completedAt=new Date().toISOString();
    job.usage.localDurationMs=Math.round(performance.now()-tick);
    return freezeAnalysis(job);
  };
  onState?.('待执行');
  if (signal?.aborted) return finish('已取消');
  if (!config.enabled||config.provider!=='mock') return finish('未配置','外部 Provider 未接入');
  if (config.budget.remaining!==null&&config.budget.remaining<=0) return finish('失败','可用额度不足');
  const dataClasses=Object.keys(snapshot.facts).filter(t=>snapshot.facts[t].length).map(t=>ANALYSIS_CATEGORY[t]);
  if (dataClasses.some(key=>!config.allowedDataCategories.includes(key))) return finish('失败','所选数据类别未获允许');
  if (snapshot.inputBytes>config.maxInputBytes) return finish('失败','输入超过本地上限，请缩小范围');
  onState?.('执行中');
  const response=await runAnalysisAdapter(inner=>provider.analyze({snapshot,signal:inner}),config.timeoutMs,signal);
  if (response.status==='已取消') return finish('已取消');
  if (response.status==='超时') return finish('失败','本地模拟执行超时');
  if (response.status!=='返回') return finish('失败','本地 Provider 执行异常');
  try {
    job.result=validateAnalysisResult(response.value,snapshot,config.maxOutputBytes);
    return finish('成功');
  } catch (_) { return finish('失败','分析结果格式、证据范围或数值来源校验失败'); }
}
function comparableAnalyses(a,b) {
  if (!a||!b||a.id===b.id||a.status!=='成功'||b.status!=='成功') return false;
  const key=r=>JSON.stringify([
    r.data.datasetId,r.data.kind,r.data.schema,r.template.id,r.template.version,r.scope.kind,r.scope.id,
    r.question,r.dates.history,r.dates.start,r.dates.end,r.dates.businessDate,r.dates.referenceDate,r.dates.reportDate,r.dates.horizon,
    r.provider.type,r.provider.version,r.provider.model
  ]);
  return key(a)===key(b);
}
