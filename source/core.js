const TABLES=Object.keys(SCHEMA);
const PROGRAM_VERSION='1.3.1';
const DATA_VERSION='1.2.0',DATE_SETTINGS=['基准日期','数据冻结日','报告截至日','内部单价确认日期'];
const clone=x=>JSON.parse(JSON.stringify(x));
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const blank=v=>v==null||String(v).trim()==='';
const num=v=>{if(blank(v))return null;const raw=String(v).trim();if(raw.includes(',')&&!/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(raw))return null;const s=raw.replace(/,/g,'');if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s))return null;const n=Number(s);return Number.isFinite(n)?n:null};
const f1=v=>v==null||!Number.isFinite(v)?'未知':Number(v.toFixed(2)).toLocaleString('zh-CN',{maximumFractionDigits:2});
const pct=v=>v==null||!Number.isFinite(v)?'未评价':(v*100).toFixed(1)+'%';
const dateNow=()=>DateService.businessDay();
function validDate(s){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s||''));if(!m)return false;const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));return d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[3]}
function normDate(v){
 if(blank(v))return '';
 if(typeof v==='number'){if(!Number.isInteger(v)||v<1||v===60||v>2958465)return String(v);const days=v<60?v-1:v-2;return new Date(Date.UTC(1900,0,1)+days*86400000).toISOString().slice(0,10)}
 const s=String(v).trim(),m=/^(\d{4})[-\/.年](\d{1,2})[-\/.月](\d{1,2})日?$/.exec(s);
 if(!m)return s;return m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
}
function normalizeData(db,changes=[]){
 for(const t of TABLES){if(!Array.isArray(db[t]))continue;for(const r of db[t]){
  if(!r||typeof r!=='object'||Array.isArray(r))continue;
  for(const c of SCHEMA[t].cols){const v=r[c.k];if(blank(v))continue;let n=v;
   if(c.k==='id'||c.k==='snapshotId'||['proj','batch','ref','key'].includes(c.t)||['caseNo','round','version','projectVersion','flowVersion','baseVersion','trialVersion','ruleVersion'].includes(c.k)){
    if(typeof v==='string')n=v.trim();else if(typeof v==='number'&&Number.isSafeInteger(v))n=String(v);
   }else if(c.t==='date')n=normDate(v);
   if(n!==v){changes.push({...issue(t,r,c.l,v,'等价规范化'),normalized:n});r[c.k]=n}
  }
  if(t==='settings'&&DATE_SETTINGS.includes(r.id)&&!blank(r.val)){const n=normDate(r.val);if(n!==r.val){changes.push({...issue(t,r,'值',r.val,'等价日期规范化'),normalized:n});r.val=n}}
 }}return db;
}
function normalizeMeta(m){const out={...m};if(!blank(out.revision)&&Number.isSafeInteger(Number(out.revision)))out.revision=Number(out.revision);if(!blank(out.created))out.created=normDate(out.created);return out}
function validateMeta(m,db){
 const errors=[],add=(field,value,reason)=>errors.push({sheet:'元数据',row:'',id:'',field,value:String(value??''),reason});
 if(!m||typeof m!=='object'||Array.isArray(m)){add('数据集信息','','元数据结构无效');return errors}
 if(typeof m.datasetId!=='string'||blank(m.datasetId)||m.datasetId!==m.datasetId.trim()||m.datasetId.length>200||/[\x00-\x1f]/.test(m.datasetId))add('datasetId',m.datasetId,'数据集ID必须是非空文本，不能用数字替代');
 if(!['1.1','1.1.1',DATA_VERSION].includes(m.schema))add('schema',m.schema,'不支持此数据结构版本');
 if(!Number.isSafeInteger(m.revision)||m.revision<0)add('revision',m.revision,'修订必须是非负安全整数');
 if(!['示例数据','正式数据','来源待确认'].includes(m.kind))add('kind',m.kind,'数据性质无效');
 if(!validDate(m.created))add('created',m.created,'创建日期无效');
 if(m.historyReview!=null&&m.historyReview!=='')try{
  const h=JSON.parse(m.historyReview);
  if(typeof m.historyReview!=='string'||m.historyReview.length>32767||!Number.isFinite(Date.parse(h.at))||h.scope!=='全库'||!Number.isSafeInteger(h.revision)||!Array.isArray(h.changed))throw new Error();
 }catch(_){add('historyReview','','历史恢复范围或时间无效')}
 if(m.template!=null&&m.template!==''&&m.template!=='yes')add('template',m.template,'模板标记无效');
 if(db&&Array.isArray(db.settings)&&m.kind!=='示例数据'&&String(settingOf(db,'数据类型')).includes('示例'))add('数据性质',m.kind,'元数据与示例标记冲突；不能通过改标签把示例记录变为正式数据');
 for(const k of Object.keys(m))if(!['schema','datasetId','revision','kind','created','template','historyReview'].includes(k))add(k,m[k],'存在不能保留的未知元数据字段');
 return errors;
}
function uid(){return globalThis.crypto&&crypto.randomUUID?crypto.randomUUID():'dataset-'+Date.now()+'-'+Math.random().toString(36).slice(2)}
function emptyDB(){const d={_extraHeaders:{}};TABLES.forEach(t=>d[t]=[]);d.settings=[
 {id:'数据类型',val:'正式数据',note:'数据性质由创建或导入流程确定'},
 {id:'基准日期',val:'',note:'管理提醒留空使用今天'},
 {id:'内部单价',val:'',note:'需同时登记确认人、日期和依据'},
 {id:'数据冻结日',val:'',note:'旧字段，不等同于版本快照'},
 {id:'报告截至日',val:'',note:'留空时报告为窗口内全部记录'},
 {id:'内部单价确认人',val:'',note:''},{id:'内部单价确认日期',val:'',note:'YYYY-MM-DD'},
 {id:'内部单价依据',val:'',note:''}];return d}
