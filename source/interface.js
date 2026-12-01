// Presentation helpers only. All editing and file operations use the original transaction path.
const QUICK_FIELDS={projects:['nextAction','nextActionOwner','nextDue'],pending:['item','owner','due'],milestones:['owner','planEnd'],apps:['owner','reviewDate','log'],requirements:['name','problem','dept']};
function quickFormSections(cols,r,project,t){
 const keys=QUICK_FIELDS[t],common=keys.map(k=>cols.find(c=>c.k===k)).filter(Boolean),more=cols.filter(c=>!keys.includes(c.k));
 const detailTitle=t==='pending'?'关闭事项与更多资料':t==='milestones'?'完成节点与更多资料':'更多资料 / 完整字段';
 return '<fieldset class="form-section quick-fields"><legend>'+(t==='requirements'?'先记下业务需求':'本次要更新的内容')+'</legend><div class="fg">'+common.map(c=>field(c,r[c.k],project,t)).join('')+'</div></fieldset><details id="quick-more"><summary>'+detailTitle+'</summary><p class="muted">按需展开；未修改的资料保持原样。'+(t==='pending'?'关闭仍需明确责任人、真实关闭日期和结论。':'')+'</p>'+formSections(more,r,project,t)+'</details>';
}
function formSections(cols,r,project,t){
 const advanced=new Set(['id','basisFingerprint']);
 const work=new Set(['owner','businessOwner','techOwner','benefitOwner','nextAction','nextDue','planStart','planEnd','actualEnd','due','actions','reviewDate','releaseDate','rollback','log','activeBatch']);
 const evidence=new Set(['confirmer','decider','date','closedDate','result','evidence','naReason','supersedesId','conditions','ruleOwner','ruleDate','ruleVersion','ruleNote','confirmDate','verified','majorClosureBy','majorClosureDate','majorClosureEvidence']);
 const groups=[{title:'基本信息',cols:[]},{title:'推进安排',cols:[]},{title:'证据与确认',cols:[]}],extra=[];
 cols.forEach(c=>{if(advanced.has(c.k))extra.push(c);else groups[work.has(c.k)?1:evidence.has(c.k)?2:0].cols.push(c)});
 return groups.filter(g=>g.cols.length).map(g=>'<fieldset class="form-section"><legend>'+g.title+'</legend><div class="fg">'+g.cols.map(c=>field(c,r[c.k],project,t)).join('')+'</div></fieldset>').join('')+
  (extra.length?'<details id="form-advanced"><summary>编号与高级资料</summary><div class="fg">'+extra.map(c=>field(c,r[c.k],project,t)).join('')+'</div></details>':'');
}
function revealFormField(el){for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;el.focus({preventScroll:true});el.scrollIntoView({block:'center'})}
function uiFocusKey(){const e=document.activeElement;if(!e||!pageEl.contains(e))return null;const keys=['act','t','id','change','nav'];return {keys:Object.fromEntries(keys.filter(k=>e.dataset[k]!=null).map(k=>[k,e.dataset[k]])),tag:e.tagName}}
function restoreUiFocus(key){if(!key||!Object.keys(key.keys).length)return;const el=[...pageEl.querySelectorAll('button,a,input,select,summary')].find(e=>e.tagName===key.tag&&Object.entries(key.keys).every(([k,v])=>e.dataset[k]===v));if(el)el.focus({preventScroll:true});else pageEl.focus({preventScroll:true})}
// Navigation preferences affect presentation only; they never edit the workbook.
const sidebarPreference='aiwb.full-interface.sidebar';
const mobileNavigation=window.matchMedia('(max-width:1000px)');
let tooltipTarget=null;
function hideNavigationTooltip(){
 document.getElementById('nav-tooltip').hidden=true;
 if(tooltipTarget)tooltipTarget.removeAttribute('aria-describedby');tooltipTarget=null;
}
function setSidebarCollapsed(collapsed,persist=true){
 hideNavigationTooltip();root.classList.toggle('nav-collapsed',collapsed);
 const toggle=document.getElementById('sidebar-toggle'),label=collapsed?'展开侧栏':'收起侧栏';
 toggle.setAttribute('aria-expanded',String(!collapsed));toggle.setAttribute('aria-label',label);toggle.title=label;
 document.getElementById('ledger-nav').open=mobileNavigation.matches||!collapsed;
 if(persist)try{localStorage.setItem(sidebarPreference,collapsed?'collapsed':'expanded')}catch(_){}
}
function initializeNavigation(){
 let collapsed=false;try{collapsed=localStorage.getItem(sidebarPreference)==='collapsed'}catch(_){}
 setSidebarCollapsed(collapsed,false);
}
function setNavigationOpen(open,restore=true){
 hideNavigationTooltip();open=!!open&&mobileNavigation.matches;
 root.classList.toggle('nav-open',open);document.body.classList.toggle('navigation-open',open);
 document.getElementById('nav-toggle').setAttribute('aria-expanded',String(open));document.getElementById('workspace').inert=open;document.querySelector('.skip-link').inert=open;
 if(open)document.querySelector('#main-nav .mobile-nav-close').focus();else if(restore)document.getElementById('nav-toggle').focus();
}
function closeFilePanels(){
 for(const id of ['file-menu','fileinfo'])document.getElementById(id).open=false;
 if(!mobileNavigation.matches&&root.classList.contains('nav-collapsed'))document.getElementById('ledger-nav').open=false;
}
// 外框导航操作登记到 ui.js 的 UI_ACTIONS（处理内容与原监听一致）。
UI_ACTIONS['sidebar-toggle']=()=>setSidebarCollapsed(!root.classList.contains('nav-collapsed'));
UI_ACTIONS['nav-toggle']=()=>setNavigationOpen(!root.classList.contains('nav-open'));
UI_ACTIONS['nav-close']=()=>setNavigationOpen(false);
// 点击后的通用收尾，不属于操作分发：导航后关闭移动菜单和文件面板；文件菜单内的操作完成后收起菜单。
root.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]'),n=e.target.closest('[data-nav]');
 if(n||b&&['navigate','project','project-timing'].includes(b.dataset.act))queueMicrotask(()=>{
  hideNavigationTooltip();if(root.classList.contains('nav-open')){setNavigationOpen(false,false);pageEl.focus({preventScroll:true})}
  closeFilePanels();if(n&&n.offsetParent===null)document.getElementById('ledger-nav').querySelector('summary').focus({preventScroll:true});
 });
 if(b&&b.closest('#file-menu')){const menu=document.getElementById('file-menu');menu.open=false;if(!document.querySelector('#modal [role=dialog]'))menu.querySelector('summary').focus({preventScroll:true})}
});
document.addEventListener('click',e=>{
 for(const id of ['file-menu','fileinfo']){const el=document.getElementById(id);if(el.open&&!el.contains(e.target))el.open=false}
 const ledger=document.getElementById('ledger-nav');
 if(ledger.open&&root.classList.contains('nav-collapsed')&&!mobileNavigation.matches&&!ledger.contains(e.target)&&!e.target.closest('[data-act=sidebar-toggle]'))ledger.open=false;
});
document.addEventListener('keydown',e=>{
 if(document.querySelector('#modal [role=dialog]'))return;
 if(root.classList.contains('nav-open')){
  if(e.key==='Escape'){e.preventDefault();setNavigationOpen(false);return}
  if(e.key==='Tab'){
   const items=[...document.querySelectorAll('#main-nav button,#main-nav a,#main-nav summary')].filter(x=>x.getClientRects().length&&x.checkVisibility()&&x.tabIndex>=0);
   if(!items.length)return;
   const index=items.indexOf(document.activeElement);
   if(index<0||(e.shiftKey?index===0:index===items.length-1)){
    e.preventDefault();items[e.shiftKey?items.length-1:0].focus();
   }
  }
 }else if(e.key==='Escape'){
  hideNavigationTooltip();const ids=['file-menu','fileinfo'];if(root.classList.contains('nav-collapsed'))ids.push('ledger-nav');
  const open=ids.map(id=>document.getElementById(id)).find(el=>el.open);if(open){open.open=false;open.querySelector('summary').focus();e.preventDefault()}
 }
});
mobileNavigation.addEventListener('change',()=>{
 const activeInNav=document.getElementById('main-nav').contains(document.activeElement);
 setNavigationOpen(false,false);document.getElementById('ledger-nav').open=mobileNavigation.matches||!root.classList.contains('nav-collapsed');
 if(mobileNavigation.matches&&activeInNav)document.getElementById('nav-toggle').focus();
});
function showNavigationTooltip(e){
 if(mobileNavigation.matches||!root.classList.contains('nav-collapsed'))return;
 const target=e.target.closest('#main-nav [aria-label]');if(!target||target.closest('.nav-secondary')||(target.parentElement.id==='ledger-nav'&&target.parentElement.open))return;
 hideNavigationTooltip();tooltipTarget=target;const tip=document.getElementById('nav-tooltip'),r=target.getBoundingClientRect();
 tip.textContent=target.getAttribute('aria-label');tip.hidden=false;tip.style.left=(r.right+12)+'px';tip.style.top=Math.max(8,Math.min(innerHeight-tip.offsetHeight-8,r.top+(r.height-tip.offsetHeight)/2))+'px';target.setAttribute('aria-describedby','nav-tooltip');
}
document.getElementById('main-nav').addEventListener('pointerover',showNavigationTooltip);
document.getElementById('main-nav').addEventListener('focusin',showNavigationTooltip);
document.getElementById('main-nav').addEventListener('pointerout',hideNavigationTooltip);
document.getElementById('main-nav').addEventListener('focusout',hideNavigationTooltip);
window.addEventListener('resize',hideNavigationTooltip);

document.getElementById('ledger-nav').addEventListener('toggle',hideNavigationTooltip);
