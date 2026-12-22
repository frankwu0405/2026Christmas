#!/usr/bin/env node
// Invite-card persistence gate (Frank 2026-12-22: schedule progress lost
// on refresh, only player position survived).
//
// Serves this worktree, loads the REAL street page in headless Chromium
// (CDP, no deps, same driver shape as tools/sliding_gate.mjs) and drives
// reload scenarios against the real invite.js + src saveState:
//   1. mode/done/pendingCheck saved in xt-invite-v1 AND mirrored inside
//      xt-state-v1 AND in the IndexedDB record, at the completion instant
//   2. crash timing: complete a stop, reload with no settle wait
//   3. xt-invite-v1 lost (unflushed write) -> mirror/IDB recovers + heals
//   4. both localStorage keys lost -> IndexedDB alone recovers schedule
//   5. extend + midnight + tutorial flags survive reload
//   6. grade answers resume mid-questions; entered score = graded, survives
//   7. stale tab (epoch moved by ?fresh elsewhere) cannot resurrect state
//   8. returning reload speaks no welcome quote
//   9. ?fresh clears schedule everywhere (LS + mirror + IDB epoch)
// Exit 0 = all pass. A FAIL is a finding; do not tune assertions to pass.
//
// Usage: node tools/invite_persist_gate.mjs [--root <worktree>] [--shipped]
// Default serves street/src.html + HDRI from index.html (source as authored);
// --shipped serves street/index.html exactly as Pages would.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const ROOT = opt('--root', join(dirname(fileURLToPath(import.meta.url)), '..'));
const SHIPPED = args.includes('--shipped');

