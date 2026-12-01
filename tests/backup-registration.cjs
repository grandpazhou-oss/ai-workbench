// Usage: CHROME_PATH=... node tests/backup-registration.cjs <built.html> <evidence-directory>
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {playwright: {chromium}, launchOptions} = require('./browser-env.cjs');
const {tables} = require('./fixtures/v131-calendar.json');

const [html, out] = process.argv.slice(2);
if (!html || !out) throw Error('Expected <built.html> <evidence-directory>');
const cases = [
  {projectId:'P-OPS', item:'虚构复核甲', owner:'虚构负责人甲', due:'2026-12-18'},
  {projectId:'P-NONE', item:'虚构复核乙', owner:'虚构负责人乙', due:'2026-12-21'}
];

async function test(page) {
  const errors = [], webRequests = [], downloads = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/i.test(r.url())) webRequests.push(r.url()); });
  page.on('download', d => downloads.push(d.suggestedFilename()));
  const act = (name,id) => page.locator('[data-act="'+name+'"]'+(id ? '[data-id="'+id+'"]' : ''));
  const ledger = () => page.evaluate(() => ({db:__wb.DB,meta:__wb.meta}));
  await page.clock.setFixedTime(new Date('2026-12-14T04:00:00Z'));
  await page.goto(pathToFileURL(path.resolve(html)).href);
  await page.waitForFunction(() => window.__wb?.resume.ready);
  await page.evaluate(rows => {
    const meta = __wb.newMeta('正式数据');
    meta.datasetId = 'qa-backup-registration';
    __wb.installData(Object.assign(__wb.emptyDB(), rows), meta);
  }, tables);
  const initial = await ledger();
  await page.locator('nav [data-nav=analysis]').click();
  await act('analysis-provider').click();

  const drafts = [];
  for (const [i, fields] of cases.entries()) {
    // Distinct fixed times keep history ordering and snapshot hashes comparable.
    await page.clock.setFixedTime(new Date('2026-12-14T04:0'+i+':00Z'));
    await act('analysis-tab','new').click();
    await act('analysis-type','project_deep_dive').click();
    await page.locator('#analysis-scopeKind').selectOption('project');
    await page.locator('#analysis-scopeId').selectOption(fields.projectId);
    await act('analysis-start').click();
    await page.locator('.analysis-result-lead .analysis-section-head p').filter({hasText:'成功'}).waitFor();
    const reportId = await act('analysis-download').getAttribute('data-id');
    await act('analysis-make-draft','0').click();
    const draftRow = page.locator('.analysis-history-list > div').filter({hasText:reportId});
    const draftId = await draftRow.locator('[data-act=analysis-review-draft]').getAttribute('data-id');
    drafts.push({reportId,draftId,fields});
  }
  assert.deepEqual(await ledger(), initial);
  assert.equal(new Set(drafts.map(d=>d.draftId)).size,2);
  assert.equal(new Set(drafts.map(d=>d.reportId)).size,2);

  async function register(draft) {
    const {fields,draftId,reportId} = draft;
    const before = await ledger();
    await act('analysis-review-draft',draftId).click();
    const form = page.locator('#analysis-registration');
    await form.locator('[name=projectId]').selectOption(fields.projectId);
    for (const key of ['item','owner','due']) await form.locator('[name='+key+']').fill(fields[key]);
    await form.locator('[name=confirmed]').check();
    await form.locator('[type=submit]').click();
    await form.waitFor({state:'detached'});
    const after = await ledger();
    assert.equal(after.meta.revision,before.meta.revision+1);
    assert.equal(after.db.pending.length,before.db.pending.length+1);
    const added = after.db.pending.filter(r => !before.db.pending.some(p=>p.id===r.id));
    assert.equal(added.length,1);
    const [row] = added;
    for (const key of Object.keys(fields)) assert.equal(row[key],fields[key]);
    assert.equal(row['_x:分析草稿编号'],draftId);
    assert.equal(row['_x:来源分析编号'],reportId);
    return row.id;
  }

  // Back up a mixed state: one registered draft, one still awaiting review.
  drafts[0].recordId = await register(drafts[0]);
  const beforeDownload = await ledger();
  const filename = 'AI推进工作台_完整备份_工作台_20261214_1201.json';
  await page.locator('#file-menu summary').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#file-menu [data-act=backup-full]').click()
  ]);
  assert.equal(download.suggestedFilename(),filename);
  await fs.mkdir(out,{recursive:true});
  const file = path.join(out,filename);
  await download.saveAs(file);
  assert.equal(await download.failure(),null);
  const backup = JSON.parse(await fs.readFile(file,'utf8'));
  assert.equal(backup.format,'AIWB-full-backup');
  assert.equal(backup.formatVersion,2);
  assert.equal(backup.programVersion,'1.3.1');
  assert.equal(backup.exportedAt,'2026-12-14T04:01:00.000Z');
  assert.deepEqual(backup.meta,beforeDownload.meta);
  assert.equal(backup.meta.kind,'正式数据');
  assert.deepEqual(backup.db,beforeDownload.db);
  assert.deepEqual(await ledger(),beforeDownload);
  assert.equal(backup.analysis.reports.length,2);
  assert.equal(backup.analysis.drafts.length,2);
  // Check the actual bytes with the normal restore parser as well as independent UI/ledger facts.
  await page.evaluate(value => { __wb.prepareBackup(value); }, backup);
  for (const {reportId,draftId,fields,recordId} of drafts) {
    const report = backup.analysis.reports.find(r=>r.id===reportId);
    const draft = backup.analysis.drafts.find(d=>d.id===draftId);
    assert(report && draft);
    assert.equal(report.status,'成功');
    assert.equal(report.scope.id,fields.projectId);
    assert.equal(report.data.datasetId,backup.meta.datasetId);
    assert.equal(report.provider.type,'mock');
    assert.equal(draft.analysisId,reportId);
    assert.equal(draft.snapshotDigest,report.snapshotDigest);
    assert.deepEqual(draft.evidenceIds,report.result.recommendations[0].evidenceIds);
    const linked = backup.db.pending.filter(r=>r['_x:分析草稿编号']===draftId);
    assert.deepEqual(linked.map(r=>r.id),recordId ? [recordId] : []);
    if (recordId) assert.deepEqual(JSON.parse(linked[0]['_x:来源证据编号']),draft.evidenceIds);
  }

  drafts[1].recordId = await register(drafts[1]);
  const beforeOpen = await ledger();
  const opened = [];
  // Two registered drafts, plus the unrelated fixture record, catch first-row fallbacks.
  for (const {fields,reportId,recordId} of drafts) {
    const origin = page.locator('.analysis-history-list > div').filter({hasText:reportId});
    const button = origin.locator('[data-act=analysis-registered]');
    assert.equal(await button.getAttribute('data-id'),recordId);
    await button.click();
    const form = page.locator('#modal #edit-form');
    const values = {};
    for (const key of ['id','projectId','item','owner','due','status'])
      values[key] = await form.locator('[name='+key+']').inputValue();
    assert.deepEqual(values,{id:recordId,...fields,status:'未确认'});
    opened.push(values);
    await form.locator('[data-act=close]').click();
    await form.waitFor({state:'detached'});
  }
  assert.deepEqual(await ledger(),beforeOpen);
  assert.deepEqual(errors,[]); assert.deepEqual(webRequests,[]); assert.deepEqual(downloads,[filename]);

  // Compare the entire downloaded payload; only generated identities and measured latency vary.
  const aliases = new Map();
  for (const [i,d] of drafts.entries()) {
    for (const key of ['reportId','draftId','recordId']) aliases.set(d[key],key+'-'+(i+1));
  }
  const compare = JSON.stringify({filename,backup,opened},(k,v)=>{
    if (k==='localDurationMs') { assert(Number.isSafeInteger(v) && v>=0); return '<ms>'; }
    return aliases.get(v) ?? v;
  },2);
  await fs.writeFile(path.join(out,'comparison.json'),compare+'\n');
  console.log('backup-full PASS: downloaded full JSON, 2 reports, 1 registered and 1 unregistered draft.');
  console.log('analysis-registered PASS: opened both distinct records; opening and closing preserved the ledger.');
}

(async()=>{
  const browser = await chromium.launch({...launchOptions(),headless:true});
  try {
    const page = await browser.newPage({offline:true,acceptDownloads:true,timezoneId:'Asia/Shanghai',locale:'zh-CN'});
    page.setDefaultTimeout(8000);
    await test(page);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
