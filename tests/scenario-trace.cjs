// Stateful click coverage, deliberately separate from the top-level inventory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { playwright: { chromium }, launchOptions } = require('./browser-env.cjs');
const fixture = require('./fixtures/v131-calendar.json');

const [html, output] = process.argv.slice(2);
if (!html || !output) throw Error('usage: scenario-trace.cjs <html> <out.json>');
const url = pathToFileURL(path.resolve(html)).href;
const targets = [
  'project project-tab project-timing',
  'use-evaluation use-release new-metric new-release backup-full restore-full import-usage',
  'cal-back cal-event cal-open cal-project cal-day cal-view cal-prev cal-next cal-today cal-close cal-bucket',
  'analysis-start analysis-cancel analysis-provider analysis-type analysis-question analysis-tab analysis-evidence analysis-report analysis-download analysis-rerun analysis-make-draft analysis-review-draft analysis-registered',
  'resume-open resume-return resume-toggle', 'append-history'
].join(' ').split(' ');
const uncovered = {
  'backup-full': '点击即下载完整文件；遵循下载跳过策略。',
  'analysis-registered': '示例中没有已登记的分析草稿；提交审核表单会写业务台账。'
};

async function run(page) {
  const rows = [], errors = [], dialogs = [], requests = [], downloads = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => { dialogs.push(d.message()); return d.dismiss(); });
  page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
  page.on('download', d => downloads.push(d.suggestedFilename()));
  // Probe the delegation boundaries with misplaced controls a normal page never renders.
  async function clickOutsideScope(host, attrs) {
    await page.locator(host).evaluate((el,data)=>{
      const button=document.createElement('button');
      button.type='button';Object.assign(button.dataset,data);
      el.append(button);button.click();button.remove();
    },attrs);
  }
  // Fix the business day without freezing mock latency, timers or IndexedDB.
  await page.clock.setFixedTime(new Date('2026-12-14T04:00:00Z'));
  await page.goto(url);
  await page.waitForFunction(() => window.__wb?.resume.ready);
  const settled = () => page.evaluate(() => __wb.resume.settled());
  const db = () => page.evaluate(() => __wb.DB);
  const meta = () => page.evaluate(() => __wb.meta);
  const formal = await page.evaluate(t => {
    const d = Object.assign(__wb.emptyDB(), t);
    d.evaluations.push({id:'E-QA', projectId:'P-OPS', valueType:'质量'});
    d.releases.push({id:'REL-QA', appId:'A-FIN', version:'v2', releaseDate:'2026-11-04'});
    __wb.installData(d, __wb.newMeta('正式数据'));
    return __wb.meta;
  }, fixture.tables);
  await settled();
  const formalDB = await db();
  const revision = formal.revision;
  let scene = '管理夹具';
  const act = (name, suffix = '') => page.locator('[data-act="' + name + '"]' + suffix);
  const nav = name => page.locator('nav [data-nav="' + name + '"]');
  const view = name => page.locator('#page .page[data-view="' + name + '"]').waitFor();
  const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 6000 });

  // Click the real control, including controls nested in disclosure panels.
  // Re-resolve it after each render. No business handler is invoked by the test.
  async function step(button, after, changeValue) {
    const attrs = await button.evaluate(el => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (p.tagName === 'DETAILS') p.open = true;
      }
      const toast = document.getElementById('toast');
      toast.hidden = true; toast.textContent = '';
      return {...el.dataset};
    });
    const name = attrs.act || attrs.nav || attrs.analysisField;
    assert(name);
    try {
      if (changeValue === undefined) await button.click();
      else await button.selectOption(changeValue);
      if (after) await after();
      const state = await page.evaluate(rev => ({
        modalTitle: document.querySelector('#modal-title')?.textContent.trim() ?? null,
        formId: document.querySelector('#modal form')?.getAttribute('id') ?? null,
        view: document.querySelector('#page .page')?.dataset.view ?? null,
        toast: document.querySelector('#toast:not([hidden])')?.textContent ?? null,
        revisionChanged: __wb.meta.revision !== rev
      }), revision);
      assert.equal(state.revisionChanged, false, 'business revision changed');
      rows.push({scene, act:name, attrs, ...(changeValue === undefined ? {} : {value:changeValue}), ...state});
      return state;
    } catch (err) { throw Error(scene + ' / ' + JSON.stringify(attrs) + ': ' + err.message); }
  }
  const go = name => step(nav(name), () => view(name));
  const close = () => step(page.locator('#modal [data-act=close]').last(),
    () => page.locator('#modal [role=dialog]').waitFor({state:'detached'}));
  const project = id => step(page.locator('.project-register [data-act=project][data-id="' + id + '"]'),
    () => until(id => document.querySelector('[data-change=detail-project]')?.value === id, id));
  const tab = name => step(act('project-tab', '[data-tab="' + name + '"]'),
    () => page.locator('#project-panel[aria-labelledby="project-tab-' + name + '"]').waitFor());
  const field = (name, expected) => until(([n,v]) =>
    document.querySelector('#modal form [name="' + n + '"]')?.value === v, [name,expected]);
  const cancelled = async (button, pattern) => {
    const n = dialogs.length;
    await step(button);
    assert.equal(dialogs.length, n + 1);
    assert.match(dialogs[n], pattern);
  };
  async function picker(button, id) {
    const chooser = page.waitForEvent('filechooser');
    await step(button, async () => {
      const file = await chooser;
      assert.equal(await file.element().getAttribute('id'), id);
      await file.setFiles([]);
    });
  }

  await go('progress'); await project('P-OPS'); await tab('measurement');
  await step(act('new-metric'), () => field('evaluationId','E-QA')); await close();
  await tab('operations');
  await cancelled(act('use-release','[data-id="REL-QA"]'), /登记为当前使用发布/);
  await go('settings');
  await picker(page.locator('#file-menu [data-act=restore-full]'), 'backup-input');
  assert.deepEqual(await db(), formalDB);

  await page.evaluate(async () => { await __wb.loadSample(); await __wb.resume.settled(); });
  const sample = await meta(), sampleDB = await db();
  assert.equal(sample.kind,'示例数据');
  assert.equal(sample.revision, formal.revision);
  const projectIds = sampleDB.projects.map(p => p.id);
  assert(projectIds.length);
  let appended = false;
  for (const id of projectIds) {
    scene = '项目 ' + id;
    await go('progress'); await project(id);
    for (const name of ['overview','measurement','review','operations','history']) {
      scene = '项目 ' + id + ' / ' + name;
      await tab(name);
      const buttons = page.locator('#project-panel [data-act]');
      const entries = await buttons.evaluateAll(els => els.map(el => ({...el.dataset})));
      assert(entries.length);
      for (const [i, entry] of entries.entries()) {
        const b = buttons.nth(i);
        assert.deepEqual(await b.evaluate(el => ({...el.dataset})), entry);
        switch (entry.act) {
          case 'project': case 'project-timing':
            await step(b, () => view(entry.act === 'project' ? 'project' : 'timing'));
            if (entry.act === 'project-timing') assert.equal(await page.locator('#timing-project').inputValue(), id);
            await go('progress'); await project(id); await tab(name);
            break;
          case 'use-evaluation':
            await cancelled(b, /作为项目候选评估/); break;
          case 'import-usage':
            await picker(b, 'usage-input'); break;
          case 'delete': {
            const n = dialogs.length;
            const row = await step(b);
            assert(row.toast || dialogs.length === n + 1, 'delete must refuse or ask for confirmation');
            break;
          }
          case 'quick-edit': case 'edit': case 'add': case 'freeze': case 'params': case 'new-release': {
            const row = await step(b);
            assert(row.modalTitle, JSON.stringify(entry));
            if (entry.act === 'new-release') await field('appId',entry.id);
            if (!appended && entry.act === 'edit' && /人工登记/.test(row.modalTitle)) {
              await clickOutsideScope('#modal [role=dialog]', {act:'project-timing',id});
              await view('project');
              const next = await step(page.locator('#modal [data-act=append-history]'),
                () => field('supersedesId',entry.id));
              assert.equal(next.formId,'edit-form');
              appended = true;
            }
            await close();
            break;
          }
          default: throw Error('Unclassified project-panel action: ' + JSON.stringify(entry));
        }
      }
    }
  }
  assert(appended, 'no registered history was opened');

  scene = '议程';
  await go('week');
  await step(act('cal-view','[data-view=agenda]'), () => page.locator('.calendar-agenda').waitFor());
  const day = page.locator('[data-cal-day]');
  await step(act('cal-day','[aria-pressed=false]').first());
  const selected = await day.inputValue();
  assert.equal(selected, rows.at(-1).attrs.day);
  await step(act('cal-prev')); assert.notEqual(await day.inputValue(),selected);
  await step(act('cal-next')); assert.equal(await day.inputValue(),selected);
  await step(act('cal-today')); assert.equal(await day.inputValue(),'2026-12-14');
  for (const [key,label] of [['previous','此前逾期'],['undated','待排期'],['problems','数据问题']]) {
    await step(act('cal-bucket','[data-bucket='+key+']'));
    assert((await page.locator('.calendar-details h3').first().innerText()).startsWith(label));
  }
  const event = page.locator('.calendar-agenda [data-act=cal-event]').first();
  const eventId = await event.getAttribute('data-event');
  const detail = act('cal-open');
  await step(event); assert.equal(await detail.getAttribute('data-event'),eventId);
  const [table, sourceId] = JSON.parse(eventId);
  const source = sampleDB[table].find(row => row.id === sourceId);
  assert.equal((await step(detail, () => field('id',sourceId))).formId,'edit-form'); await close();
  await step(event); await step(act('cal-project'), () => view('project'));
  assert.equal(await page.locator('[data-change=detail-project]').inputValue(),source.projectId || source.id);
  await step(act('cal-back'), () => view('week'));
  assert.equal(await detail.getAttribute('data-event'),eventId);
  // The close button belongs to the narrow-screen details panel.
  await page.setViewportSize({width:390,height:844});
  await step(act('cal-close')); assert.equal(await detail.count(),0);
  await page.locator('.calendar-details').waitFor({state:'hidden'});
  await page.setViewportSize({width:1440,height:900});

  scene = '本地模拟分析';
  await clickOutsideScope('#page', {act:'append-history',t:'acceptance',id:sampleDB.acceptance[0].id});
  assert.equal(await page.locator('#modal [role=dialog]').count(),0);
  await clickOutsideScope('#page', {act:'analysis-provider'});
  await go('analysis');
  assert.match(await page.locator('.analysis-provider strong').innerText(), /Provider 未配置/);
  await step(act('analysis-provider'));
  assert.match(await page.locator('.analysis-provider strong').innerText(), /本地模拟已启用/);
  await step(act('analysis-type','[data-id=project_deep_dive]'));
  await step(page.locator('#analysis-scopeKind'), null, 'project');
  await step(page.locator('#analysis-scopeId'), null, projectIds[0]);
  const question = act('analysis-question').first(), questionText = await question.innerText();
  await step(question);
  assert.equal(await page.locator('#analysis-question').inputValue(), questionText);
  await step(act('analysis-start'), () => until(() =>
    document.querySelector('.analysis-result-lead .analysis-section-head p')?.textContent.endsWith('成功')));
  const analysisTab = id => step(act('analysis-tab','[data-id='+id+']'), () =>
    act('analysis-tab','[data-id='+id+'][aria-pressed=true]').waitFor());
  for (const t of ['new','drafts','history']) await analysisTab(t);
  const report = act('analysis-report');
  assert.equal(await report.count(),1);
  const reportId = await report.getAttribute('data-id');
  await step(report); assert.equal(await act('analysis-download').getAttribute('data-id'), reportId);
  const evidence = act('analysis-evidence').first();
  const [,recordId] = JSON.parse(await evidence.getAttribute('data-id'));
  assert((await step(evidence)).modalTitle.endsWith(' · ' + recordId)); await close();
  assert.equal((await step(act('analysis-download'))).modalTitle,'保存单份报告JSON'); await close();
  await step(act('analysis-make-draft').first(), () => act('analysis-review-draft').waitFor());
  assert.equal((await step(act('analysis-review-draft'))).formId,'analysis-registration'); await close();
  await analysisTab('history'); await step(report);
  await step(act('analysis-rerun'), () => act('analysis-cancel').waitFor());
  await step(act('analysis-cancel'), () => until(() =>
    document.querySelector('.analysis-job-status [role=status]')?.textContent === '已取消'));
  await settled();
  const counts = await page.evaluate(() => {
    const {analysis} = __wb.backupValue(__wb.DB,__wb.meta);
    return [analysis.reports.map(r=>r.status).sort(),analysis.drafts.length];
  });
  assert.deepEqual(counts,[['已取消','成功'].sort(),1]);
  assert.deepEqual(await db(),sampleDB);

  scene = '继续工作';
  await go('settings');
  const toggle = act('resume-toggle');
  for (const enabled of [false,true]) {
    await step(toggle, () => until(on => __wb.resume.status.enabled === on, enabled));
    await settled();
  }
  await step(act('resume-return'), () => until(id => __wb.meta.datasetId === id && !__wb.resume.status.loading, formal.datasetId));
  await settled();
  assert.deepEqual(await db(),formalDB);
  const key = await page.evaluate(id => __wb.resume.status.entries.find(e=>e.datasetId===id).key,sample.datasetId);
  const resumeButton = act('resume-open');
  const keys = await resumeButton.evaluateAll(els=>els.map(el=>el.dataset.key));
  assert.equal(keys.filter(k=>k===key).length,1);
  await step(resumeButton.nth(keys.indexOf(key)), () => until(id =>
    __wb.meta.datasetId === id && !__wb.resume.status.loading, sample.datasetId));
  await settled();
  assert.deepEqual(await db(),sampleDB);
  assert.deepEqual(errors,[]); assert.deepEqual(requests,[]); assert.deepEqual(downloads,[]);

  const clicked = new Set(rows.filter(r=>r.attrs.act).map(r=>r.act));
  const coverage = targets.map(act => {
    if (uncovered[act]) { assert(!clicked.has(act)); return {act,status:'uncovered',reason:uncovered[act]}; }
    assert(clicked.has(act),'Missing required action: '+act);
    return {act,status:'covered'};
  });
  return {rows,coverage};
}

