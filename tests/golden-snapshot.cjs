// Record business results (gate / calculate / validateData / costGroups) for the
// built sample data, so that refactors can be proven not to change any number.
// Usage: node tests/golden-snapshot.cjs <built.html> <out.json>
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(path.join(__dirname, 'node_modules', 'playwright'));

const [htmlArg, outArg] = process.argv.slice(2);
if (!htmlArg || !outArg) { console.error('usage: golden-snapshot.cjs <html> <out.json>'); process.exit(2); }
const html = path.resolve(htmlArg), out = path.resolve(outArg);

(async () => {
  const launch = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH }
    : { channel: process.env.AIWB_BROWSER_CHANNEL || 'chrome' };
  const browser = await chromium.launch({ headless: true, ...launch });
  const page = await browser.newPage();
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.type() + ': ' + d.message()); d.accept().catch(() => {}); });
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e && e.message || e)));

  await page.goto('file://' + html);
  await page.waitForFunction(() => window.__wb && window.__wb.resume, null, { timeout: 30000 });
  await page.evaluate(() => window.__wb.resume.settled());
  await page.evaluate(async () => { await window.__wb.loadSample(); await window.__wb.resume.settled(); });

  const snap = await page.evaluate(() => {
    const wb = window.__wb, db = wb.DB;
    const safe = f => { try { return JSON.parse(JSON.stringify(f())); } catch (e) { return { error: String(e && e.message || e) }; } };
    const pick = c => c && c.error ? c : {
      batch: c.batch && c.batch.id || null, b: c.b, t: c.t, nB: c.nB, nR: c.nR, eB: c.eB, eR: c.eR,
      short: c.short, vol: c.vol, mh: c.mh, rw: c.rw, net: c.net, price: c.price, amt: c.amt,
      partial: c.partial, provisional: c.provisional, flags: c.flags, trace: c.trace };
    const projects = {};
    for (const p of db.projects) {
      const g = safe(() => wb.gate(db, p.id));
      projects[p.id] = {
        stage: p.stage,
        gate: g.error ? g : { result: g.result, reasons: g.reasons, acceptance: g.acceptance,
          decision: g.decision && { label: g.decision.label, valid: g.decision.valid } },
        calc: pick(safe(() => wb.calculate(db, p.id))),
        fingerprint: safe(() => wb.projectFingerprint(db, p.id, (db.projects.find(x => x.id === p.id) || {}).activeBatch))
      };
    }
    const counts = Object.fromEntries(Object.keys(db).filter(k => Array.isArray(db[k])).map(k => [k, db[k].length]));
    return {
      counts,
      projects,
      validate: safe(() => wb.validateData(db, { checkSize: false })),
      costGroups: safe(() => wb.costGroups(db))
    };
  });
  snap._env = { dialogs, pageErrors };

  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(snap, null, 2));
  await browser.close();
  const n = Object.keys(snap.projects).length;
  console.log(`snapshot: ${n} projects, ${snap.validate.length ?? '?'} validation issues, ${pageErrors.length} page errors -> ${out}`);
  if (!n) { console.error('No projects loaded from sample; snapshot is meaningless.'); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
