const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(u){let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=CRC[(c^u[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
function zipStore(files){const enc=new TextEncoder();const parts=[],cent=[];let off=0;
 files.forEach(f=>{const name=enc.encode(f.name),data=typeof f.data==='string'?enc.encode(f.data):f.data,crc=crc32(data);
  const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(8,0,true);
  h.setUint32(14,crc,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,name.length,true);
  parts.push(new Uint8Array(h.buffer),name,data);
  const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);
  c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,name.length,true);c.setUint32(42,off,true);
  cent.push(new Uint8Array(c.buffer),name);off+=30+name.length+data.length});
 const cs=cent.reduce((a,b)=>a+b.length,0);const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);
 e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cs,true);e.setUint32(16,off,true);
 return new Blob([...parts,...cent,new Uint8Array(e.buffer)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
async function unzip(buf){if(buf.byteLength>20*1024*1024)throw new Error('文件超过20 MB上限');const u=new Uint8Array(buf),dv=new DataView(buf);let e=-1;
 for(let i=u.length-22;i>=Math.max(0,u.length-65557);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break}
 if(e<0)throw new Error('不是有效的xlsx文件（未找到ZIP目录）');
 const n=dv.getUint16(e+10,true);if(n>1000)throw new Error('压缩包条目超过1000');let p=dv.getUint32(e+16,true),expanded=0;const out={},dec=new TextDecoder();
 for(let i=0;i<n;i++){if(dv.getUint32(p,true)!==0x02014b50)throw new Error('ZIP目录损坏');
  const flags=dv.getUint16(p+8,true),meth=dv.getUint16(p+10,true),crc=dv.getUint32(p+16,true),csz=dv.getUint32(p+20,true),usz=dv.getUint32(p+24,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true);
  if(flags&1)throw new Error('不支持加密Excel');expanded+=usz;if(expanded>100*1024*1024||usz>40*1024*1024)throw new Error('解压内容超过安全上限');
  const name=dec.decode(u.subarray(p+46,p+46+nl));const ds=lo+30+dv.getUint16(lo+26,true)+dv.getUint16(lo+28,true);const raw=u.subarray(ds,ds+csz);
  if(out[name]||ds+csz>u.length)throw new Error('ZIP条目重复或损坏：'+name);
  out[name]={meth,raw,crc,usz};p+=46+nl+xl+cl}
 const get=async name=>{const f=out[name];if(!f)return null;let d=f.raw;
  if(f.meth===8){if(typeof DecompressionStream==='undefined')throw new Error('浏览器不支持解压，请使用新版Edge或Chrome');
   const reader=new Blob([f.raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),parts=[];let size=0;
   while(true){const item=await reader.read();if(item.done)break;size+=item.value.length;if(size>f.usz||size>40*1024*1024){await reader.cancel();throw new Error('解压内容超过声明或安全上限：'+name)}parts.push(item.value)}
   d=new Uint8Array(size);let offset=0;for(const part of parts){d.set(part,offset);offset+=part.length}}
  else if(f.meth!==0)throw new Error('不支持的压缩方式:'+f.meth);
  if(d.length!==f.usz||crc32(d)!==f.crc)throw new Error('ZIP校验失败：'+name);
  return new TextDecoder().decode(d)};
 return {names:Object.keys(out),get}}
const colIdx=r=>{let n=0;for(const ch of r.replace(/\d+/g,''))n=n*26+ch.charCodeAt(0)-64;return n-1};
const colName=i=>{let s='';i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};
async function readXlsx(buf){const z=await unzip(buf);const P=new DOMParser();const all=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));const xml=s=>{const doc=P.parseFromString(s,'application/xml');if(all(doc,'parsererror').length)throw new Error('Excel XML损坏');return doc};
 const wbx=await z.get('xl/workbook.xml');if(!wbx)throw new Error('缺少 xl/workbook.xml');
 const wb=xml(wbx),pr=all(wb,'workbookPr')[0];
 if(pr&&['1','true'].includes(pr.getAttribute('date1904')))throw new Error('不支持1904日期系统，请先另存为1900日期系统后再导入');
 const warnings=[],unsupported=[
  ['批注',/^xl\/(?:comments\d*\.xml|comments\/|threadedComments\/)/i],
  ['图表或图形',/^xl\/(?:charts|drawings|embeddings)\//i],
  ['外部链接',/^xl\/externalLinks\//i],['数据透视表或Excel表格',/^xl\/(?:pivotTables|tables)\//i],['宏',/vbaProject/i]
 ].filter(([,pattern])=>z.names.some(n=>pattern.test(n))).map(([label])=>label);
 if(unsupported.length)warnings.push('文件含不支持的'+unsupported.join('、')+'；标准化副本不包含这些对象');
 const rels={};const rx=await z.get('xl/_rels/workbook.xml.rels');
 if(rx)all(xml(rx),'Relationship').forEach(r=>{let t=r.getAttribute('Target');t=t.startsWith('/')?t.slice(1):'xl/'+t;rels[r.getAttribute('Id')]=t});
 const ss=[];const ssx=await z.get('xl/sharedStrings.xml');
 if(ssx)all(xml(ssx),'si').forEach(si=>{let s='';all(si,'t').forEach(t=>{if(t.parentNode.localName!=='rPh')s+=t.textContent});ss.push(s)});
 const sheets={};
 for(const sh of all(wb,'sheet')){
  const rid=sh.getAttribute('r:id')||sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');
  const path=rels[rid];const sx=path&&await z.get(path);if(!sx)throw new Error('工作表无法读取：'+sh.getAttribute('name'));const rows=[],doc=xml(sx),sheetName=sh.getAttribute('name');
  if(all(doc,'mergeCell').length||all(doc,'hyperlink').length||all(doc,'dataValidation').length)warnings.push('「'+sheetName+'」含合并单元格、超链接或数据验证；标准化副本仅保留值');
  all(doc,'row').forEach(rw=>{const ri=(+rw.getAttribute('r')||rows.length+1)-1;if(ri<0||ri>=50000)throw new Error('「'+sheetName+'」超过50000行上限');const arr=[];let ci=0;
   all(rw,'c').forEach(c=>{const r=c.getAttribute('r');if(r)ci=colIdx(r);if(ci<0||ci>=200)throw new Error('「'+sheetName+'」超过200列上限');const t=c.getAttribute('t');let v=null;
    if(all(c,'f').length)throw new Error('「'+sheetName+'」第'+(ri+1)+'行 单元格 '+(r||'')+' 含公式；本版拒绝公式（无论是否有缓存），请另存值后导入');
    if(t==='e')throw new Error('「'+sheetName+'」第'+(ri+1)+'行 单元格 '+(r||'')+' 为Excel错误值');
    const vEl=all(c,'v')[0];
    if(t==='s'){const index=vEl?Number(vEl.textContent):-1;if(!Number.isInteger(index)||index<0||index>=ss.length)throw new Error('「'+sheetName+'」第'+(ri+1)+'行 单元格 '+(r||'')+' 的共享字符串索引无效');v=ss[index]} else if(t==='inlineStr'){v=all(c,'t').map(x=>x.textContent).join('')}
    else if(t==='b'&&vEl)v=vEl.textContent==='1'; else if(t==='str')v=vEl?vEl.textContent:''; else if(vEl){const n=Number(vEl.textContent);v=Number.isFinite(n)?n:vEl.textContent}
    arr[ci]=v;ci++});rows[ri]=arr});
  sheets[sheetName]=rows}
 return {sheets,warnings}}
const xe=s=>String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function buildXlsx(sheetList){
 const files=[];const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 files.push({name:'[Content_Types].xml',data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheetList.map((s,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'});
 files.push({name:'_rels/.rels',data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'});
 files.push({name:'xl/workbook.xml',data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="'+ns+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+sheetList.map((s,i)=>'<sheet name="'+xe(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'});
 files.push({name:'xl/_rels/workbook.xml.rels',data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheetList.map((s,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheetList.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'});
 files.push({name:'xl/styles.xml',data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="10"/><name val="Microsoft YaHei"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B3A6E"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'});
 sheetList.forEach((s,i)=>{const all=[s.header,...s.rows];
  const cell=(v,r,c,st)=>{const ref=colName(c)+(r+1);if(v==null||v==='')return '';
   if(typeof v==='boolean')return '<c r="'+ref+'" t="b"'+(st?' s="'+st+'"':'')+'><v>'+(v?'1':'0')+'</v></c>';
   if(typeof v==='number'&&Number.isFinite(v))return '<c r="'+ref+'"'+(st?' s="'+st+'"':'')+'><v>'+v+'</v></c>';
   return '<c r="'+ref+'" t="inlineStr"'+(st?' s="'+st+'"':'')+'><is><t xml:space="preserve">'+xe(v)+'</t></is></c>'};
  const displayWidth=(value,limit=48)=>{let n=0;for(const ch of String(value??'')){n+=ch.codePointAt(0)>255?2:1;if(n>=limit)return limit}return n};
  const widths=s.header.map((h,c)=>{if(s.widths&&s.widths[c])return s.widths[c];let w=displayWidth(h);for(const row of s.rows){w=Math.max(w,displayWidth(row[c]));if(w>=48)break}return Math.min(48,Math.max(10,w+2))});
  const cols='<cols>'+widths.map((w,c)=>'<col min="'+(c+1)+'" max="'+(c+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols>';
  const data=all.map((row,r)=>{const lines=r===0?1:Math.min(4,Math.max(1,...Array.from({length:s.header.length},(_,c)=>String(row[c]??'').split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(displayWidth(line,widths[c]*4)/Math.max(1,widths[c]-2))),0))));
   return '<row r="'+(r+1)+'"'+(lines>1?' ht="'+(lines*15)+'" customHeight="1"':'')+'>'+row.map((v,c)=>cell(v,r,c,r===0?1:2)).join('')+'</row>'}).join('');
  const dim='A1:'+colName(Math.max(0,s.header.length-1))+Math.max(1,all.length);
  files.push({name:'xl/worksheets/sheet'+(i+1)+'.xml',data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="'+ns+'"><dimension ref="'+dim+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>'+cols+'<sheetData>'+data+'</sheetData><autoFilter ref="'+dim+'"/></worksheet>'})});
 return zipStore(files)}

