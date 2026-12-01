// Click every [data-act] button on every top-level page (sample data) and record
// what each click leads to: dialog title, form id, resulting view, toast text.
// Also exercises the shell navigation buttons (sidebar / mobile menu) outside #page.
// Used to prove that refactoring click handlers does not change behaviour.
// File/data side-effect actions are recorded but not clicked. confirm() is dismissed.
// Usage: node tests/action-trace.cjs <built.html> <out.json>
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(path.join(__dirname, 'node_modules', 'playwright'));

const [htmlArg, outArg] = process.argv.slice(2);
if (!htmlArg || !outArg) { console.error('usage: action-trace.cjs <html> <out.json>'); process.exit(2); }
const html = path.resolve(htmlArg), out = path.resolve(outArg);

(async () => {
  const launch = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH }
    : { channel: process.env.AIWB_BROWSER_CHANNEL || 'chrome' };
  const browser = await chromium.launch({ headless: true, ...launch });
  const context = await browser.newContext({ acceptDownloads: false, viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const dialogs = [];
  let dialogMode = 'accept';
  page.on('dialog', d => { dialogs.push(dialogMode + ' ' + d.type() + ': ' + d.message().slice(0, 80)); (dialogMode === 'accept' ? d.accept() : d.dismiss()).catch(() => {}); });
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e && e.message || e)));
  page.on('filechooser', fc => fc.setFiles([]).catch(() => {}));

  await page.goto('file://' + html);
  await page.waitForFunction(() => window.__wb && window.__wb.resume, null, { timeout: 30000 });
  await page.evaluate(() => window.__wb.resume.settled());
  await page.evaluate(async () => { await window.__wb.loadSample(); await window.__wb.resume.settled(); });
  dialogMode = 'dismiss';

  const result = await page.evaluate(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const SKIP = new Set(['open', 'save', 'export', 'report', 'sample', 'blank', 'backup-full', 'restore-full',
      'export-snapshot', 'restore', 'clear-draft', 'resume-return', 'errors', 'archive']);
    const rev = () => window.__wb.meta.revision;
    const r0 = rev();
    const navs = [...document.querySelectorAll('nav [data-nav]')].map(a => a.dataset.nav);
    const cleanup = async () => {
      const m = document.getElementById('modal');
      if (m && m.firstChild) {
        try { resumeFormChanged = false; closeModal(true); }               // eslint-disable-line no-undef
        catch (_) { const c = m.querySelector('[data-act="close"]'); if (c) c.click(); else m.innerHTML = ''; }
      }
      const wp = document.getElementById('work-protection'); if (wp) wp.remove();
      await sleep(10);
    };
    const rows = [];
    for (const nav of navs) {
      const go = async () => { const a = document.querySelector('nav [data-nav="' + nav + '"]'); if (a) a.click(); await sleep(20); };
      await go();
      const count = Math.min(document.querySelectorAll('#page [data-act]').length, 200);
      for (let i = 0; i < count; i++) {
        await go();
        const b = document.querySelectorAll('#page [data-act]')[i];
        if (!b) { rows.push({ nav, i, missing: true }); continue; }
        const act = b.dataset.act, attrs = { ...b.dataset }, label = (b.textContent || '').trim().slice(0, 40);
        if (SKIP.has(act)) { rows.push({ nav, i, act, attrs, label, skipped: true }); continue; }
        const toastEl = document.getElementById('toast'); if (toastEl) { toastEl.hidden = true; toastEl.textContent = ''; }
        let err = null; try { b.click(); } catch (e) { err = String(e && e.message || e); }
        await sleep(60);
        const modal = document.getElementById('modal');
        rows.push({ nav, i, act, attrs, label, err,
          modalTitle: modal && modal.querySelector('#modal-title') ? modal.querySelector('#modal-title').textContent.trim() : null,
          formId: modal && modal.querySelector('form') ? modal.querySelector('form').id : null,
          view: (document.querySelector('#page .page') || {}).dataset?.view || null,
          toast: toastEl && !toastEl.hidden ? toastEl.textContent : null,
          revisionChanged: rev() !== r0 });
        await cleanup();
        if (rev() !== r0) return { rows, navs, aborted: 'data revision changed after ' + nav + '#' + i + ' (' + act + ')' };
      }
    }
    return { rows, navs, aborted: null };
  });

  // Shell navigation buttons (outside #page): sidebar collapse on desktop, menu open/close on narrow screens.
  const shellState = () => page.evaluate(() => {
    const wb = document.getElementById('wb');
    return {
      navCollapsed: wb.classList.contains('nav-collapsed'),
      navOpen: wb.classList.contains('nav-open'),
      sidebarExpanded: document.getElementById('sidebar-toggle').getAttribute('aria-expanded'),
      sidebarLabel: document.getElementById('sidebar-toggle').getAttribute('aria-label'),
      navToggleExpanded: document.getElementById('nav-toggle').getAttribute('aria-expanded'),
      ledgerOpen: document.getElementById('ledger-nav').open,
      workspaceInert: !!document.getElementById('workspace').inert,
      bodyNavigationOpen: document.body.classList.contains('navigation-open'),
      focusedAct: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.act || null : null
    };
  });
  const clickSel = sel => page.evaluate(s => { const el = document.querySelector(s); if (!el) return 'missing'; el.click(); return 'clicked'; }, sel);
  const shell = [];
  const step = async (label, fn) => { const r = fn ? await fn() : null; await page.waitForTimeout(80); shell.push({ label, r, state: await shellState() }); };
  await step('desktop: initial');
  await step('desktop: sidebar-toggle (collapse)', () => clickSel('#sidebar-toggle'));
  await step('desktop: sidebar-toggle (expand)', () => clickSel('#sidebar-toggle'));
  await step('desktop: nav-toggle (no-op on desktop)', () => clickSel('#nav-toggle'));
  await page.setViewportSize({ width: 800, height: 900 });
  await step('mobile: initial');
  await step('mobile: nav-toggle (open)', () => clickSel('#nav-toggle'));
  await step('mobile: nav-close button', () => clickSel('#main-nav .mobile-nav-close'));
  await step('mobile: nav-toggle (open again)', () => clickSel('#nav-toggle'));
  await step('mobile: nav-close backdrop', () => clickSel('.nav-backdrop'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await step('desktop: restored');

  // Normalise run-specific values (HTML file path, random dataset UUIDs) so that
  // baseline and branch runs are comparable.
  const fileUrl = 'file://' + html, encUrl = encodeURI('file://' + html);
  const norm = v => typeof v !== 'string' ? v : v.split(encUrl).join('<HTML>').split(fileUrl).join('<HTML>')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<UUID>');
  for (const r of result.rows) {
    if (r.attrs) for (const k of Object.keys(r.attrs)) r.attrs[k] = norm(r.attrs[k]);
    for (const k of ['label', 'modalTitle', 'toast', 'err']) if (r[k] != null) r[k] = norm(r[k]);
  }
  const clicked = result.rows.filter(r => !r.skipped && !r.missing).length;
  const snap = { navs: result.navs, aborted: result.aborted, rows: result.rows, shell, _env: { dialogs, pageErrors } };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(snap, null, 2));
  await browser.close();
  const acts = [...new Set(result.rows.filter(r => r.act).map(r => r.act))].sort();
  console.log(`pages: ${result.navs.length} (${result.navs.join(', ')})`);
  console.log(`buttons: ${result.rows.length}, clicked: ${clicked}, skipped: ${result.rows.filter(r => r.skipped).length}, missing: ${result.rows.filter(r => r.missing).length}`);
  console.log(`distinct actions: ${acts.length} -> ${acts.join(', ')}`);
  console.log('shell steps:');
  for (const s of shell) console.log(`  ${s.label}: collapsed=${s.state.navCollapsed} open=${s.state.navOpen} sidebar=${s.state.sidebarExpanded} menu=${s.state.navToggleExpanded} ledger=${s.state.ledgerOpen} inert=${s.state.workspaceInert}${s.r === 'missing' ? ' (ELEMENT MISSING)' : ''}`);
  console.log(`dialogs dismissed: ${dialogs.length}, page errors: ${pageErrors.length}${result.aborted ? ', ABORTED: ' + result.aborted : ''}`);
  if (!clicked) { console.error('No buttons clicked; trace is meaningless.'); process.exit(1); }
  if (shell.some(s => s.r === 'missing')) { console.error('Shell button missing; shell trace is meaningless.'); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
