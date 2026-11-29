function analysisDrafts(data) {
  return localAnalyses(data,'draft').filter(r=>r.format==='AIWB-analysis-draft'&&r.formatVersion===1&&
    Object.hasOwn(ANALYSIS_DRAFT_TYPES,r.type)&&Array.isArray(r.evidenceIds));
}
function draftRecommendation(report,index) {
  if (report?.status!=='成功'||!Number.isSafeInteger(index)||index<0) throw new Error('请选择一条有效的分析建议');
  const item=validateAnalysisResult(report.result,report).recommendations[index];
  if (!item) throw new Error('分析建议已失效');
  return item;
}
function draftEvidence(report,item,db,metadata) {
  const records=item.evidenceIds.map(id=>analysisResolveEvidence(report,id,db,metadata));
  if (!records.length||records.some(r=>!r)) throw new Error('原证据已失效或移动，请重新分析后登记');
  return [...new Set(records.map(({table,row})=>analysisProjectOf(db,table,row)).filter(Boolean))];
}
function makeAnalysisDraft(report,index,db,metadata) {
  const item=draftRecommendation(report,index);
  draftEvidence(report,item,db,metadata);
  return freezeAnalysis({format:'AIWB-analysis-draft',formatVersion:1,id:'AD-'+uid(),createdAt:new Date().toISOString(),
    data:report.data,analysisId:report.id,snapshotDigest:report.snapshotDigest,index,type:item.draftType,
    title:item.title,text:item.text,evidenceIds:item.evidenceIds});
}
function analysisRegisteredRow(db,id) { return db.pending.find(r=>r['_x:分析草稿编号']===id); }
function validateAnalysisDraft(draft,report,db,metadata) {
  if (!draft||!report||draft.data.datasetId!==metadata.datasetId||draft.data.kind!==metadata.kind||
      draft.analysisId!==report.id||draft.snapshotDigest!==report.snapshotDigest) throw new Error('草稿与当前数据集或报告不匹配');
  const item=draftRecommendation(report,draft.index);
  if (item.draftType!==draft.type||JSON.stringify(item.evidenceIds)!==JSON.stringify(draft.evidenceIds))
    throw new Error('草稿与来源建议不一致');
  return draftEvidence(report,item,db,metadata);
}
function prepareAnalysisRegistration(draft,report,values,db,metadata) {
  if (values.confirmed!==true) throw new Error('请先人工核对证据并明确确认登记');
  const projects=validateAnalysisDraft(draft,report,db,metadata);
  if (analysisRegisteredRow(db,draft.id)) throw new Error('当前台账已有此草稿的登记');
  const item=String(values.item||'').trim(), owner=String(values.owner||'').trim(), due=normDate(values.due||'');
  const projectId=values.projectId||'';
  if (!item||item.length>1000) throw new Error('请填写事项，最多 1000 字');
  if (projectId&&!projects.includes(projectId)) throw new Error('关联项目不在该建议的证据范围内');
  if (due&&!validDate(due)) throw new Error('请填写有效的截止日期');
  const staged=clone(db);
  const row={id:nextId('pending'),projectId,category:ANALYSIS_DRAFT_TYPES[draft.type],item,owner,due,status:'未确认',
    '_x:分析草稿编号':draft.id,'_x:来源分析编号':report.id,'_x:来源证据编号':JSON.stringify(draft.evidenceIds),
    '_x:来源分析性质':report.provider.type==='mock'?'本地模拟':'待核验'};
  staged.pending.push(row);
  return {staged,row};
}
function analysisDraftList(reports) {
  const drafts=analysisDrafts(meta);
  return '<section class="card analysis-section"><div class="analysis-section-head"><div><h3>业务草稿</h3>'+
    '<p>草稿随完整JSON备份迁移。恢复后仍需人工复核并确认，才登记为待确认事项。</p></div></div>'+
    (drafts.length?'<div class="analysis-history-list">'+drafts.map(draft=>{
      const row=analysisRegisteredRow(DB,draft.id),origin=reports.find(r=>r.id===draft.analysisId);
      const note=row?'已登记 · '+row.id:!origin?'来源报告不可用':analysisPersisted(meta,'draft',draft.id)?'待人工复核':'待人工复核 · 仅当前会话';
      return '<div><div><strong>'+esc(ANALYSIS_DRAFT_TYPES[draft.type]+' · '+draft.title)+'</strong><small>'+
        esc(note+' · '+draft.analysisId)+'</small></div>'+
        (row?analysisButton('查看登记','registered',row.id,'sm'):origin?analysisButton('审核并登记','review-draft',draft.id,'sm'):'')+'</div>';
    }).join('')+'</div>':'<div class="empty">暂无业务草稿。可从分析报告的后续建议生成。</div>')+'</section>';
}
function openAnalysisDraft(draft,report) {
  let projects;
  try {projects=validateAnalysisDraft(draft,report,DB,meta);}
  catch(error) {toast(error.message);return;}
  const context=BusinessCommands.context();
  const item=draft.title+'\n'+draft.text;
  showModal('<form id="analysis-registration"><h3 id="modal-title">人工登记 · '+esc(ANALYSIS_DRAFT_TYPES[draft.type])+'</h3>'+
    '<p>来源 '+esc(report.id)+' · 报告输入修订 '+esc(report.data.revision)+' · 当前修订 '+esc(meta.revision)+'</p>'+
    (report.provider.type==='mock'?'<p class="analysis-alert">来源为本地模拟，请核对原记录并人工修订内容。</p>':'')+
    '<details><summary>核对原记录（'+draft.evidenceIds.length+'）</summary>'+
    draft.evidenceIds.map(id=>{
      const {table,row}=analysisResolveEvidence(report,id,DB,meta);
      return '<details class="analysis-draft-source"><summary>'+esc(SCHEMA[table].title+' · '+analysisTitle(table,row)+' · '+row.id)+
        '</summary>'+analysisRecordFields(table,row)+'</details>';
    }).join('')+'</details>'+
    '<div class="fg"><div class="full"><label for="analysis-draft-item">待确认事项</label><textarea id="analysis-draft-item" name="item" required maxlength="1000" rows="4">'+esc(item)+'</textarea></div>'+
    '<div><label for="analysis-draft-project">关联项目</label><select id="analysis-draft-project" name="projectId">'+
    analysisOption('','暂不关联',projects.length===1?projects[0]:'')+
    projects.map(id=>analysisOption(id,projName(id)+' · '+id,projects.length===1?projects[0]:'')).join('')+'</select></div>'+
    '<div><label for="analysis-draft-owner">主责任人</label><input id="analysis-draft-owner" name="owner" maxlength="100"></div>'+
    '<div><label for="analysis-draft-due">截止日</label><input id="analysis-draft-due" name="due" type="date"></div></div>'+
    '<p><label><input type="checkbox" name="confirmed" required> 已核对证据，确认将此事项人工登记到当前台账</label></p>'+
    '<p class="muted">登记状态为未确认。人工登记身份由使用人线下管理。</p>'+
    '<p id="analysis-draft-error" class="err" role="alert"></p><div class="mact">'+actionButton('取消','close')+
    '<button type="submit" class="btn pri">确认登记待确认事项</button></div></form>');
  document.getElementById('analysis-registration').addEventListener('submit',event=>{
    event.preventDefault();
    const f=new FormData(event.currentTarget);
    try {
      const {staged}=prepareAnalysisRegistration(draft,report,
        {item:f.get('item'),owner:f.get('owner'),due:f.get('due'),projectId:f.get('projectId'),confirmed:f.has('confirmed')},DB,meta);
      BusinessCommands.execute(staged,context);
    } catch(error) {document.getElementById('analysis-draft-error').textContent=error.message;return;}
    closeModal(true);
    analysisRender('[data-act="analysis-registered"]');
    toast('已人工登记待确认事项。请按文件状态写回或下载 Excel 备份。');
  });
}
function handleAnalysisDraftAction(act,id) {
  if (!['analysis-make-draft','analysis-review-draft','analysis-registered'].includes(act)) return false;
  const state=analysisUI(),reports=analysisReports(meta);
  if (act==='analysis-make-draft') {
    const report=reports.find(r=>r.id===state.reportId);
    try {
      const index=Number(id);
      const previous=analysisDrafts(meta).find(d=>d.analysisId===report?.id&&d.index===index);
      const draft=previous||makeAnalysisDraft(report,index,DB,meta);
      const saved=previous?analysisPersisted(meta,'draft',draft.id):storeAnalysis(meta,'draft',draft);
      state.tab='drafts';state.status='';state.error='';analysisRender('[data-act="analysis-review-draft"]');
      window.scrollTo(0,0);
      toast(previous?'已打开已有草稿':saved?'草稿已保存，等待人工复核':'本机存储写入失败，草稿保留在当前会话');
    } catch(error) {toast(error.message);}
  } else if (act==='analysis-review-draft') {
    const draft=analysisDrafts(meta).find(r=>r.id===id);
    if (draft) openAnalysisDraft(draft,reports.find(r=>r.id===draft.analysisId));
  } else if (act==='analysis-registered') {
    const row=DB.pending.find(r=>r.id===id&&r['_x:分析草稿编号']);
    if (row) openForm('pending',row,row.projectId||'');
  } else return false;
  return true;
}
