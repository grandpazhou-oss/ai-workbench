import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url));
const original=fs.readFileSync(path.join(dir,'原始工作台_v1.0.html'),'utf8');
const cut=original.indexOf('</head>');
if(cut<0)throw new Error('原始HTML结构不匹配');
let head=original.slice(0,cut).replace('<title>AI推进管理工作台 v1</title>','<title>AI推进工作台 v1.3.1 · 可靠性修复版</title>')
 .replace("t=(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light'","t='light'")
 .replace('已保存的选择 > 系统设置','保留已保存选择；首次使用浅色');
const vendor=path.join(dir,'../vendor/fullcalendar-7.1.4');
const vendorManifest=JSON.parse(fs.readFileSync(path.join(vendor,'integrity.json'),'utf8'));
for(const [name,expected] of Object.entries(vendorManifest.files)){
 const actual=createHash('sha256').update(fs.readFileSync(path.join(vendor,name))).digest('hex');
 if(actual!==expected)throw new Error('日历组件文件校验失败 '+name);
}
const vendorCss=['skeleton.css','themes/monarch/theme.css','themes/monarch/palettes/blue.css'].map(x=>fs.readFileSync(path.join(vendor,x),'utf8')).join('\n');
const vendorJs=['all/global.js','themes/monarch/global.js','locales/zh-cn/global.js'].map(x=>fs.readFileSync(path.join(vendor,x),'utf8').replace(/^\/\/# sourceMappingURL=.*$/gm,'')).join('\n');
const notices=['LICENSE.md',...(vendorManifest.licenseReferences||[]).map(x=>x.file)].map(f=>fs.readFileSync(path.join(vendor,f),'utf8')).join('\n\n');
const css=['interface.css','coordination.css','overview.css','brand.css','brand-coordination.css','full-pages.css','sidebar.css','calendar.css','analysis.css','continuation.css'].map(x=>fs.readFileSync(path.join(dir,x),'utf8')).join('\n');
head=head.replace('</style>',vendorCss+'\n'+css+'\n</style>');
const iconsSource=fs.readFileSync(path.join(dir,'brand-icons.js'),'utf8');
const icon=vm.runInNewContext(iconsSource+';brandIcon');
const sidebarIcon='<svg class="brand-icon" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="3" width="15" height="14" rx="3"/><path d="M7.5 3v14"/></svg>';
const analysisIcon='<svg class="brand-icon" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8.5" cy="8.5" r="5.75"/><path d="m13 13 4 4M5.5 9.5l2-2 2 1.5 2-2.5"/></svg>';
const nav=(key,name)=>'<a href="#'+key+'" data-nav="'+key+'" aria-label="'+name+'" title="'+name+'">'+(key==='analysis'?analysisIcon:icon(key))+'<span>'+name+'</span></a>';
const shell=head+`</head><body>
<a href="#page" class="skip-link">跳到工作内容</a>
<div class="app" id="wb">
<button type="button" class="nav-backdrop" tabindex="-1" data-act="nav-close" aria-label="关闭导航"></button>
<nav id="main-nav" aria-label="主导航">
 <div class="sidebar-heading"><div class="brand"><h1>AI 推进工作台</h1><div class="sub">项目推进 · 业务协同</div></div><button id="sidebar-toggle" type="button" class="btn sidebar-toggle" data-act="sidebar-toggle" aria-label="收起侧栏" title="收起侧栏" aria-expanded="true" aria-controls="sidebar-content">${sidebarIcon}</button><button type="button" class="btn mobile-nav-close" data-act="nav-close" aria-label="关闭导航">${sidebarIcon}</button></div>
 <div class="sidebar-scroll" id="sidebar-content">
 <div class="nav-primary">${nav('overview','工作总览')}${nav('progress','项目')}${nav('actions','协调行动')}${nav('week','推进日历')}${nav('analysis','AI 分析中心')}</div>
 <details id="ledger-nav" open><summary aria-label="业务台账" title="业务台账">${icon('ledger')}<span>业务台账</span><span class="chevron" aria-hidden="true">⌄</span></summary><div class="nav-secondary">
 ${nav('requirements','需求池')}${nav('timing','计时记录')}${nav('judge','验收与判定')}${nav('review','评审与待确认')}${nav('apps','应用台账 / SOP')}${nav('costs','费用')}${nav('effect','效果与报告')}
 </div></details></div>
 <div class="nav-footer">${nav('settings','设置与恢复')}<button class="btn theme" type="button" data-act="theme" id="themebtn" aria-label="切换深色/浅色模式"></button><span class="edition">v1.3.1 · AI分析中心</span></div>
</nav>
<main id="workspace">
 <header class="top"><button id="nav-toggle" class="btn" type="button" data-act="nav-toggle" aria-controls="main-nav" aria-expanded="false">菜单</button>
 <details class="file" id="fileinfo"></details>
 <div class="file-actions"><details id="file-menu"><summary class="btn">文件 <span aria-hidden="true">⌄</span></summary><div class="file-menu-panel">
 <button class="btn" type="button" data-act="open">打开Excel</button><button class="btn" type="button" data-act="blank">新建正式</button><button class="btn" type="button" data-act="sample">体验示例</button><hr><button class="btn" type="button" data-act="backup-full">下载完整JSON备份</button><button class="btn" type="button" data-act="restore-full">恢复完整JSON备份</button><button class="btn" type="button" data-act="navigate" data-to="settings">继续工作与完整备份</button><button class="btn" type="button" data-act="report">导出成果报告</button></div></details>
 <button class="btn pri" type="button" data-act="save">写回原文件</button><button class="btn" type="button" data-act="export">下载业务Excel</button></div>
 <input type="file" id="fileinput" accept=".xlsx" hidden><input type="file" id="backup-input" accept=".json" hidden><input type="file" id="usage-input" accept=".json" hidden>
 </header>
 <div id="page" tabindex="-1"></div>
</main></div><div id="modal"></div><div id="toast" class="toast" role="status" hidden></div><div id="nav-tooltip" class="nav-tooltip" role="tooltip" hidden></div>
`;
const sample=fs.readFileSync(path.join(dir,'sample.json'),'utf8');
const modules=['brand-icons.js','schema.js','core.js','domain.js','xlsx.js','backup.js','integration.js','analysis-registry.js','analysis-context.js','analysis-metrics.js','analysis-service.js','analysis-history.js','analysis-drafts.js','analysis-backup.js','data-io.js','coordination.js','ui.js','interface.js','coordination-ui.js','overview-ui.js','management.js','calendar.js','analysis-ui.js','continuation.js','bootstrap.js'].map(x=>fs.readFileSync(path.join(dir,x),'utf8')).join('\n').replaceAll('aiwb.draft.','aiwb.v12.draft.');
// One offline application. Formal data starts empty; the existing sample remains optional.
const out=path.join(dir,'..','AI推进管理工作台_v1.3.1_20261113.html');
fs.writeFileSync(out,shell+'<script type="text/plain" id="third-party-notices">\n'+notices+'\n</script>\n<script>\n'+vendorJs+'\n</script>\n<script>\n(function(){\n"use strict";\nconst SAMPLE='+sample+';\n'+modules+'\n})();\n</script>\n</body>\n</html>\n');
console.log('已构建 '+out);