function settingOf(db,k){const s=db.settings.find(x=>x.id===k);return s?s.val:''}
function setting(k){return settingOf(DB,k)}
function today(){const v=normDate(setting('基准日期'));return validDate(v)?v:dateNow()}
function nextId(t){return (SCHEMA[t].pre||'X')+'-'+uid()}
const hasAnalysisOrigin=row=>/^AD-/.test(row['_x:分析草稿编号']||'')&&/^AN-/.test(row['_x:来源分析编号']||'');
function dataNature(db){const v=String(settingOf(db,'数据类型')||'');return v.includes('示例')?'示例数据':'来源待确认'}
function newMeta(kind){return {schema:DATA_VERSION,datasetId:uid(),revision:0,kind,created:dateNow()}}
function migrate(db,oldMeta){
 const meta=oldMeta?normalizeMeta(oldMeta):newMeta(dataNature(db)),upgraded=!!oldMeta&&oldMeta.schema!==DATA_VERSION;
 normalizeData(db);meta.schema=DATA_VERSION;
 const legacy=!oldMeta||!oldMeta.datasetId;
 if(legacy){
  for(const p of db.projects){const rows=db.timings.filter(r=>r.projectId===p.id&&!r.batchId);if(!rows.length)continue;
   let id='历史-'+p.id;while(db.batches.some(b=>b.id===id))id+='-1';
   db.batches.push({id,projectId:p.id,name:'历史导入',verified:'待确认',note:'由v1.0关联计时记录，窗口、流程版本及边界待业务核验'});
   rows.forEach(r=>{r.batchId=id});
  }
 }
 const migrationNotes=migrateV12(db,oldMeta?.schema);
 return {db,meta,legacy,upgraded,migrationNotes};
}
function issue(t,row,c,value,why){return {sheet:SCHEMA[t].sheet,row:row.__row||'',id:row.id||'',field:c,value:value==null?'':String(value),reason:why}}
function validateData(db,{checkSize=true}={}){
 if(!db||typeof db!=='object'||TABLES.some(t=>!Array.isArray(db[t])||db[t].some(r=>!r||typeof r!=='object'||Array.isArray(r))))return [{sheet:'数据集',row:'',id:'',field:'结构',value:'',reason:'业务表必须是记录数组'}];
 const issues=[],projects=new Set(db.projects.map(r=>String(r.id))),batches=new Map(db.batches.map(r=>[String(r.id),r]));
 for(const t of TABLES){const ids=new Set();
  const headers=db._extraHeaders&&db._extraHeaders[t]||[],seenHeaders=new Set();
  for(const h of headers){if(typeof h!=='string'||blank(h)||seenHeaders.has(h)||h.length>32767||/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(h))issues.push(issue(t,{},'自定义列',h,'自定义列名无效或重复'));seenHeaders.add(h)}
  const extra=new Set(headers.map(h=>'_x:'+h));db[t].forEach(r=>Object.keys(r).filter(k=>k.startsWith('_x:')).forEach(k=>extra.add(k)));
  if(db[t].length>49999||SCHEMA[t].cols.length+extra.size>200)issues.push(issue(t,{},'工作表规模','','超过49999条记录或200列的支持上限'));
  for(const r of db[t]){
   for(const [key,value] of Object.entries(r))if(typeof value==='string'&&value.length>32767)issues.push(issue(t,r,(SCHEMA[t].cols.find(c=>c.k===key)||{}).l||key,'长度 '+value.length,'超过Excel单元格32767字符上限'));
   for(const [key,value] of Object.entries(r))if(typeof value==='string'&&(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/.test(value)||/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value)))issues.push(issue(t,r,(SCHEMA[t].cols.find(c=>c.k===key)||{}).l||key,value,'包含无法保存到Excel的字符'));
   if(blank(r.id))issues.push(issue(t,r,SCHEMA[t].cols[0].l,r.id,'编号不能为空'));
   else if(ids.has(String(r.id)))issues.push(issue(t,r,SCHEMA[t].cols[0].l,r.id,'编号重复'));
   else ids.add(String(r.id));
   for(const c of SCHEMA[t].cols){const v=r[c.k];if(blank(v)){if(c.req&&!(t==='reviews'&&c.k==='date'&&!registered(r)))issues.push(issue(t,r,c.l,v,'必填字段不能为空'));continue}
    if(typeof v==='object'||typeof v==='function'||typeof v==='symbol')issues.push(issue(t,r,c.l,v,'字段必须是单个文本、数字或布尔值'));
    if((c.k==='id'||['proj','batch','ref','key'].includes(c.t))&&typeof v!=='string'&&!(typeof v==='number'&&Number.isSafeInteger(v)))issues.push(issue(t,r,c.l,v,'编号必须是文本或可安全转换的整数'));
    if(c.t==='num'){const n=num(v);if(n===null)issues.push(issue(t,r,c.l,v,'必须是有限数字'));else if(c.min!=null&&n<c.min||c.max!=null&&n>c.max)issues.push(issue(t,r,c.l,v,'超出允许范围 '+(c.min==null?'':c.min)+'–'+(c.max==null?'':c.max)));else if(c.integer&&!Number.isInteger(n))issues.push(issue(t,r,c.l,v,'必须是整数'))}
    if(c.t==='date'&&!validDate(normDate(v)))issues.push(issue(t,r,c.l,v,'不是真实日历日期'));
    if(c.t==='sel'&&!c.o.includes(String(v)))issues.push(issue(t,r,c.l,v,'不在允许选项中'));
    if(c.pat&&!c.pat.test(String(v)))issues.push(issue(t,r,c.l,v,'格式不正确'));
    if(c.t==='proj'&&!projects.has(String(v)))issues.push(issue(t,r,c.l,v,'关联项目不存在'));
    if(c.t==='ref'){
     const old=db[c.table].find(x=>String(x.id)===String(v));
     if(!old||old.id===r.id||old.projectId!==r.projectId||old.version!==r.version||(t==='reviews'?old.scope!==r.scope:old.item!==r.item||(r.checkpointId&&old.checkpointId?old.checkpointId!==r.checkpointId:old.check!==r.check)))issues.push(issue(t,r,c.l,v,'替代记录必须存在且属于同一项目、版本及范围/检查点，不能引用自身'));
     else if(DateService.fact(r.date)&&validDate(normDate(old.date))&&normDate(r.date)<normDate(old.date))issues.push(issue(t,r,c.l,v,'替代记录的日期不能早于被替代记录'));
    }
   }
   for(const key of Object.keys(r).filter(k=>k.startsWith('_x:')))if(r[key]!=null&&!['string','number','boolean'].includes(typeof r[key]))issues.push(issue(t,r,key.slice(3),r[key],'自定义列必须是单个文本、数字或布尔值'));
   if(t==='batches')for(const k of ['baseSteps','trialSteps'])if(!blank(r[k])&&!steps(r[k]).length)issues.push(issue(t,r,SCHEMA[t].cols.find(c=>c.k===k).l,r[k],'步骤清单必须包含有效步骤，不能只有分隔符'));
   if(['params','evaluations'].includes(t)&&!blank(r.requiredChecks)&&(!steps(r.requiredChecks).length||steps(r.requiredChecks).some(x=>!SCHEMA.acceptance.cols.find(c=>c.k==='item').o.includes(x))))issues.push(issue(t,r,'必过验收项（逗号分隔）',r.requiredChecks,'验收清单必须包含有效验收项：连接、管控、测试证据'));
   if(t==='params'&&!blank(r.id)&&!projects.has(String(r.id)))issues.push(issue(t,r,'项目编号',r.id,'关联项目不存在'));
   if(t==='pending'&&multipleOwners(r.owner))issues.push(issue(t,r,'确认人',r.owner,'必须填写唯一主责任人'));
   if(t==='projects'&&!blank(r.activeBatch)&&(!batches.has(String(r.activeBatch))||batches.get(String(r.activeBatch)).projectId!==r.id))issues.push(issue(t,r,'当前测量批次',r.activeBatch,'批次不存在或不属于该项目'));
   if(t==='timings'){
    for(const key of ['projectId','kind','caseNo','sub'])if(blank(r[key]))issues.push(issue(t,r,SCHEMA[t].cols.find(c=>c.k===key).l,r[key],'观测识别字段不能为空'));
    if(!blank(r.batchId)&&(!batches.has(String(r.batchId))||batches.get(String(r.batchId)).projectId!==r.projectId))issues.push(issue(t,r,'测量批次',r.batchId,'批次不存在或不属于该项目'));
   }
   if(t==='milestones'&&validDate(normDate(r.planStart))&&validDate(normDate(r.planEnd))&&normDate(r.planEnd)<normDate(r.planStart))issues.push(issue(t,r,'计划完成',r.planEnd,'早于计划开始'));
   if(t==='batches')for(const pair of [['baseStart','baseEnd'],['trialStart','trialEnd'],['volumeStart','volumeEnd']])if(validDate(normDate(r[pair[0]]))&&validDate(normDate(r[pair[1]]))&&normDate(r[pair[1]])<normDate(r[pair[0]]))issues.push(issue(t,r,SCHEMA[t].cols.find(c=>c.k===pair[1]).l,r[pair[1]],'结束日期早于开始日期'));
  }
 }
 for(const t of ['reviews','acceptance'])for(const r of db[t]){const seen=new Set([r.id]);let current=r;while(current&&!blank(current.supersedesId)){if(seen.has(current.supersedesId)){issues.push(issue(t,r,'替代编号',r.supersedesId,'替代关系存在循环引用'));break}seen.add(current.supersedesId);current=db[t].find(x=>x.id===current.supersedesId)}}
 const obs=new Map();
 for(const r of db.timings){if(['projectId','kind','caseNo','sub'].some(k=>blank(r[k])))continue;
  const b=batches.get(String(r.batchId))||{},v=r.flowVersion||(r.kind==='基线'?b.baseVersion:b.trialVersion)||'';
  const key=JSON.stringify([r.projectId,r.batchId||'',v,r.kind,r.caseNo,r.sub,r.round||'']);
  if(obs.has(key))issues.push(issue('timings',r,'样本编号 / 分项',r.caseNo+' / '+r.sub,'重复观测，与记录 '+obs.get(key)+' 相同；重复测量须明确轮次'));
  else obs.set(key,r.id);
 }
 for(const s of db.settings){if(['基准日期','数据冻结日','报告截至日','内部单价确认日期'].includes(s.id)&&!blank(s.val)&&!validDate(normDate(s.val)))issues.push(issue('settings',s,'值',s.val,'不是真实日历日期'));
  if(s.id==='内部单价'&&!blank(s.val)&&(num(s.val)==null||num(s.val)<0))issues.push(issue('settings',s,'值',s.val,'必须是非负数字'));
 }
 const snapshotIds=[...new Set(db.snapshots.map(x=>x.snapshotId))];
 for(const sid of snapshotIds)try{snapshotRead(db,sid)}catch(e){issues.push(issue('snapshots',db.snapshots.find(x=>x.snapshotId===sid)||{},'快照编号',sid,e.message))}
 issues.push(...domainReferences(db));
 if(checkSize&&!issues.length){const size=buildXlsx(dataToSheets(db,{schema:DATA_VERSION,datasetId:'00000000-0000-4000-8000-000000000000',revision:999999999,kind:'来源待确认',created:'2000-01-01'})).size;
  if(size>19*1024*1024)issues.push({sheet:'全部工作表',row:'',id:'',field:'数据规模',value:String(size),reason:'标准化文件将超过19 MB数据上限，请先拆分数据集'});
 }
 return issues;
}
const steps=s=>[...new Set(String(s||'').split(/[,，、;；\n]/).map(x=>x.trim()).filter(Boolean))];
const goodEvidence=s=>!blank(s)&&!/待附|待补|未提供|暂无|占位|^无$|^[-—]+$/.test(String(s));
const multipleOwners=s=>/[,，、;；\/\n]/.test(String(s||''));
function batchConfirmed(b){
 return !!b&&b.verified==='已确认'&&['baseStart','baseEnd','trialStart','trialEnd','baseVersion','trialVersion','scope','sampleDef','boundary','volumePeriod','volumeStart','volumeEnd','metricVersion','rework','confirmer','confirmDate'].every(k=>!blank(b[k]))&&steps(b.baseSteps).length>0&&steps(b.trialSteps).length>0&&DateService.fact(b.confirmDate);
}
function pendingClosed(r){return r.status==='已确认'&&!blank(r.owner)&&!multipleOwners(r.owner)&&DateService.fact(r.closedDate)&&goodEvidence(r.result)}
function recordProblems(t,r){
 const errors=[];
 if(t==='acceptance'&&registered(r)&&r.status==='通过'&&(!r.confirmer||!DateService.fact(r.date)||!goodEvidence(r.evidence)||!r.version))errors.push('验收通过须填写确认人、日期、适用版本和有效证据引用；待附或占位不算证据');
 if(t==='acceptance'&&r.status==='不适用'&&blank(r.naReason))errors.push('不适用须填写理由；必过项不能用不适用代替通过');
 if(t==='pending'&&r.status==='已确认'&&!pendingClosed(r))errors.push('关闭事项须填写唯一主责任人、关闭日期和有效结论');
 if(t==='batches'&&r.verified==='已确认'&&!batchConfirmed(r))errors.push('确认批次前须完整填写窗口、版本、范围、样本定义、边界、有效步骤清单、返工口径和确认信息');
 if(t==='reviews'&&registered(r)&&['批准上线','不批准','暂缓','撤销批准'].includes(r.decision)&&(!r.projectId||!r.version||!r.scope||!r.decider||!DateService.fact(r.date)||!goodEvidence(r.evidence)||blank(r.conditions)))errors.push('正式决定须填写关联项目、适用流程版本、范围、决定人、日期、条件和有效依据');
 if(t==='finance'&&!blank(r.amount)&&!financeConfirmed(r))errors.push('财务确认节约须填写金额、期间、币种、确认人、日期、范围和确认依据');
 return errors;
}
function businessWarnings(db){return ['acceptance','pending','batches','finance','reviews'].flatMap(t=>db[t].flatMap(r=>recordProblems(t,r).map(s=>SCHEMA[t].sheet+' '+r.id+'：待核验；'+s)))}
function measures(db,pid,batch,kind,asOf){
 asOf=normDate(asOf);
 if(!batch)return {total:0,valid:0,qualityN:0,errors:0,mean:null,rework:null,details:[],expected:[]};
 const required=steps(kind==='基线'?batch.baseSteps:batch.trialSteps);
 const all=db.timings.filter(r=>r.projectId===pid&&r.batchId===batch.id&&r.kind===kind);
 const expected=required.length?required:[...new Set(all.map(r=>r.sub).filter(Boolean))];
 const groups=new Map(),excluded=[];
 for(const r of all){const date=normDate(r.date),start=normDate(kind==='基线'?batch.baseStart:batch.trialStart),end=normDate(kind==='基线'?batch.baseEnd:batch.trialEnd),ver=kind==='基线'?batch.baseVersion:batch.trialVersion;
  let why='';if(!DateService.fact(date))why='测量日期无效或尚未发生';else if(asOf&&(!validDate(date)||date>asOf))why='超出截至日或日期缺失';
  else if((start||end)&&(!validDate(date)||(start&&date<start)||(end&&date>end)))why='不在测量窗口或日期缺失';
  else if(ver&&r.flowVersion&&r.flowVersion!==ver)why='流程版本不同';
  if(why){excluded.push(r.id+'：'+why);continue}
  const key=String(r.caseNo)+' / 轮次 '+(r.round||'默认');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);
 }
 const details=[];let total=0,valid=0,sum=0,qualityN=0,errors=0,reworkSum=0,reworkKnown=true;
 for(const [key,rows] of groups){total++;const present=new Set(rows.map(r=>r.sub)),missing=expected.filter(s=>!present.has(s));
  const bad=rows.filter(r=>r.manual!=='无需人工'&&num(r.minutes)==null);
  if(missing.length||bad.length){details.push({key,included:false,reason:(missing.length?'缺步骤：'+missing.join('、'):'')+(bad.length?'；缺有效时间：'+bad.map(x=>x.sub).join('、'):'')});continue}
  const mins=rows.reduce((a,r)=>a+(r.manual==='无需人工'?0:num(r.minutes)),0);valid++;sum+=mins;
  const evaluated=rows.every(r=>r.error==='是'||r.error==='否'),hasError=rows.some(r=>r.error==='是');
  if(evaluated){qualityN++;if(hasError)errors++}
  for(const r of rows){if(num(r.reworkMin)==null)reworkKnown=false;else reworkSum+=num(r.reworkMin)}
  details.push({key,included:true,minutes:mins,quality:evaluated?(hasError?'有差错':'无差错'):'未评价'});
 }
 return {total,valid,qualityN,errors,mean:valid?sum/valid:null,rework:valid&&reworkKnown?reworkSum/valid:null,details,expected,assumed:!required.length,excluded};
}
function calculate(db,pid,batchId,asOf,evaluationId){
 asOf=normDate(asOf);
 const project=db.projects.find(x=>x.id===pid),evaluation=evaluationId?db.evaluations.find(e=>e.id===evaluationId&&e.projectId===pid):evaluationFor(db,project,batchId);
 const p=versionScope(db,project,evaluation),selected=batchId||evaluation?.batchId||(!evaluation&&p?.activeBatch)||'';
 const batch=db.batches.find(x=>x.projectId===pid&&x.id===selected)||(!evaluation&&!batchId?db.batches.find(x=>x.projectId===pid):null);
 const par=evaluation||db.params.find(x=>x.id===pid)||{};
 const B=measures(db,pid,batch,'基线',asOf),T=measures(db,pid,batch,'试用',asOf),flags=[];
 if(!batch)flags.push('未登记测量批次');else if(!batchConfirmed(batch))flags.push('测量窗口、版本、范围、步骤或计时边界待确认；均值为历史/暂估参考');
 if(!B.valid)flags.push('没有完整有效的基线业务件');if(!T.valid)flags.push('没有完整有效的试用业务件');
 if(B.mean===0)flags.push('基线为0，不能计算缩短率');
 if(B.assumed||T.assumed)flags.push('必需步骤清单未确认；暂按已登记步骤检查，不能据此确认收益');
 if(asOf&&!validDate(asOf))flags.push('报告截至日无效');
 const short=B.mean!=null&&B.mean>0&&T.mean!=null?(B.mean-T.mean)/B.mean:null;
 const vol=batch?num(batch.volume):null,mh=batch?num(batch.opsHours):null;let rw=batch&&batch.rework==='已计入单件时间'?0:null,net=null;
 if(!batch||!batch.rework)flags.push('返工是否计入单件时间尚未确认');
 const partial=!!(asOf&&batch&&((batch.baseEnd&&asOf<normDate(batch.baseEnd))||(batch.trialEnd&&asOf<normDate(batch.trialEnd))||(batch.volumeEnd&&asOf<normDate(batch.volumeEnd))));
 if(partial)flags.push('报告截至日早于测量窗口结束；未确认截至日业务量，不能计算净收益');
 if(batch&&batch.rework==='未计入单件时间'){rw=T.rework;if(rw==null)flags.push('未计入单件时间的返工缺少记录')}
 if(vol==null)flags.push('业务量未知');if(mh==null)flags.push('增量运营工时未知');
 if(batchConfirmed(batch)&&!partial&&short!=null&&vol!=null&&mh!=null&&rw!=null&&(!asOf||validDate(asOf)))net=(B.mean-T.mean-rw)*vol/60-mh;
 const price=num(settingOf(db,'内部单价'));
 const priceConfirmed=price!=null&&goodEvidence(settingOf(db,'内部单价依据'))&&!blank(settingOf(db,'内部单价确认人'))&&DateService.fact(settingOf(db,'内部单价确认日期'));
 const amt=net!=null&&priceConfirmed?net*price:null;
 const eB=B.qualityN?B.errors/B.qualityN:null,eR=T.qualityN?T.errors/T.qualityN:null;
 const provisional=!batchConfirmed(batch)||B.assumed||T.assumed;
 return {p,batch,par,evaluation,B,T,b:B.mean,t:T.mean,nB:B.valid,nR:T.valid,eB,eR,short,vol,mh,rw,net,price:priceConfirmed?price:null,amt,flags,partial,provisional,asOf:asOf||'',trace:[
  '批次：'+(batch?batch.name+' / '+batch.id:'未登记')+'；报告截至：'+(asOf||'未设置，包含窗口内全部日期'),
  '口径：'+(provisional?'待核验；完整性和均值为暂估参考':'已由业务登记确认'),
  '基线：'+B.valid+'/'+B.total+' 件'+(provisional?'暂估':'')+'完整；平均 '+f1(B.mean)+' 分钟；质量已评价 '+B.qualityN+'/'+B.total+'，差错 '+B.errors+' 件',
  '试用：'+T.valid+'/'+T.total+' 件'+(provisional?'暂估':'')+'完整；平均 '+f1(T.mean)+' 分钟；质量已评价 '+T.qualityN+'/'+T.total+'，差错 '+T.errors+' 件',
  '步骤：基线 '+(B.expected.join('、')||'未知')+'；试用 '+(T.expected.join('、')||'未知'),
  '净释放估算 = （基线全流程 − 试用全流程 − 未计入单件的返工）× 同期间业务量 ÷ 60 − 增量运营工时 = '+f1(net)+' 小时',
  '业务量 '+f1(vol)+'，期间 '+(batch&&batch.volumeStart||'待确认')+' 至 '+(batch&&batch.volumeEnd||'待确认')+'；运营小时 '+f1(mh)+'；返工口径 '+(batch&&batch.rework||'未确认')+'；返工 '+f1(rw)+' 分钟/件',
  '产能价值估算 '+f1(amt)+'；不等同于财务确认节约。',
  '测量诊断：'+(flags.join('；')||'未发现缺失项'),
  '截至日仅裁剪测量日期；规则、验收与决定按当前登记资料核验，不重建当时已知信息。历史结果请查看冻结版本及其生成时间。'
 ].join('\n')};
}
function latestRecord(rows){
 rows=rows.filter(registered);
 if(!rows.length)return {record:null,reason:'尚未登记'};
 const replaced=new Set(rows.map(r=>r.supersedesId).filter(Boolean)),heads=rows.filter(r=>!replaced.has(r.id));
 if(!heads.length)return {record:null,reason:'替代关系循环或无有效末项'};
 if(heads.some(r=>!DateService.fact(r.date)))return {record:null,reason:'日期缺失、无效或尚未发生，待核验'};
 const lastDate=heads.map(r=>normDate(r.date)).sort().at(-1),last=heads.filter(r=>normDate(r.date)===lastDate);
 return last.length===1?{record:last[0],reason:''}:{record:null,reason:'同日存在多条未明确替代的记录，待核验'};
}
function currentAcceptance(db,pid,version,evaluationId=''){
 const rows=db.acceptance.filter(x=>x.projectId===pid&&x.version===version&&!blank(version)&&registered(x)&&(!evaluationId||x.evaluationId===evaluationId)),groups=new Map(),issues=[],effective=[];
 for(const r of rows){const key=r.checkpointId||JSON.stringify([r.item,r.check]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)}
 for(const list of groups.values()){const v=latestRecord(list);if(v.record)effective.push(v.record);else issues.push(list[0].item+' / '+list[0].check+'：'+v.reason)}
 return {rows:effective,issues};
}
function decisionState(db,p,b,evaluation=evaluationFor(db,p,b?.id),release=null){
 if(!p||(!b&&!evaluation))return {record:null,label:'待补版本与范围',reason:'缺少版本依据',valid:false};
 const version=evaluation?.version||b?.trialVersion,scope=evaluation?.scope||p.scope;
 const decisions=db.reviews.filter(r=>registered(r)&&r.projectId===p.id&&['批准上线','不批准','暂缓','撤销批准'].includes(r.decision)&&
  (!evaluation||!r.evaluationId||r.evaluationId===evaluation.id));
 const current=latestRecord(decisions.filter(r=>r.version===version&&r.scope===scope&&(!release||r.releaseId===release.id))),r=current.record;
 let reason=current.reason;
 if(!reason&&(!r.decider||!goodEvidence(r.evidence)||blank(r.conditions)))reason='当前决定缺少决定人、依据或条件';
 if(!reason&&restoredDecisionIds(db).includes(r.id))reason='历史恢复的旧决定须新登记复核';
 if(!reason&&r.decision!=='批准上线')reason='当前人工决定为“'+r.decision+'”';
 if(!reason&&evaluation&&releaseConflict(db,db.releases.find(x=>x.id===r.releaseId)))reason='发布hash冲突，待核验';
 if(!reason&&evaluation&&(!r.releaseId||!db.releases.some(x=>x.id===r.releaseId&&x.evaluationId===evaluation.id)))reason='旧批准或发布关系待核验';
 if(!reason&&r.basisFingerprint!==projectFingerprint(db,p.id,b?.id,evaluation,r.releaseId))reason='批准时条件已变化或尚未核验，需复审';
 return {record:r,label:reason?(r?r.decision+'（'+reason+'）':reason):'批准上线（当前条件匹配，人工登记）',reason,valid:!reason};
}
function projectFingerprint(db,pid,batchId,evaluation=null,releaseId=''){
 const p=db.projects.find(x=>x.id===pid)||{},release=(db.releases||[]).find(r=>r.id===releaseId),b=db.batches.find(r=>r.id===batchId);
 const clean=(r,omit=[])=>Object.fromEntries(Object.keys(r||{}).filter(k=>!k.startsWith('__')&&!omit.includes(k)&&!blank(r[k])).sort().map(k=>[k,String(r[k])]));
 const rows=(rs,omit)=>rs.slice().sort((a,b)=>a.id.localeCompare(b.id)).map(r=>clean(r,omit));
 const version=evaluation?.version||b?.trialVersion;
 const relevantApps=db.apps.filter(a=>release?a.id===release.appId:a.projectId===pid&&a.version===version);
 const basis={project:{id:pid,scope:evaluation?.scope||p.scope,version:evaluation?.projectVersion||p.version},
  rules:clean(evaluation||db.params.find(x=>x.id===pid)), batch:clean(b),
  metrics:rows((db.evaluationMetrics||[]).filter(m=>evaluation&&m.evaluationId===evaluation.id)),
  timings:rows(db.timings.filter(x=>x.projectId===pid&&x.batchId===batchId)),
  acceptance:rows(currentAcceptance(db,pid,version,evaluation?.id).rows),
  release:clean(release,['decisionId','summary','artifact']), apps:rows(relevantApps,['currentReleaseId','reviewDate','log','status']),
  pending:db.pending.filter(x=>x.projectId===pid&&x.major==='是').sort((a,b)=>a.id.localeCompare(b.id))
    .map(r=>clean(r,hasAnalysisOrigin(r)?['_x:来源证据编号']:[]))};
 const s=JSON.stringify(basis);let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return '1.2-条件-'+(h>>>0).toString(16).padStart(8,'0');
}
function validDecision(db,p,b,evaluation,release){return decisionState(db,p,b,evaluation,release).valid;}
function validApp(db,p,b,evaluation=evaluationFor(db,p,b?.id),release=null){
 if(!p)return false;
 const version=evaluation?.version||b?.trialVersion, scope=evaluation?.scope||p.scope;
 return db.apps.some(a=>{
  const r=release&&release.appId===a.id?release:currentReleaseFor(db,a);
  const matched=evaluation?r?.evaluationId===evaluation.id&&r?.version===version&&!releaseConflict(db,r):a.version===version;
  return matched&&a.projectId===p.id&&a.owner&&a.scope===scope&&['试用','运行'].includes(a.status)&&validDate(normDate(a.reviewDate))&&a.rollback;
 });
}
function runningAssessments(db,p){
 return db.apps.filter(a=>a.projectId===p.id&&['试用','运行','暂停'].includes(a.status)).map(app=>{
  const release=currentReleaseFor(db,app),evaluation=db.evaluations.find(e=>e.id===release?.evaluationId),batch=db.batches.find(b=>b.id===evaluation?.batchId);
  const decision=release&&evaluation?decisionState(db,p,batch,evaluation,release):{valid:false,label:'运行发布待核验'};
  return {app,release,evaluation,decision};
 });
}
function gate(db,pid,batchId,asOf=settingOf(db,'报告截至日'),forReview=false,evaluationId){
 const c=calculate(db,pid,batchId,asOf,evaluationId),p=c.p||{},q=c.par,b=c.batch,e=c.evaluation,hard=[],missing=[],rule=[];
 const efficiency=!e||e.valueType==='效率',version=e?.version||b?.trialVersion;
 if(STAGES.indexOf(p.stage)>=0&&STAGES.indexOf(p.stage)<STAGES.indexOf('试用'))missing.push('项目当前处于“'+p.stage+'”阶段，须依次进入试用后才能提交评审');
 if(blank(q.majorIncident))missing.push('重大事件是否发生尚未确认');
 if(q.majorIncident==='是'&&!(q.majorStatus==='已关闭'&&q.majorClosureBy&&DateService.fact(q.majorClosureDate)&&goodEvidence(q.majorClosureEvidence)))hard.push('重大事件尚待关闭或复核');
 const decision=decisionState(db,p,b,e);
 if(!forReview&&STAGES.indexOf(p.stage)>=4&&!decision.valid)hard.push('所选版本上线决定待复核：'+decision.reason);
 if(!forReview&&STAGES.indexOf(p.stage)>=4&&!validApp(db,p,b,e))hard.push('运行应用的版本、负责人、范围、复审日或回退说明待补充');
 if(db.pending.some(x=>x.projectId===pid&&x.major==='是'&&!pendingClosed(x)))hard.push('重大问题尚未关闭，或主责任人、关闭日期、结论待核验');
 const acceptance=currentAcceptance(db,pid,version,e?.id),checks=acceptance.rows;
 if(checks.some(x=>x.status==='不通过'))hard.push('当前适用版本存在不通过的验收项');
 missing.push(...acceptance.issues);
 const required=steps(q.requiredChecks),allowed=SCHEMA.acceptance.cols.find(x=>x.k==='item').o;
 const common=['requiredChecks','ruleOwner','ruleDate','ruleVersion','ruleNote'];
 if(common.some(k=>blank(q[k]))||!required.length||required.some(x=>!allowed.includes(x))||q.fallback!=='是'||!DateService.fact(q.ruleDate)||q.ruleVersion!==version)rule.push('适用版本、必过验收清单或人工兜底规则待业务确认');
 if(e&&(!e.version||!e.scope||e.valueType==='待确认'))rule.push('价值类型、版本或范围待确认');
 if(efficiency){
  if(!b||!batchConfirmed(b))missing.push('测量批次口径尚未完整确认');
  if(!c.B.valid||!c.T.valid)missing.push('缺少完整有效的基线或试用样本');
  if(c.vol==null||c.mh==null)missing.push('业务量或增量运营工时待补充');
  if(c.partial)missing.push('报告截至日早于测量窗口结束，业务量期间待核验');
  missing.push(...c.flags);
  if(c.net==null)missing.push('效率口径尚不能形成净释放估算');
  if(c.net<0&&(!goodEvidence(e?.tradeoffReason)||!goodEvidence(e?.tradeoffEvidence)))hard.push('净释放为负；继续评审须登记价值权衡及证据');
  if(b&&(blank(p.scope)||b.scope!==p.scope))rule.push('项目范围与测量批次范围不一致或缺失，待业务确认');
  if(b&&(blank(p.version)||blank(b.projectVersion)||b.projectVersion!==p.version))rule.push('流程版本与项目版本的适用映射待业务确认，请登记批次的适用项目版本');
  if(c.B.total&&c.B.qualityN<c.B.total||c.T.total&&c.T.qualityN<c.T.total)missing.push('部分样本质量未评价');
  if(['minBaseline','minTrial','qualityMax','coverageMin'].some(k=>blank(q[k]))||q.representative!=='是')rule.push('样本、质量及代表性规则缺少业务确认');
  if(num(q.minBaseline)!=null&&c.B.valid<num(q.minBaseline))missing.push('基线有效样本未达到已确认要求');
  if(num(q.minTrial)!=null&&c.T.valid<num(q.minTrial))missing.push('试用有效样本未达到已确认要求');
  if(num(q.coverageMin)!=null&&c.T.total&&c.T.qualityN/c.T.total*100<num(q.coverageMin))hard.push('试用质量评价覆盖率未达到已确认要求');
  if(num(q.qualityMax)!=null&&c.eR!=null&&c.eR*100>num(q.qualityMax))hard.push('试用差错率超过已确认上限');
  if(c.eR==null)missing.push('试用质量尚未评价');
 }else{
  for(const problem of metricProblems(db,e)){
   if(problem.includes('待规则'))rule.push(problem);
   else if(problem.includes('待补'))missing.push(problem);
   else hard.push(problem);
  }
 }
 let acceptanceComplete=required.length>0;
 for(const item of required){const found=checks.filter(x=>x.item===item);
  if(!found.length||found.some(x=>x.status!=='通过'||blank(x.confirmer)||!DateService.fact(x.date)||!goodEvidence(x.evidence)||x.version!==version)){acceptanceComplete=false;missing.push('验收 '+item+' 缺少通过、确认人、日期、适用版本或有效证据')}
 }
 if(!p.businessOwner)missing.push('业务负责人待补充');if(e&&!p.nextActionOwner)missing.push('下一动作负责人待确认');if(!p.nextAction||!validDate(normDate(p.nextDue)))missing.push('下一动作或截止日待补充');
 const reasons=[...new Set([...hard,...rule,...missing])];
 return {result:hard.length?'需整改/复核':rule.length?'待规则确认':missing.length?'待补数据/证据':'可提交评审',reasons,calc:c,decision,acceptance:{version:version||'',status:acceptance.issues.length?'待核验':checks.some(x=>x.status==='不通过')?'不通过':!checks.length?'尚未登记':!acceptanceComplete||checks.some(x=>x.status!=='通过'||recordProblems('acceptance',x).length)?'待完成/核验':'通过（人工登记）'}};
}
function stageChangeErrors(db,oldRow,newRow){
 const from=STAGES.indexOf(oldRow&&oldRow.stage||'需求'),to=STAGES.indexOf(newRow.stage),errs=[];
 if(to<0)return ['阶段无效'];
 if(to>from+1)errs.push('不能跳过阶段；请逐阶段确认条件');
 if(to>=3&&to>from&&(!newRow.businessOwner||!newRow.nextAction||!validDate(normDate(newRow.nextDue))))errs.push('进入试用前须填写业务负责人、下一动作和截止日');
 if(to>=4&&to>from){const g=gate(db,newRow.id);errs.push(...g.reasons);
  const b=g.calc.batch;
  if(!validDecision(db,newRow,b,g.calc.evaluation))errs.push('缺少适用当前版本、范围及条件的人工上线决定');
  if(!validApp(db,newRow,b,g.calc.evaluation))errs.push('应用台账缺少版本、运行负责人、范围、复审日或回退说明');
 }
 return [...new Set(errs)];
}
function costGroups(db){
 const usage=new Map(),money=new Map();
 for(const c of db.costs){const ukey=[c.month,c.projectId,c.type,c.unit||'单位未填',c.dimension||'计费维度未填'].join(' | ');
  if(!usage.has(ukey))usage.set(ukey,{key:ukey,total:0,known:0,missing:0});const u=usage.get(ukey),n=num(c.usage);if(n==null)u.missing++;else{u.known++;u.total+=n}
  const useNew=!blank(c.amountByCurrency)||!blank(c.currency),currency=useNew?(c.currency||'币种未填'):'CNY（原字段：元）',amount=useNew?num(c.amountByCurrency):num(c.amount);
  const key=[c.month,currency,c.costStatus||'状态待确认'].join(' | ');if(!money.has(key))money.set(key,{key,total:0,known:0,missing:0});
  const m=money.get(key);if(amount==null)m.missing++;else{m.known++;m.total+=amount}
 }
 return {usage:[...usage.values()],money:[...money.values()]};
}
function financeConfirmed(r){return num(r.amount)!=null&&!blank(r.period)&&!blank(r.currency)&&!blank(r.confirmer)&&DateService.fact(r.date)&&goodEvidence(r.evidence)&&!blank(r.scope)}
