let DB=emptyDB(),meta=newMeta('正式数据');
let fileHandle=null,fileName='',sourceHash='',canWrite=false,session=0,savedRev=null,lastExportRev=null,saving=false,loadWarn=[],lastIssues=[];
let draftEnabled=false,draftMessage='本机草稿未启用',cur='overview',ui={tProj:'',batch:'',tKind:'全部'};
const dirty=()=>savedRev===null||meta.revision!==savedRev;
const CUSTOM_HEADER_PREFIX='工作台保留自定义：';
function customHeader(table,label){
 return SCHEMA[table].cols.some(c=>c.l===label)||label.startsWith(CUSTOM_HEADER_PREFIX)?CUSTOM_HEADER_PREFIX+label:label;
}
function dataToSheets(db,m){
 const sheets=TABLES.map(t=>{const S=SCHEMA[t],extra=(db._extraHeaders&&db._extraHeaders[t]||[]).map(h=>'_x:'+h);
  db[t].forEach(r=>Object.keys(r).forEach(k=>{if(k.startsWith('_x:')&&!extra.includes(k))extra.push(k)}));
  return {name:S.sheet,header:S.cols.map(c=>c.l).concat(extra.map(k=>customHeader(t,k.slice(3)))),
   rows:db[t].map(r=>S.cols.map(c=>r[c.k]==null?'':r[c.k]).concat(extra.map(k=>r[k]==null?'':r[k])))};
 });
 const metadataRows=[
  ['schema',m.schema],['datasetId',m.datasetId],['revision',m.revision],['kind',m.kind],['created',m.created]
 ];if(m.template==='yes')metadataRows.push(['template','yes']);if(m.historyReview)metadataRows.push(['historyReview',m.historyReview]);
 sheets.push({name:'元数据',header:['键','值'],rows:metadataRows});
 return sheets;
}
function sheetsToData(sheets){
 const d=emptyDB(),warnings=[],errors=[],normalizations=[];let found=0;
 const sourceSchema=sheets['元数据']?.find(r=>r?.[0]==='schema')?.[1];
 for(const t of TABLES){const S=SCHEMA[t],rows=sheets[S.sheet];
  if(!rows){if(BASE_COLUMNS[t]||sourceSchema===DATA_VERSION)errors.push({sheet:S.sheet,row:1,id:'',field:'工作表',value:'',reason:'缺少原业务工作表'});else d[t]=[];continue}
  found++;const hdr=(rows[0]||[]).map(x=>x==null?'':String(x).trim()),seen=new Set();
  hdr.forEach((h,i)=>{if(h&&seen.has(h))errors.push({sheet:S.sheet,row:1,id:'',field:h,value:h,reason:'列名重复'});if(h)seen.add(h)});
  const requiredHeaders=sourceSchema===DATA_VERSION?S.cols.map(c=>c.l):BASE_COLUMNS[t]||[];
  requiredHeaders.forEach(h=>{if(!hdr.includes(h))errors.push({sheet:S.sheet,row:1,id:'',field:h,value:'',reason:'缺少原业务字段'})});
  const map=hdr.map(h=>{
   if(!h)return null;
   if(sourceSchema===DATA_VERSION&&h.startsWith(CUSTOM_HEADER_PREFIX))return '_x:'+h.slice(CUSTOM_HEADER_PREFIX.length);
   const c=(sourceSchema===DATA_VERSION||!V11_COLUMNS[t]||V11_COLUMNS[t].has(h))&&S.cols.find(x=>x.l===h);
   return c?c.k:'_x:'+h;
  });
  d._extraHeaders[t]=map.filter(key=>key&&key.startsWith('_x:')).map(key=>key.slice(3));
  const out=[];
  for(let i=1;i<rows.length;i++){const row=rows[i];if(!row||row.every(v=>v==null||v===''))continue;
   const o={__row:i+1};map.forEach((key,j)=>{if(!key)return;const v=row[j];o[key]=v==null?'':v});
   for(let j=0;j<Math.min(hdr.length,row.length);j++)if(!map[j]&&!blank(row[j]))errors.push({sheet:S.sheet,row:i+1,id:o.id||'',field:'第'+(j+1)+'列',value:row[j],reason:'有数据但列名为空'});
   for(let j=hdr.length;j<row.length;j++)if(!blank(row[j]))errors.push({sheet:S.sheet,row:i+1,id:o.id||'',field:'第'+(j+1)+'列',value:row[j],reason:'有数据但列名为空'});
   out.push(o);
  }
  d[t]=out;
 }
 if(!found)errors.push({sheet:'',row:1,id:'',field:'文件',value:'',reason:'没有工作台业务工作表'});
 const unknown=Object.keys(sheets).filter(n=>!TABLES.some(t=>SCHEMA[t].sheet===n)&&n!=='元数据');
 if(unknown.length)warnings.push('额外工作表不会写入标准化副本：'+unknown.join('、'));
 normalizeData(d,normalizations);
 const oldSettings=emptyDB().settings;oldSettings.forEach(s=>{if(!d.settings.some(x=>x.id===s.id))d.settings.push(s)});
 let oldMeta=null;const metaRows={};
 if(sheets['元数据']){const rows=sheets['元数据'],o={};for(let i=1;i<rows.length;i++){const row=rows[i];if(row&&row[0]){const key=String(row[0]);if(Object.hasOwn(o,key))errors.push({sheet:'元数据',row:i+1,id:'',field:key,value:row[1],reason:'元数据键重复'});o[key]=row[1];metaRows[key]=i+1}}oldMeta=normalizeMeta(o);
  errors.push(...validateMeta(oldMeta,d).map(e=>({...e,row:metaRows[e.field==='数据性质'?'kind':e.field]||1})));
 }
 const migrated=oldMeta&&validateMeta(oldMeta,d).length?{db:d,meta:oldMeta,legacy:false,upgraded:false}:migrate(d,oldMeta);
 if(migrated.legacy)warnings.push('v1.0已暂存迁移：历史计时批次、阶段和验收待核验；请先导出v1.2.0标准化副本');
 if(migrated.upgraded)warnings.push('旧版已暂存迁移到v1.2.0；保留数据集ID和原始记录，请另存新版副本');
 if(normalizations.length)warnings.push('已等价规范化 '+normalizations.length+' 处编号或日期，原文件未改变：\n'+normalizations.slice(0,30).map(x=>x.sheet+' 第'+(x.row||'—')+'行 '+x.field+'：'+x.value+' → '+x.normalized).join('\n')+(normalizations.length>30?'\n仅显示前30项；全部原值保留在原始文件中，规范化副本不覆盖原件':''));
 let fromTemplate=false;
 if(oldMeta&&oldMeta.template==='yes'){
  if(oldMeta.kind!=='正式数据'||TABLES.some(t=>t!=='settings'&&d[t].length))errors.push({sheet:'元数据',row:metaRows.template||1,id:'',field:'template',value:'yes',reason:'空白模板包含业务记录或性质不是正式数据'});
  else{migrated.meta=newMeta('正式数据');fromTemplate=true;warnings.push('已从空白模板创建新数据集，ID和创建日期已更新；为保护模板请另存副本')}
 }
 warnings.push(...(migrated.migrationNotes||[]),...businessWarnings(migrated.db));
 warnings.push(...factIssues(migrated.db).map(x=>x.sheet+' '+x.id+' '+x.field+'：'+x.reason+'（'+x.value+'）'));
 errors.push(...validateData(migrated.db));return {...migrated,warnings,errors,unknown,fromTemplate,normalizations};
}
function errorText(list){return list.map(x=>'「'+(x.sheet||'文件')+'」第'+(x.row||'—')+'行｜记录 '+(x.id||'—')+'｜'+x.field+'｜原值「'+x.value+'」｜'+x.reason).join('\n')}
async function digest(buf){if(!globalThis.crypto||!crypto.subtle)throw new Error('当前环境不能校验文件指纹，禁止直接覆盖');const h=await crypto.subtle.digest('SHA-256',buf);return Array.from(new Uint8Array(h),b=>b.toString(16).padStart(2,'0')).join('')}
function sameBytes(a,b){const x=new Uint8Array(a),y=new Uint8Array(b);return x.length===y.length&&x.every((v,i)=>v===y[i])}
async function isCanonical(buf,sheets){
 const list=Object.entries(sheets).map(([name,rows])=>({name,header:rows[0]||[],rows:Array.from({length:Math.max(0,rows.length-1)},(_,i)=>Array.from({length:(rows[0]||[]).length},(_,j)=>(rows[i+1]||[])[j]??''))}));
 return sameBytes(buf,await buildXlsx(list).arrayBuffer());
}
function dl(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);try{a.click()}finally{setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}}
const stamp=()=>{const d=new Date();return dateNow().replaceAll('-','')+'_'+String(d.getHours()).padStart(2,'0')+String(d.getMinutes()).padStart(2,'0')};
function filePrefix(){return meta.kind==='示例数据'?'示例_':'工作台_'}
function markDirty(){meta.revision++;saveDraft();resumeCheckpoint();renderTop()}
function saveDraft(){
 if(!draftEnabled)return;
 try{const payload={db:DB,meta,at:new Date().toISOString()};localStorage.setItem('aiwb.draft.v11.'+meta.kind+'.'+meta.datasetId,JSON.stringify(payload));draftMessage='草稿已写入本机浏览器：修订 '+meta.revision+'，'+new Date().toLocaleString('zh-CN')}
 catch(e){draftMessage='本机草稿写入失败：'+e.message+'；请下载Excel备份';draftEnabled=false;try{localStorage.removeItem('aiwb.draft.enabled')}catch(_){}toast(draftMessage)}
}
function toggleDraft(on){
 if(!on){draftEnabled=false;try{localStorage.removeItem('aiwb.draft.enabled')}catch(_){}draftMessage='本机草稿已停用；已有草稿可单独清除';render();return}
 try{localStorage.setItem('aiwb.draft.enabled','1');draftEnabled=true;saveDraft()}catch(e){draftEnabled=false;draftMessage='本机存储不可用：'+e.message+'；请下载Excel备份'}render();
}
function drafts(){
 try{return Object.keys(localStorage).filter(k=>k.startsWith('aiwb.draft.v11.')).map(k=>{try{const v=JSON.parse(localStorage.getItem(k));return {key:k,kind:v.meta.kind,id:v.meta.datasetId,revision:v.meta.revision,at:v.at}}catch(e){return {key:k,kind:'损坏草稿',id:'—',revision:'—',at:'无法读取'}}})}
 catch(e){draftMessage='本机存储不可用：'+e.message;return []}
}
function switchAllowed(){return confirmWorkProtection('打开或替换数据');}
function installData(d,m,options={}){
 const raw=clone(d),mm=normalizeMeta(clone(m));
 const metaErrors=validateMeta(mm,raw);if(metaErrors.length)throw new Error(errorText(metaErrors));
 const wasUpgraded=mm.schema!==DATA_VERSION;
 const candidate=wasUpgraded?migrate(raw,clone(mm)).db:normalizeData(raw);
 const history=mm.datasetId===meta.datasetId&&options.allowHistorical!==HISTORICAL_RESTORE?historyIssues(DB,candidate):[];
 if(mm.historyReview&&(options.allowHistorical===HISTORICAL_RESTORE||!candidate.settings.some(r=>r.id==='恢复时决定编号'))){
  const ids=[...new Set([...restoredDecisionIds(candidate),...formalRows(candidate,'reviews').map(r=>r.id)])];
  candidate.settings=candidate.settings.filter(r=>r.id!=='恢复时决定编号');
  candidate.settings.push({id:'恢复时决定编号',val:JSON.stringify(ids),note:'历史恢复后须新登记决定'});
 }
 const errors=[...validateData(candidate),...history];
 if(errors.length)throw new Error(errorText(errors));
 const upgraded=wasUpgraded;mm.schema=DATA_VERSION;
 const old={DB,meta,session,fileHandle,fileName,sourceHash,canWrite,savedRev,lastExportRev,loadWarn,ui,draftMessage};
 const page=document.getElementById('page'),top=document.getElementById('fileinfo'),oldPage=page&&page.innerHTML,oldTop=top&&top.innerHTML;
 try{DB=candidate;meta=mm;session++;fileHandle=mm.kind==='正式数据'&&!upgraded?options.handle||null:null;fileName=options.name||'';sourceHash=fileHandle?options.hash||'':'';canWrite=!!fileHandle&&!!options.canWrite;
  savedRev=upgraded?null:options.savedRev??null;lastExportRev=null;loadWarn=options.warnings||[];ui={tProj:'',batch:'',tKind:'全部'};render();options.commit?.();
 }catch(e){({DB,meta,session,fileHandle,fileName,sourceHash,canWrite,savedRev,lastExportRev,loadWarn,ui,draftMessage}=old);if(page)page.innerHTML=oldPage;if(top)top.innerHTML=oldTop;throw e}
 if(!options.continuation)resumeCheckpoint();
}
function loadSample(){return withWorkProtection(()=>{
 const d=clone(SAMPLE);for(const t of TABLES)if(!Array.isArray(d[t]))d[t]=[];
 for(const s of emptyDB().settings)if(!d.settings.some(x=>x.id===s.id))d.settings.push(s);
 const m=migrate(d,null);m.meta.kind='示例数据';
 const errors=validateData(m.db);if(errors.length){lastIssues=errors;showIssues('内置示例校验失败',errors);return}
 installData(m.db,m.meta,{warnings:['示例数据已解除全部原文件绑定。结果仅用于演示，历史批次和验收待核验。']});toast('已载入示例；只能下载名称带“示例”的副本');
 },'体验示例');}

