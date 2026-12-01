let analysisConfig=ANALYSIS_DEFAULT_CONFIG, analysisActive=null;
const ANALYSIS_HISTORY_NOTICE='该报告保留生成时的指标与结论；证据链接打开当前台账。当前版本未完整归档当时全部原始输入，不能只凭摘要指纹重放原始分析。';
function analysisUI() {
  return ui.analysis||(ui.analysis={tab:'new',type:'portfolio_overview',scopeKind:'',scopeId:'',history:'30',
    horizon:7,question:'',status:'',error:'',reportId:'',compareId:''});
}
function analysisOption(id,label,current) {
  return '<option value="'+esc(id)+'"'+(String(current)===String(id)?' selected':'')+'>'+esc(label)+'</option>';
}
function analysisButton(label,act,id='',cls='') {
  return actionButton(label,'analysis-'+act,id?'data-id="'+esc(id)+'"':'',cls);
}
function analysisSetup(s) {
  const t=analysisTemplate(s.type), busy=analysisActive?.session===session;
  const date=analysisDates(DB,s.history,t.id==='schedule_coordination'?Number(s.horizon):null,new Date());
  const options=analysisScopeOptions(DB,s.scopeKind);
  const scoped=s.scopeKind==='region'||options.some(([id])=>id===s.scopeId);
  const field=(id,label,items,current)=>'<label for="analysis-'+id+'">'+esc(label)+'<select id="analysis-'+id+
    '" data-analysis-field="'+id+'">'+items.map(([id,text])=>analysisOption(id,text,current)).join('')+'</select></label>';
  const choice=Object.values(ANALYSIS_REGISTRY).map(template=>'<button type="button" class="analysis-template" data-act="analysis-type" data-id="'+
    template.id+'" aria-pressed="'+(s.type===template.id)+'"><strong>'+esc(template.name)+'</strong><small>'+esc(template.short)+'</small></button>').join('');
  return '<section class="analysis-section"><div class="analysis-section-head"><h3>选择分析主题</h3></div><div class="analysis-template-grid">'+choice+'</div></section>'+
    '<section class="card analysis-section analysis-form" aria-labelledby="analysis-settings-title">'+
    '<div class="analysis-section-head"><div><h3 id="analysis-settings-title">'+esc(t.name)+'</h3><p>'+esc(t.purpose)+'</p></div>'+
    '<span class="tag b-mut">风险等级 · '+esc(t.risk)+'</span></div>'+
    '<div class="analysis-fields">'+field('scopeKind','分析范围',[['','请选择范围'],...t.scopes.map(key=>[key,ANALYSIS_SCOPE_LABELS[key]])],s.scopeKind)+
    (s.scopeKind&&s.scopeKind!=='region'?field('scopeId',ANALYSIS_SCOPE_LABELS[s.scopeKind],
      [['','请选择记录'],...options.map(([id,label])=>[id,s.scopeKind==='department'?label:label+' · '+id])],s.scopeId):'')+
    field('history','历史观察窗口',[['7','近 7 天'],['30','近 30 天'],['90','近 90 天'],['all','全部历史']],s.history)+
    (t.id==='schedule_coordination'?field('horizon','计划窗口',[['7','未来 7 天'],['14','未来 14 天'],['30','未来 30 天']],s.horizon):'')+'</div>'+
    '<p class="analysis-dates">上海业务日 '+esc(date.businessDate)+' · 管理参考日 '+esc(date.referenceDate)+
    ' · 报告截至日 '+esc(date.reportDate)+'<br>事实观察 '+esc(date.start||'最早登记')+' 至 '+esc(date.end)+
    (date.scheduleEnd?' · 计划 '+esc(date.referenceDate)+' 至 '+esc(date.scheduleEnd):'')+' · 快照在执行时生成</p>'+
    '<label class="analysis-question" for="analysis-question">分析问题</label><textarea id="analysis-question" rows="2" maxlength="300" placeholder="'+esc(t.questions[0])+'">'+esc(s.question)+'</textarea>'+
    '<div class="analysis-questions" aria-label="推荐问题">'+t.questions.map((q,i)=>analysisButton(q,'question',String(i),'sm')).join('')+'</div>'+
    '<div class="analysis-form-foot">'+
    '<p class="muted">按所选范围读取必要字段。'+(analysisConfig.enabled?'模拟按关键词整理本地事实。':'可在当前会话启用本地模拟。')+'</p>'+
    '<button type="button" class="btn pri" data-act="analysis-start"'+(busy||!analysisConfig.enabled||!scoped?' disabled':'')+'>开始分析</button></div></section>';
}
function analysisJobStatus(s) {
  const busy=analysisActive?.session===session;
  return '<div class="analysis-job-status"'+((!s.status&&!s.error&&!busy||s.tab==='report'&&s.status==='成功'&&!s.error)?' hidden':'')+'>'+
    '<p role="status" aria-live="polite">'+esc(s.status)+(s.error?' · '+esc(s.error):'')+'</p>'+
    (busy?analysisButton('取消分析','cancel','','sm'):'')+'</div>';
}
function analysisEvidenceButton(report,id) {
  const ref=report.evidence.find(r=>r.id===id);
  if (!ref) return '';
  const valid=analysisCurrentEvidence(report,id);
  return analysisButton((valid?'':'引用失效 · ')+SCHEMA[ref.table].title+' · '+ref.title,'evidence',ref.id,'sm');
}
function analysisCurrentEvidence(report,id) {
  try {return analysisResolveEvidence(report,id,DB,meta);} catch (_) {return null;}
}
function analysisCurrentChanges(report) {
  const reasons=[];
  if(report.data.revision!==meta.revision)reasons.push('报告输入修订 '+report.data.revision+'，当前修订 '+meta.revision);
  let invalid=0,renamed=0;
  for(const ref of report.evidence){
    const current=analysisCurrentEvidence(report,ref.id);
    if(!current)invalid++;
    else if(analysisTitle(current.table,current.row)!==ref.title)renamed++;
  }
  if(invalid)reasons.push(invalid+' 条证据引用已失效或无法定位（删除、范围或关联变化）');
  if(renamed)reasons.push(renamed+' 条证据当前名称与报告引用标题不同');
  return reasons;
}
function analysisHistoryNotice(report) {
  const changes=analysisCurrentChanges(report);
  return '<p class="muted" data-analysis-history-notice>'+esc(ANALYSIS_HISTORY_NOTICE)+'</p>'+
    (changes.length?'<p class="analysis-alert" data-analysis-current-changed><strong>当前台账已变化</strong> · '+esc(changes.join('；'))+'。历史指标与结论保持原样，请核对当前证据。</p>':'');
}
function openAnalysisExport(report) {
  const changes=analysisCurrentChanges(report);
  const provider=report.provider.type==='mock'?'本地模拟，仅供流程演练':report.provider.type;
  const text='单份分析报告说明\n报告编号：'+report.id+'\n数据性质：'+report.data.kind+'\n报告来源：'+provider+'\n报告输入修订：'+report.data.revision+
    '\n说明生成时间：'+new Date().toISOString()+'\n\n'+ANALYSIS_HISTORY_NOTICE+'\n\n'+
    (changes.length?'当前台账已变化：'+changes.join('；'):'当前修订与已有证据引用检查未发现差异；这不等于完整原始输入已归档。')+
    '\n\n单份报告 JSON 不等于整个工作台恢复文件。换浏览器、电脑或升级时，请另行下载完整JSON备份。\n'+
    '配套 JSON 保持原报告格式与内容；本说明不修改历史报告。下载已发起不代表已确认落盘，请检查下载目录。\n';
  showModal('<h3 id="modal-title">保存单份报告JSON</h3><p>报告来源：'+esc(provider)+'。</p><p>单份分析报告，不等于整个工作台恢复文件。换浏览器或电脑请使用完整JSON备份。</p>'+
    analysisHistoryNotice(report)+'<p class="muted">JSON 保持原报告格式与内容。可同时另行下载本页说明，和报告保存在一起。</p>'+
    '<p id="analysis-export-error" class="err" role="alert"></p><div class="mact">'+actionButton('取消','close')+
    analysisButton('下载报告说明','download-note',report.id)+analysisButton('下载单份报告JSON','download-confirm',report.id,'pri')+'</div>');
  document.querySelector('#modal [data-act="analysis-download-note"]').addEventListener('click',()=>download('txt',text));
  document.querySelector('#modal [data-act="analysis-download-confirm"]').addEventListener('click',()=>download('json',JSON.stringify(report,null,2)));
  function download(extension,content){
    const error=document.getElementById('analysis-export-error');error.textContent='';
    try{
      dl(new Blob([content],{type:extension==='json'?'application/json':'text/plain;charset=utf-8'}),
        '分析报告_'+(report.data.kind==='示例数据'?'示例_':'')+report.id+(extension==='txt'?'_说明':'')+'.'+extension);
      toast('已发起'+(extension==='json'?'单份报告':'报告说明')+'下载，浏览器未确认落盘；请检查下载目录');
    }catch(e){error.textContent='下载未成功发起：'+e.message+'。报告仍在当前工作区，请重试或下载完整JSON备份。';toast('下载未成功发起，请查看报告导出提示');}
  }
}
function analysisMetricValue(m) {
  return m.unit?f1(m.value)+(m.value==null?'':' '+m.unit):m.note||'未知';
}
function analysisMetricRows(metrics) {
  if (!metrics.length) return '<p class="muted">所选范围暂无可列示指标。</p>';
  return '<dl class="analysis-metrics">'+metrics.map(m=>'<div><dt>'+esc(m.label)+'</dt><dd><strong>'+esc(analysisMetricValue(m))+
    '</strong><small>'+esc(m.authority+(m.note&&m.unit?' · '+m.note:''))+'</small></dd></div>').join('')+'</dl>';
}
function analysisFindings(report,key,label) {
  const list=report.result[key];
  return '<section class="card analysis-section analysis-findings"><h3>'+label+'</h3>'+
    (list.length?list.map((item,i)=>'<article><h4>'+esc(item.title)+'</h4><p>'+esc(item.text)+'</p>'+
      (item.metricIds.length?'<p class="analysis-linked-metrics">'+item.metricIds.map(id=>{
        const m=report.metrics.find(x=>x.id===id);
        return m?esc(m.label)+' <strong>'+esc(analysisMetricValue(m))+'</strong>':'';
      }).filter(Boolean).join(' · ')+'</p>':'')+
      '<div class="analysis-evidence-links">'+item.evidenceIds.map(id=>analysisEvidenceButton(report,id)).join('')+'</div>'+
      (key==='recommendations'?'<div class="analysis-draft-action">'+analysisButton('生成'+ANALYSIS_DRAFT_TYPES[item.draftType]+'草稿','make-draft',String(i),'sm')+'</div>':'')+
      '</article>').join(''):'<p class="muted">暂无可列示项目。</p>')+'</section>';
}
function analysisComparison(report,previous) {
  if (!comparableAnalyses(report,previous)) return '';
  const matches=new Map(previous.metrics.map(m=>[m.id,m]));
  const rows=report.metrics.map(m=>[m,matches.get(m.id)]).filter(([a,b])=>b&&a.unit&&a.unit===b.unit&&a.authority===b.authority);
  return '<section class="card analysis-section" id="analysis-comparison"><h3>可比指标</h3><p>同数据范围、观察口径、问题与模板版本。'+
    '当前修订 '+esc(report.data.revision)+' · 对照修订 '+esc(previous.data.revision)+' · '+esc(previous.id)+'</p>'+
    '<dl class="analysis-metrics">'+rows.map(([a,b])=>'<div><dt>'+esc(a.label)+'</dt><dd>'+
      esc(analysisMetricValue(b)+' → '+analysisMetricValue(a))+'</dd></div>').join('')+'</dl></section>';
}
function analysisReportView(report,reports,s) {
  const t=analysisTemplate(report.template.id);
  const comparable=reports.filter(r=>comparableAnalyses(report,r));
  const toolbar='<div class="analysis-report-actions">'+
    analysisButton('保存单份报告JSON','download',report.id)+analysisButton('用当前数据重新分析','rerun',report.id,'pri')+'</div>';
  const overview='<section class="card analysis-section analysis-result-lead"><div class="analysis-section-head"><div>'+
    '<h3>'+esc(t.name)+' · '+esc(report.scope.label)+'</h3><p>'+esc(report.data.kind)+' · 修订 '+esc(report.data.revision)+' · '+esc(report.status)+'</p></div>'+
    (report.provider.type==='mock'?'<span class="tag b-warn">模拟结果</span>':'')+'</div>'+
    analysisHistoryNotice(report)+
    (report.result?'<p>'+esc(report.result.summary)+'</p>':'<p>'+esc(report.error||report.status)+'</p>')+
    '<dl class="analysis-report-dates"><div><dt>上海业务日</dt><dd>'+esc(report.dates.businessDate)+'</dd></div>'+
    '<div><dt>管理参考日</dt><dd>'+esc(report.dates.referenceDate)+'</dd></div>'+
    '<div><dt>报告截至日</dt><dd>'+esc(report.dates.reportDate)+'</dd></div>'+
    '<div><dt>快照时间</dt><dd>'+esc(report.dates.frozenAt.replace('T',' ').replace(/\.\d+Z$/,' UTC'))+'</dd></div></dl>'+
    '<p class="muted">事实观察 '+esc(report.dates.start||'最早登记')+' 至 '+esc(report.dates.end)+' · 模板 '+esc(report.template.version)+'</p>'+
    '<details><summary>修订、问题与用量</summary><p>'+esc(report.id)+' · '+esc(report.question)+'</p>'+
    '<p class="analysis-digest">快照 SHA-256 '+esc(report.snapshotDigest)+'</p>'+
    '<p>模型、Token、外部调用时间与费用 · 未知（未接入）</p><p>本地耗时 '+esc(report.usage.localDurationMs)+' ms</p></details>'+
    (analysisPersisted(meta,'report',report.id)?'':'<p class="analysis-alert" data-analysis-unsaved>此报告尚未确认保存到本机。当前会话可查看，请及时下载完整JSON备份或保存单份报告JSON。</p>')+'</section>';
  const compare=comparable.length?'<label class="analysis-compare" for="analysis-compareId">比较历史报告<select id="analysis-compareId" data-analysis-field="compareId">'+
    analysisOption('','请选择可比报告',s.compareId)+comparable.map(r=>analysisOption(r.id,
      '修订 '+r.data.revision+' · '+r.createdAt+' · '+r.id.slice(0,12),s.compareId)).join('')+'</select></label>':'';
  if (report.status!=='成功') return toolbar+overview;
  const section=(title,lines)=>'<section class="card analysis-section"><h3>'+title+'</h3>'+
    (lines.length?'<ul class="analysis-notes">'+lines.map(line=>'<li>'+esc(line)+'</li>').join('')+'</ul>':'<p class="muted">暂无明确缺项。</p>')+'</section>';
  return toolbar+overview+compare+analysisComparison(report,comparable.find(r=>r.id===s.compareId))+
    '<div class="analysis-findings-grid">'+analysisFindings(report,'findings','主要发现')+analysisFindings(report,'risks','风险与待复核')+'</div>'+
    analysisFindings(report,'recommendations','后续建议')+
    '<section class="card analysis-section"><h3>确定性指标与登记值</h3>'+analysisMetricRows(report.metrics)+'</section>'+
    '<details class="card analysis-section analysis-all-evidence"><summary>原记录证据（'+report.evidence.length+'）</summary>'+
    '<p class="muted">打开当前台账中的原记录。版本或范围已变化时须重新核对。</p>'+
    '<div class="analysis-evidence-links">'+report.evidence.map(r=>analysisEvidenceButton(report,r.id)).join('')+'</div></details>'+
    '<div class="analysis-findings-grid">'+section('缺失数据',report.missing)+section('使用限制',report.limitations)+'</div>';
}
function analysisHistory(reports) {
  return '<section class="card analysis-section"><div class="analysis-section-head"><div><h3>分析历史</h3>'+
    '<p>仅此数据集和数据性质。跨浏览器请在“设置与恢复”下载完整JSON备份，报告也可单独下载。</p></div></div>'+
    (reports.length?'<div class="analysis-history-list">'+reports.map(r=>'<div><div><strong>'+
      esc(analysisTemplate(r.template.id).name+' · '+r.scope.label)+'</strong><small>'+
      esc(r.createdAt+' · 修订 '+r.data.revision+' · '+r.status+(r.provider.type==='mock'?' · 模拟':''))+
      (analysisPersisted(meta,'report',r.id)?'':' · 仅当前会话')+'</small></div>'+
      analysisButton('查看报告','report',r.id,'sm')+'</div>').join('')+'</div>':'<div class="empty">暂无分析历史</div>')+'</section>';
}
function analysisPage() {
  const s=analysisUI(), reports=analysisReports(meta);
  const tabs=[['new','新建分析'],['history','分析历史'],['drafts','业务草稿']];
  const report=reports.find(r=>r.id===s.reportId);
  return '<div class="analysis-page">'+head('AI 分析中心','按范围整理项目、业务证据和可复核指标。')+
    '<section class="analysis-provider" aria-label="分析服务状态"><div><strong>'+esc(analysisConfig.enabled?'本地模拟已启用':'Provider 未配置')+
    '</strong><p>'+esc(analysisConfig.enabled?'模拟结果仅供流程演练。外部模型未接入。':'外部模型未接入。项目台账、日历和报表可照常使用。')+'</p></div>'+
    analysisButton(analysisConfig.enabled?'关闭本地模拟':'启用本地模拟','provider')+'</section>'+
    '<div role="group" class="analysis-tabs" aria-label="分析中心视图">'+tabs.map(([key,label])=>'<button type="button" class="btn" data-act="analysis-tab" data-id="'+key+
    '" aria-pressed="'+(s.tab===key||key==='history'&&s.tab==='report')+'">'+label+'</button>').join('')+'</div>'+
    analysisJobStatus(s)+(s.tab==='report'&&report?analysisReportView(report,reports,s):s.tab==='history'?analysisHistory(reports):s.tab==='drafts'?analysisDraftList(reports):analysisSetup(s))+'</div>';
}
function analysisRender(focus) {
  if (cur!=='analysis') return;
  render();
  if (focus) (pageEl.querySelector(focus)||pageEl).focus({preventScroll:true});
}
async function startAnalysis() {
  const s=analysisUI();
  if (analysisActive?.session===session) return;
  if (!analysisConfig.enabled) {
    s.status='未配置';s.error='请启用本地模拟后执行';analysisRender();return;
  }
  const config=analysisConfig;
  const request={type:s.type,scope:{kind:s.scopeKind,id:s.scopeId},history:s.history,horizon:s.horizon,question:s.question};
  const running={session,controller:new AbortController()};
  const current=()=>running.session===session&&s===ui.analysis;
  analysisActive=running;
  s.status='待执行';s.error='';analysisRender('[data-act="analysis-cancel"]');
  try {
    const snapshot=await createAnalysisSnapshot(DB,meta,request);
    const job=await new AnalysisService(new MockProvider()).run(snapshot,{config,signal:running.controller.signal,
      onState:status=>{if(current()){s.status=status;analysisRender();}}});
    storeAnalysis(job.data,'report',job);
    if (current()) {
      s.status=job.status;s.error=job.error||'';
      if (job.status==='成功'&&s.tab==='new'&&cur==='analysis') {
        s.reportId=job.id;s.compareId='';s.tab='report';window.scrollTo(0,0);
      }
    }
  } catch (error) {
    if (current()) {s.status=running.controller.signal.aborted?'已取消':'失败';s.error=running.controller.signal.aborted?'':error.message;}
  } finally {
    if (analysisActive===running) analysisActive=null;
    if (current()) analysisRender(s.tab==='report'?'[data-act="analysis-download"]':null);
  }
}
function analysisRecordFields(table,row) {
  return '<dl class="record-detail">'+SCHEMA[table].cols.filter(c=>!blank(row[c.k])).map(c=>'<div><dt>'+esc(c.l)+
    '</dt><dd>'+cellText(c,row[c.k])+'</dd></div>').join('')+'</dl>';
}
function openAnalysisEvidence(report,id) {
  const found=analysisCurrentEvidence(report,id);
  if (!found) {toast('原记录已失效、移动或超出本次分析范围，请重新核对');return;}
  const {table,row}=found;
  showModal('<h3 id="modal-title">'+esc(SCHEMA[table].title)+' · '+esc(row.id)+'</h3><p>当前台账修订 '+esc(meta.revision)+
    ' · 报告输入修订 '+esc(report.data.revision)+'</p>'+analysisRecordFields(table,row)+
    '<div class="mact">'+actionButton('关闭','close')+'</div>');
}
root.addEventListener('input',event=>{
  if (event.target.id==='analysis-question') analysisUI().question=event.target.value;
});
root.addEventListener('change',event=>{
  const field=event.target.dataset.analysisField;
  if (!field) return;
  const s=analysisUI();
  s[field]=event.target.value;
  if (field==='scopeKind') s.scopeId='';
  analysisRender('#analysis-'+field);
});
function currentAnalysisReport(id) {
  return analysisReports(meta).find(r=>r.id===id);
}
// 分析操作只在当前分析页响应，包括草稿的生成与审核。
for (const [act,handle] of Object.entries({
  'analysis-start':startAnalysis,
  'analysis-cancel':()=>{
    if (analysisActive?.session===session) analysisActive.controller.abort();
  },
  'analysis-provider':(_,s)=>{
    analysisConfig=analysisConfig.enabled?ANALYSIS_DEFAULT_CONFIG:ANALYSIS_MOCK_CONFIG;
    if (!analysisConfig.enabled) analysisActive?.controller.abort();
    s.status='';s.error='';analysisRender();
  },
  'analysis-type':(id,s)=>{
    const t=analysisTemplate(id);
    s.type=t.id;s.question='';s.status='';s.error='';
    if (!t.scopes.includes(s.scopeKind)) {s.scopeKind='';s.scopeId='';}
    analysisRender();
  },
  'analysis-question':(id,s)=>{
    s.question=analysisTemplate(s.type).questions[Number(id)]||'';
    analysisRender('#analysis-question');
  },
  'analysis-tab':(id,s)=>{
    s.tab=id;s.status='';s.error='';analysisRender();window.scrollTo(0,0);
  },
  'analysis-evidence':(id,s)=>{
    const report=currentAnalysisReport(s.reportId);
    if (report?.status==='成功') openAnalysisEvidence(report,id);
  },
  'analysis-report':(id,s)=>{
    if (!currentAnalysisReport(id)) return;
    s.reportId=id;s.compareId='';s.tab='report';analysisRender();window.scrollTo(0,0);
  },
  'analysis-download':id=>{
    const report=currentAnalysisReport(id);
    if (report) openAnalysisExport(report);
  },
  'analysis-rerun':(id,s)=>{
    const report=currentAnalysisReport(id);
    if (!report) return;
    s.type=report.template.id;s.scopeKind=report.scope.kind;s.scopeId=report.scope.id;s.history=report.dates.history;
    s.horizon=report.dates.horizon||7;s.question=report.question;s.tab='new';s.status='';s.error='';
    analysisRender();
    if (analysisConfig.enabled) startAnalysis();else analysisRender('[data-act="analysis-provider"]');
  },
  'analysis-make-draft':createRecommendationDraft,
  'analysis-review-draft':reviewAnalysisDraft,
  'analysis-registered':openRegisteredAnalysisDraft
})) {
  UI_ACTIONS[act]=button=>{
    if (cur==='analysis') handle(button.dataset.id,analysisUI());
  };
}