(async () => {
  const browser = await chromium.launch({...launchOptions(), headless:true});
  try {
    const page = await browser.newPage({offline:true,acceptDownloads:false,timezoneId:'Asia/Shanghai',
      locale:'zh-CN',viewport:{width:1440,height:900}});
    page.setDefaultTimeout(6000);
    const result = await run(page);
    // Keep ID relationships comparable; two distinct random IDs must not collapse into one.
    const aliases = new Map();
    const alias = value => {
      if (!aliases.has(value)) aliases.set(value,'<ID-'+(aliases.size+1)+'>');
      return aliases.get(value);
    };
    const norm = (_, v) => typeof v !== 'string' ? v : v.split(url).join('<HTML>')
      .replace(/(?:AN-|AD-)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/gi,alias)
      .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g,'<ISO>')
      .replace(/\b[a-f0-9]{64}\b/gi,'<SHA256>').replace(/\b\d+(?:\.\d+)?\s*ms\b/g,'<ms>');
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.writeFileSync(output,JSON.stringify(result,norm,2)+'\n');
    console.log(result.rows.length+' steps; business revision unchanged; '+result.coverage.filter(r=>r.status==='covered').length+'/'+targets.length+' actions covered');
    for (const row of result.coverage) console.log(row.act+' '+row.status+(row.reason?' — '+row.reason:''));
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