function newBlank(){return withWorkProtection(()=>{installData(emptyDB(),newMeta('正式数据'));toast('已新建空白正式数据；请先下载完整JSON或业务Excel副本');},'新建正式数据');}
async function prepareImport(buf){
 const parsed=await readXlsx(buf),staged=sheetsToData(parsed.sheets);staged.warnings.unshift(...parsed.warnings);
 if(staged.errors.length)return staged;
 let canonical=false,hash='';try{canonical=!staged.legacy&&!staged.upgraded&&!staged.normalizations.length&&!staged.fromTemplate&&!staged.unknown.length&&await isCanonical(buf,parsed.sheets);hash=await digest(buf)}catch(e){staged.warnings.push('无法校验原文件指纹，禁止直接覆盖：'+e.message)}
 if(!canonical&&!staged.fromTemplate)staged.warnings.push('原文件不是本工具的完整标准化格式；为避免丢失格式或对象，禁止直接覆盖，请另存标准化副本');
 return {...staged,canonical,hash};
}
async function loadFile(file,handle=null){
 const startSession=session,startRev=meta.revision,startAnalysis=analysisRevision;
 let staged;try{staged=await prepareImport(await file.arrayBuffer())}catch(e){toast('导入失败：'+e.message);return false}
 if(staged.errors.length){lastIssues=staged.errors;showIssues('导入未完成：当前数据和文件绑定保持不变',staged.errors);return false}
 const history=staged.meta.datasetId===meta.datasetId?historyIssues(DB,staged.db):[];
 if(history.length){lastIssues=history;showIssues('导入会减少或改写登记历史，已停止替换',history);return false;}
 if(session!==startSession){toast('导入期间数据集已切换，本次导入已取消');return false}
 if(meta.revision!==startRev||analysisRevision!==startAnalysis||analysisActive){toast('读取期间当前业务或分析记录发生变化，本次导入已取消；请重新选择文件');return false;}
 if(!await confirmWorkProtection('导入业务Excel'))return false;
 if(session!==startSession||meta.revision!==startRev||analysisRevision!==startAnalysis||analysisActive){toast('确认期间当前数据或分析记录发生变化，已停止导入');return false;}
 const overview='已校验全部业务表。数据性质：'+staged.meta.kind+'；项目 '+staged.db.projects.length+' 条，计时步骤 '+staged.db.timings.length+' 条。'+(staged.warnings.length?'\n\n注意：\n'+staged.warnings.join('\n'):'');
 if(!confirm(overview+'\n\n确认整体替换当前数据？'))return false;
 const allow=!!handle&&staged.canonical&&!!staged.hash&&staged.meta.kind==='正式数据';
 try{installData(staged.db,staged.meta,{name:file.name,handle:allow?handle:null,hash:allow?staged.hash:'',canWrite:allow,savedRev:staged.legacy||staged.upgraded||staged.normalizations.length||staged.fromTemplate?null:staged.meta.revision,warnings:staged.warnings})}
 catch(e){toast('导入未完成，当前数据和文件绑定保持不变：'+e.message);return false}
 toast('已打开并校验 '+file.name+(allow?'；可检测冲突后写回':staged.meta.kind==='来源待确认'?'；来源待确认，只能下载副本':'；请使用标准化导出副本'));return true;
}
async function doOpen(){
 if(!await switchAllowed())return;
 if(window.showOpenFilePicker){try{const [h]=await showOpenFilePicker({types:[{description:'Excel',accept:{'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']}}]});const f=await h.getFile();await loadFile(f,h);return}
  catch(e){if(e.name==='AbortError')return;if(e.name!=='SecurityError'){toast('打开失败：'+e.message);return}}}
 document.getElementById('fileinput').click();
}
async function doSave(){
 if(saving){toast('已有保存任务正在执行，请稍候');return false}
 if(meta.kind!=='正式数据'){toast(meta.kind==='示例数据'?'示例数据不可写回原文件，请下载带示例标识的副本':'仅正式数据可写回；来源待确认，请下载副本');return false}
 if(!fileHandle||!canWrite){toast('当前文件不支持安全写回，请下载标准化副本');return false}
 const snap=clone(DB),sm=clone(meta),token=session,h=fileHandle,knownHash=sourceHash,revision=meta.revision;
 const blob=buildXlsx(dataToSheets(snap,sm));if(blob.size>20*1024*1024){toast('保存失败：数据超过20 MB，请拆分数据集；当前数据未改变');return false}saving=true;renderTop();let writer=null;
 try{const current=await h.getFile(),actual=await digest(await current.arrayBuffer());
  if(actual!==knownHash)throw new Error('检测到原文件在外部被修改；已停止覆盖，请下载另存副本');
  writer=await h.createWritable();await writer.write(blob);await writer.close();const hash=await digest(await blob.arrayBuffer());
  if(session===token&&fileHandle===h&&meta.datasetId===sm.datasetId){savedRev=revision;sourceHash=hash;toast(meta.revision===revision?'原文件写入完成':'原文件写入了修订 '+revision+'；新修改仍未保存')}
  return true;
 }catch(e){if(writer&&writer.abort)try{await writer.abort()}catch(_){}toast((e.name==='AbortError'?'保存已取消':'保存失败：'+e.message)+'；未确认的修改仍保留，请检查原文件并下载备份');return false}
 finally{saving=false;renderTop()}
}
function exportData(){
 try{
 const s=clone(DB),m=clone(meta),blob=buildXlsx(dataToSheets(s,m)),name='AI推进工作台_'+filePrefix()+stamp()+'.xlsx';
 if(blob.size>20*1024*1024){toast('导出失败：数据超过20 MB，请拆分数据集；当前数据未改变');return null}
 dl(blob,name);lastExportRev=m.revision;renderTop();toast('已发起下载 '+name+'；浏览器未确认磁盘落盘，未改变原文件写入状态');return blob;
 }catch(e){toast('业务Excel下载未发起：'+e.message+'；当前数据和未保存状态保持不变');return null;}
}
async function restoreDraft(key){
 if(!await confirmWorkProtection('恢复旧版本机台账草稿'))return;
 try{const raw=localStorage.getItem(key);if(!raw)throw new Error('草稿不存在');const v=JSON.parse(raw);
  if(!v.meta||!v.db)throw new Error('草稿结构不完整');
  const inputErrors=validateMeta(v.meta,v.db);if(inputErrors.length)throw new Error(errorText(inputErrors));
  const required=v.meta.schema===DATA_VERSION?TABLES:LEGACY_TABLES;
  if(!required.every(t=>Array.isArray(v.db[t])))throw new Error('草稿缺表');
  const changes=[],candidate=migrate(clone(v.db),normalizeMeta(v.meta)),db=normalizeData(candidate.db,changes),mm=candidate.meta,errs=[...validateMeta(mm,db),...validateData(db)];if(errs.length){lastIssues=errs;showIssues('草稿校验失败，当前数据未改变',errs);return}
  installData(db,mm,{warnings:['草稿恢复不绑定原文件；请下载备份。原文件状态需要人工核对。',...businessWarnings(db),...(changes.length?['草稿中 '+changes.length+' 处编号或日期已等价规范化']:[])]});toast('已恢复草稿，不绑定原文件');
 }catch(e){toast('草稿恢复失败：'+e.message+'；当前数据未改变')}
}
function clearDraft(key){try{localStorage.removeItem(key);render();toast('已清除此本机草稿')}catch(e){toast('清除失败：'+e.message)}}
function exportIssues(){
 const headers=['工作表','行号','记录ID','字段','原值','原因'],q=v=>{let s=String(v??'');if(/^[\t\r ]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
 dl(new Blob(['\ufeff'+[headers,...lastIssues.map(x=>[x.sheet,x.row,x.id,x.field,x.value,x.reason])].map(r=>r.map(q).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'导入错误清单_'+stamp()+'.csv');
 toast('已发起错误清单下载');
}

const LocalRepository=Object.freeze({prepareImport,loadFile,installData,doSave,exportData,exportFullBackup,restoreFullBackup});