async function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = join(process.env.HOME, '.cache/ms-playwright');
  for (const d of await readdir(base).catch(() => [])) {
    const p = join(base, d, 'chrome-headless-shell-linux64/chrome-headless-shell');
    if (existsSync(p)) return p;
  }
  throw new Error('no headless chromium under ~/.cache/ms-playwright (set CHROME=)');
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.mp3': 'audio/mpeg', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
async function serve() {
  const srv = createServer(async (req, res) => {
    try {
      const p = normalize(join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
      if (!p.startsWith(ROOT)) throw 0;
      let b = await readFile(p);
      if (!SHIPPED && req.url.includes('/street/index.html')) {
        const src = await readFile(join(ROOT, 'street/src.html'), 'utf8');
        const hdri = b.toString().match(/<script type="text\/plain" id="hdri">([^<]*)<\/script>/)[1];
        b = Buffer.from(src.replace('__HDRI__', hdri));
      }
      res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); res.end(b);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return srv;
}

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  [' + detail + ']' : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const srv = await serve();
const chrome = spawn(await chromePath(),
  ['--headless', '--disable-gpu-sandbox', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
   '--remote-debugging-port=0', '--window-size=390,844', 'about:blank'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
try {
  let wsUrl = null;
  await new Promise((res, rej) => { let buf = '';
    chrome.stderr.on('data', d => { buf += d; const m = buf.match(/ws:\/\/[^\s]+/); if (m) { wsUrl = m[0]; res(); } });
    setTimeout(() => rej(new Error('no devtools ws: ' + buf.slice(-300))), 20000); });
  const ws = new WebSocket(wsUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; pend.set(i, r);
    ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
  const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const ev = async expr => { const r = await S('Runtime.evaluate',
    { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
    return r.result?.result?.value; };
  const base = `http://127.0.0.1:${srv.address().port}/street/index.html`;
  async function load(url, label) {
    await S('Page.navigate', { url });
    for (let i = 0; i < 180; i++) { await sleep(1000);
      const ok = await ev('!!(window.__invite && window.__xtSave)').catch(() => false);
      if (ok) { await sleep(2500); return; } } // + IDB merge / boot settle
    throw new Error(label + ': invite/__xtSave never ready');
  }
  const state = async () => JSON.parse(await ev('JSON.stringify(__invite.state)'));
  const idbRec = async () => JSON.parse(await ev(`new Promise(res=>{try{
    const rq=indexedDB.open('xt-invite-v1',1);
    rq.onsuccess=()=>{const db=rq.result;const g=db.transaction('k','readonly').objectStore('k').get('state');
      g.onsuccess=()=>{db.close();res(JSON.stringify(g.result||null))};g.onerror=()=>res('null')};
    rq.onerror=()=>res('null')}catch(e){res('null')}})`));

  // 0. fresh device
  await load(base + '?fresh', 'fresh');
  let st = await state();
  check('?fresh starts blank', !st.mode && !st.handed && Object.keys(st.done || {}).length === 0, JSON.stringify(st).slice(0, 120));

  // 1. choose + complete first stop: all three stores written at the instant
  await ev(`__invite.setState({mode:'short',handed:true,tutorialDone:1,tutorialStep:0,moveTaught:1,welcomed:1}); __invite.done('plush'); 1`);
  await sleep(600); // IDB tx commit
  const ls1 = JSON.parse(await ev(`localStorage.getItem('xt-invite-v1')`));
  // mirror rides saveState, which is veil-gated during load: poll for the
  // first post-lift write (2 s interval) instead of assuming it landed
  let blob1 = null;
  for (let i = 0; i < 30; i++) { blob1 = JSON.parse(await ev(`localStorage.getItem('xt-state-v1')||'null'`));
    if (blob1 && blob1.invite && blob1.invite.done.plush === 1) break; await sleep(1000); }
  const rec1 = await idbRec();
  check('completion in xt-invite-v1', ls1.done.plush === 1 && ls1.mode === 'short' && ls1.pendingCheck === true, `rev=${ls1.rev}`);
  // pos is recorded only from free roam (pre-existing saveState rule), so at
  // spawn it may be absent; the mirror must be in the same blob either way
  check('completion mirrored in xt-state-v1', !!(blob1 && blob1.invite && blob1.invite.done.plush === 1 && blob1.invite.rev === ls1.rev), `mirrorRev=${blob1 && blob1.invite && blob1.invite.rev} pos=${blob1 && Array.isArray(blob1.pos) ? 'yes' : 'pre-free-roam'}`);
  check('completion in IndexedDB record', rec1 && rec1.state.done.plush === 1 && rec1.state.rev === ls1.rev, `idbRev=${rec1 && rec1.state.rev}`);

  // 2. crash timing: complete next stop, reload immediately, no settle
  await ev(`__invite.done('fashion'); 1`);
  await load(base, 'crash-reload');
  st = await state();
  check('crash-timing reload keeps mode+done+pendingCheck',
    st.mode === 'short' && st.done.plush === 1 && st.done.fashion === 1 && st.pendingCheck === true,
    JSON.stringify({ mode: st.mode, done: st.done, pendingCheck: st.pendingCheck, rev: st.rev }));
  const say = await ev(`(document.querySelector('#frank-say .line')||{}).textContent||''`);
  check('returning reload: no welcome quote', !/歡迎/.test(say), JSON.stringify(say));

  // 3. xt-invite-v1 write lost: mirror/IDB recovers and heals LS
  await ev(`localStorage.removeItem('xt-invite-v1'); 1`);
  await load(base, 'ls-loss');
  st = await state();
  const healed = JSON.parse(await ev(`localStorage.getItem('xt-invite-v1')||'null'`));
  check('xt-invite-v1 lost -> recovered + healed',
    st.done.fashion === 1 && healed && healed.done.fashion === 1, `rev=${st.rev} healedRev=${healed && healed.rev}`);

  // 4. both localStorage keys lost: IndexedDB alone recovers the schedule
  await ev(`localStorage.removeItem('xt-invite-v1'); localStorage.removeItem('xt-state-v1'); 1`);
  await load(base, 'idb-only');
  st = await state();
  check('both LS keys lost -> IDB recovers schedule',
    st.mode === 'short' && st.done.plush === 1 && st.done.fashion === 1, `rev=${st.rev}`);

  // 5. extend + midnight + tutorial flags
  await ev(`__invite.setState({extended:true,midnight:true,tutorialDone:1,tutorialStep:3}); 1`);
  await load(base, 'extend-midnight');
  st = await state();
  check('extend+midnight+tutorial survive reload',
    st.extended === true && st.midnight === true && st.tutorialDone === 1 && st.tutorialStep === 3,
    JSON.stringify({ extended: st.extended, midnight: st.midnight, tut: st.tutorialStep }));

  // 6. grade: answer one, reload, resume at Q2; enter score, reload, graded
  await ev(`__invite.setState({graded:false,gradeAnswers:[],gradeScore:null}); __invite.grade(); 1`);
  await sleep(400);
  await ev(`document.querySelector('#grade .gopt[data-a="1"]').click(); 1`);
  await sleep(600);
  await load(base, 'grade-mid');
  st = await state();
  check('grade answer persists', Array.isArray(st.gradeAnswers) && st.gradeAnswers.length === 1, JSON.stringify(st.gradeAnswers));
  await ev(`__invite.grade(); 1`); await sleep(400);
  const q2 = await ev(`(document.querySelector('#grade .q')||{}).textContent||''`);
  check('grade resumes at Q2 (no re-ask)', q2 === '想買的都有幫你買嗎?', q2);
  for (let i = 0; i < 5; i++) {
    const hasScore = await ev(`!!document.querySelector('#g-score')`);
    if (hasScore) break;
    await ev(`document.querySelector('#grade .gopt[data-a="1"]').click(); 1`);
    for (let j = 0; j < 20; j++) { await sleep(500);
      if (await ev(`!!document.querySelector('#g-score') || !!document.querySelector('#grade .gopt[data-a="1"]:not([disabled])')`)) break; }
  }
  await ev(`document.querySelector('#g-score').value='95'; document.querySelector('#g-submit').click(); 1`);
  await sleep(600);
  st = await state();
  check('entered score = graded immediately', st.graded === true && st.gradeScore === 95, `score=${st.gradeScore}`);
  await load(base, 'grade-done');
  st = await state();
  check('grade survives reload', st.graded === true && st.gradeScore === 95 && st.gradeAnswers.length === 4,
    JSON.stringify({ graded: st.graded, score: st.gradeScore, answers: st.gradeAnswers }));

  // 7. stale tab: epoch moved elsewhere, saves must not resurrect/clobber
  const revBefore = st.rev;
  await ev(`localStorage.setItem('xt-fresh-epoch','stale-test-epoch'); __invite.done('sushi'); 1`);
  await sleep(600);
  const lsStale = JSON.parse(await ev(`localStorage.getItem('xt-invite-v1')||'null'`));
  check('stale tab cannot write schedule', lsStale && lsStale.rev === revBefore && !lsStale.done.sushi,
    `rev ${revBefore}->${lsStale && lsStale.rev}`);

  // 8. ?fresh clears everywhere again (incl. IDB epoch invalidation)
  await load(base + '?fresh', 'fresh-again');
  st = await state();
  const recF = await idbRec();
  check('?fresh clears schedule (state blank, IDB record gone/stale-epoch)',
    !st.mode && !st.handed && Object.keys(st.done || {}).length === 0 &&
    (!recF || recF.epoch !== await ev(`window.__xtFreshEpoch||''`)),
    JSON.stringify({ mode: st.mode, handed: st.handed, idb: !!recF }));

  ws.close();
} finally { chrome.kill('SIGKILL'); srv.close(); }

const failed = results.filter(r => !r.ok);
console.log(failed.length ? `INVITE PERSIST GATE FAIL (${failed.length}/${results.length})`
  : `INVITE PERSIST GATE PASS (${results.length}/${results.length})`);
process.exit(failed.length ? 1 : 0);
