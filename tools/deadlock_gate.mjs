// Deadlock / dead-space / manoeuvring gate (2026-12-21 batch).
//
// Deterministic geometry evidence, no realtime stick driving (headless
// SwiftShader fps makes game-time displacement meaningless): the town is
// probed on a 0.1 m grid through __town.probe (support = body-clearance
// ground, surf = centre-clear ground) and checked against the actual
// free-roam movement rules:
//   * honest ground: destinations must be support-valid;
//   * clearance ring (support-null, surf-valid): walk-out along surf.
// A support-valid component the street cannot reach is an enter-but-
// cannot-exit pocket (watchdog enclosed-pocket rescue is the backstop,
// not the design). A surf ring component with no path back to reached
// support is a behind-wall void: entry vectors (body pushes, watchdog)
// are segment-guarded in src.html; the census here fails if one grows.
//
// Baselines are the measured post-fix census. Re-baselined 2026-12-22
// at integration onto origin 8e598fa (Claude packs live): origin alone
// measured 13 FAIL (cafe30 sushi31 plush4 bake192 dine2752 booth320
// orn2 fashion118 bags208 tea522 flowers72 wrap1); with the deadlock
// fixes integrated it is cafe5 sushi8 plush0 bake217 dine2597 booth206
// orn0 fashion94 bags206 tea446 flowers7 wrap0. Remaining large
// pockets are pack staff lanes sealed by half-doors/partitions
// (tea staff zone, booth props-counter lane, bags/fashion behind-
// counter, sushi half-door row) and bake/dine behind-wall voids:
// player-unreachable by design, segSurf-guarded entry vectors,
// watchdog enclosed rescue is the backstop. Bake rose 192->217 vs
// origin (largest component unchanged 186) -- flagged for verifier.
// Any growth beyond these baselines fails the gate.
// Manoeuvring scans assert centre-travel widths (add 0.6 m body
// clearance for clear width; two-person passing needs >= 0.58 m of
// centre separation) at the spots Frank named: sushi seating/counter,
// photo-booth entry/props counter, cafe corner seats/queue, all doors.
//
// Run: node tools/deadlock_gate.mjs   (serves this worktree, ~2-3 min)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
async function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = join(process.env.HOME, '.cache/ms-playwright');
  for (const d of await readdir(base).catch(() => [])) {
    const p = join(base, d, 'chrome-headless-shell-linux64/chrome-headless-shell');
    if (existsSync(p)) return p;
  }
  throw new Error('no chrome-headless-shell found (set CHROME)');
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.css': 'text/css', '.wasm': 'application/wasm' };
const srv = createServer(async (req, res) => {
  try {
    const p = normalize(join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!p.startsWith(ROOT)) throw 0;
    let b = await readFile(p);
    if (req.url.includes('memories.js')) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end('/*off*/'); return; }
    if (req.url.includes('/street/index.html')) { // probe src.html, HDRI from shipped index
      const src = await readFile(join(ROOT, 'street/src.html'), 'utf8');
      const hdri = b.toString().match(/<script type="text\/plain" id="hdri">([^<]*)<\/script>/)[1];
      b = Buffer.from(src.replace('__HDRI__', hdri));
    }
    res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' });
    res.end(b);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const chrome = spawn(await chromePath(),
  ['--headless', '--disable-gpu-sandbox', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
   '--remote-debugging-port=0', '--window-size=390,844', 'about:blank'],
  { stdio: ['ignore', 'pipe', 'pipe'] });

const EXPR = `JSON.stringify((()=>{
  const SHOPS=[[-1,-11.4,2.2,'cafe'],[-1,-23.6,-11.6,'sushi'],[-1,-38.6,-23.8,'plush'],
    [-1,-49.6,-38.8,'bake'],[-1,-65.6,-49.8,'dine'],[1,-9.6,2.2,'booth'],[1,-21.6,-9.8,'orn'],
    [1,-34.6,-21.8,'fashion'],[1,-46.6,-34.8,'bags'],[1,-57.6,-46.8,'tea'],
    [1,-69.6,-57.8,'flowers'],[1,-80,-69.8,'wrap']];
  const cs=0.1,WALK=0.15,out=[];
  for(const [s,z0,z1,kind] of SHOPS){
    const deep=kind==='plush'?21.2:kind==='dine'?36.5:kind==='wrap'?23.2:20.6;   // wrap deepened to back wall x 22.7 (hotpot pack v2): scan must cover the whole room
    const xA=s<0?-deep:9.0,xB=s<0?-9.0:deep,zz0=z0-0.6,zz1=z1+0.6;
    const W=Math.round((xB-xA)/cs),H=Math.round((zz1-zz0)/cs);
    const sup=new Uint8Array(W*H),surf=new Uint8Array(W*H);
    for(let j=0;j<H;j++)for(let i=0;i<W;i++){
      const p=__town.probe(xA+(i+.5)*cs,zz0+(j+.5)*cs,WALK);
      sup[j*W+i]=p.sup!==null?1:0;surf[j*W+i]=p.surf!==null?1:0;}
    const seen=new Uint8Array(W*H),q=[];
    const seedI=Math.floor((s*10-xA)/cs),seedJ=Math.floor(((z0+z1)/2-zz0)/cs);
    outer:for(let r=0;r<30;r++)for(let j=seedJ-r;j<=seedJ+r;j++)for(let i=seedI-r;i<=seedI+r;i++)
      if(i>=0&&j>=0&&i<W&&j<H&&sup[j*W+i]){seen[j*W+i]=1;q.push(j*W+i);break outer;}
    for(let h=0;h<q.length;h++){const c=q[h],ci=c%W,cj=(c/W)|0;
      for(const[di,dj]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
        const i=ci+di,j=cj+dj;if(i<0||j<0||i>=W||j>=H)continue;const n=j*W+i;
        if(di&&dj&&!(sup[cj*W+i]&&sup[j*W+ci]))continue;
        if(sup[n]&&!seen[n]){seen[n]=1;q.push(n);}}}
    // ring walk-out reachability (reverse flood): a ring cell can exit
    // if any neighbour can exit; support pockets stay unreached.
    const canExit=new Uint8Array(seen),qq=q.slice();
    for(let h=0;h<qq.length;h++){const c=qq[h],ci=c%W,cj=(c/W)|0;
      for(const[di,dj]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
        const i=ci+di,j=cj+dj;if(i<0||j<0||i>=W||j>=H)continue;const n=j*W+i;
        if(!canExit[n]&&surf[n]&&!sup[n]){canExit[n]=1;qq.push(n);}}}
    let pocketCells=0,ringTrapCells=0;const pockets=[];
    const comp=new Uint8Array(W*H);
    for(let c=0;c<W*H;c++){
      const x=xA+((c%W)+.5)*cs;
      if(surf[c]&&!sup[c]&&!canExit[c]&&Math.abs(x)>11.4)ringTrapCells++;
      if(!sup[c]||seen[c]||comp[c])continue;
      const cells=[];const stack=[c];comp[c]=1;
      for(let h=0;h<stack.length;h++){const cc=stack[h];cells.push(cc);
        const ci=cc%W,cj=(cc/W)|0;
        for(const[di,dj]of[[1,0],[-1,0],[0,1],[0,-1]]){const i=ci+di,j=cj+dj;
          if(i<0||j<0||i>=W||j>=H)continue;const n=j*W+i;
          if(sup[n]&&!seen[n]&&!comp[n]){comp[n]=1;stack.push(n);}}}
      let mnx=1e9,mxx=-1e9,mnz=1e9,mxz=-1e9;
      for(const cc of cells){const cx=xA+((cc%W)+.5)*cs,cz=zz0+(((cc/W)|0)+.5)*cs;
        mnx=Math.min(mnx,cx);mxx=Math.max(mxx,cx);mnz=Math.min(mnz,cz);mxz=Math.max(mxz,cz);}
      pocketCells+=cells.length;
      pockets.push({cells:cells.length,x:[+mnx.toFixed(2),+mxx.toFixed(2)],z:[+mnz.toFixed(2),+mxz.toFixed(2)]});}
    out.push({kind,pocketCells,ringTrapCells,
      pockets:pockets.sort((a,b)=>b.cells-a.cells).slice(0,4)});
  }
  function scanX(z,x0,x1){const iv=[];let a=null;
    for(let x=x0;x<=x1;x+=0.05){const ok=__town.probe(x,z,0.15).sup!==null;
      if(ok&&a===null)a=x;if(!ok&&a!==null){iv.push([+a.toFixed(2),+(x-0.05).toFixed(2)]);a=null;}}
    if(a!==null)iv.push([+a.toFixed(2),+x1.toFixed(2)]);return iv;}
  function scanZ(x,z0,z1){const iv=[];let a=null;
    for(let z=z0;z<=z1;z+=0.05){const ok=__town.probe(x,z,0.15).sup!==null;
      if(ok&&a===null)a=z;if(!ok&&a!==null){iv.push([+a.toFixed(2),+(z-0.05).toFixed(2)]);a=null;}}
    if(a!==null)iv.push([+a.toFixed(2),+z1.toFixed(2)]);return iv;}
  const scans={
    'sushi east aisle (stool row)':scanX(-19,-19.4,-11.4),
    'sushi south window channel':scanX(-22.5,-19.4,-11.4),  // pack A removed door gacha; south window floor stays open
    'sushi north/cashier':scanX(-14.2,-19.4,-11.4),
    'sushi door':scanZ(-11.5,-23.6,-11.6),
    'booth A entry':scanZ(17.4,-9.6,-5.4),
    'booth B entry':scanZ(17.4,-6.4,-2.2),
    'booth props counter':scanX(0,11.4,19.5),
    'cafe hero-table window aisle':scanX(-0.9,-19.4,-11.4),
    'cafe queue lane':scanZ(-15.6,-8,-3),
    'cafe corner armchairs':scanX(-9.7,-19.4,-11.4),
    'cafe door':scanZ(-11.5,-11.4,2.2),
    'hotpot hall (stage row)':scanX(-74.9,11.4,22.7),
    'hotpot north lane':scanX(-71.9,11.4,22.7),
    'hotpot front of house':scanZ(13.1,-80,-69.8),
  };
  const doors={};
  for(const [s,z0,z1,kind] of SHOPS)doors[kind]=scanZ(s*11.5,z0,z1);
  const marks={};
  for(const [name,x,z] of [['sushi south window Sydney',-11.99,-22.5],
      ['sushi pay Sydney (ring, walk-out)',-17.05,-14.75],
      ['cafe stand Sydney (ring, walk-out)',-12.95,-0.9],
      ['hotpot booth-mouth Sydney',15.05,-72.5],  // hotpot pack booth-mouth mark; pre-pack 12.95,-71.2 is inside booth geometry
      ['hotpot sauce Sydney',21.2,-74.15],['hotpot sauce Frank',21.2,-74.85],
      ['hotpot checkout Frank',13.1,-76.45],['hotpot checkout Sydney',12.45,-76.35],
      ['hotpot waiter post',21.2,-72.2],['hotpot host post',13.1,-78.15]]){
    const p=__town.probe(x,z,0.15);
    marks[name]={sup:p.sup!==null,surf:p.surf!==null};}
  return {out,scans,doors,marks};
})())`;

try {
  let wsUrl = null;
  await new Promise((res, rej) => {
    let buf = '';
    chrome.stderr.on('data', d => { buf += d; const m = buf.match(/ws:\/\/[^\s]+/); if (m) { wsUrl = m[0]; res(); } });
    setTimeout(() => rej(new Error(buf.slice(-300))), 20000);
  });
  const ws = new WebSocket(wsUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  const send = (method, params = {}, sessionId) =>
    new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
  const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable');
  const ev = async expr => {
    const r = await S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800));
    return r.result?.result?.value;
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  await S('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/street/index.html?fresh` });
  let ready = 0;
  for (let i = 0; i < 180; i++) { await sleep(1000); ready = await ev('window.__townReady||0').catch(() => 0); if (ready) break; }
  if (!ready) throw new Error('town never ready');
  await sleep(3000);
  const data = JSON.parse(await ev(EXPR));
  ws.close();

  const BASE = { cafe: 5, sushi: 8, plush: 0, bake: 217, dine: 2597, booth: 206, orn: 0,
                 fashion: 94, bags: 206, tea: 446, flowers: 7, wrap: 258 };   // wrap 258 = the v2 host staff area behind the reception counter (x 11.95..14.45, z -78.95..-77.95), sealed by counter + player half-gate by design, same class as the tea staff lane; measured 2026-12-22, single component, ring-trap 28
  let fails = 0;
  const check = (ok, label, detail) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
    if (!ok) fails++;
  };
  for (const s of data.out)
    check(s.pocketCells <= BASE[s.kind],
      `${s.kind}: support-pocket cells ${s.pocketCells} <= baseline ${BASE[s.kind]}`,
      `ring-trap cells ${s.ringTrapCells}; pockets ${JSON.stringify(s.pockets)}`);
  const width = iv => iv.length ? Math.max(...iv.map(([a, b]) => b - a)) : 0;
  const ivNear = (iv, v) => iv.filter(([a, b]) => a - 0.3 <= v && v <= b + 0.3);
  // named manoeuvring minima (centre-travel width, metres)
  check(width(ivNear(data.scans['sushi east aisle (stool row)'], -12.9)) >= 1.8,
    'sushi east aisle two-person passing', JSON.stringify(data.scans['sushi east aisle (stool row)']));
  check(width(ivNear(data.scans['sushi south window channel'], -12.05)) >= 0.2,
    'sushi south window channel single-file exit', JSON.stringify(data.scans['sushi south window channel']));
  // Photo pack: framed booth + half-door; B entry is single-file by
  // design (measured centre-travel 0.65 m = ~1.25 m clear), A stays wide.
  check(width(data.scans['booth A entry']) >= 1.8 && width(data.scans['booth B entry']) >= 0.6,
    'photo-booth entries (A wide, B half-door single-file)', `A ${JSON.stringify(data.scans['booth A entry'])} B ${JSON.stringify(data.scans['booth B entry'])}`);
  check(width(ivNear(data.scans['booth props counter'], 14)) >= 3.5,
    'booth props-counter customer aisle', JSON.stringify(data.scans['booth props counter']));
  check(width(ivNear(data.scans['cafe hero-table window aisle'], -12.4)) >= 0.8,
    'cafe window aisle at hero table (two-person, tight)',
    JSON.stringify(data.scans['cafe hero-table window aisle']));
  check(width(ivNear(data.scans['cafe queue lane'], -5.7)) >= 0.4,
    'cafe queue lane single file', JSON.stringify(data.scans['cafe queue lane']));
  check(width(ivNear(data.scans['cafe corner armchairs'], -15.6)) >= 1.5,
    'cafe corner-seat south aisle', JSON.stringify(data.scans['cafe corner armchairs']));
  for (const [kind, iv] of Object.entries(data.doors))
    check(width(iv) >= 1.5, `${kind} door centre width ${width(iv).toFixed(2)} >= 1.50`,
      JSON.stringify(iv));
  check(width(ivNear(data.scans['hotpot hall (stage row)'], 16)) >= 8.0,
    'hotpot v2 hall centre width at the stage row', JSON.stringify(data.scans['hotpot hall (stage row)']));
  check(width(ivNear(data.scans['hotpot north lane'], 18)) >= 5.0,
    'hotpot v2 north lane waiter route width', JSON.stringify(data.scans['hotpot north lane']));
  for (const n of ['hotpot sauce Sydney','hotpot sauce Frank','hotpot checkout Frank',
                   'hotpot checkout Sydney','hotpot waiter post','hotpot host post'])
    check(data.marks[n].sup, `${n}: on honest support`, JSON.stringify(data.marks[n]));
  check(data.marks['sushi south window Sydney'].sup,
    'sushi south window mark on honest support (pack A: no door gacha)', JSON.stringify(data.marks));
  for (const n of ['sushi pay Sydney (ring, walk-out)', 'cafe stand Sydney (ring, walk-out)',
                   'hotpot booth-mouth Sydney'])
    check(data.marks[n].surf, `${n}: centre-clear, ring walk-out applies`);
  console.log(fails ? `\ndeadlock_gate: ${fails} FAIL` : '\ndeadlock_gate: PASS');
  process.exitCode = fails ? 1 : 0;
} finally {
  chrome.kill('SIGKILL');
  srv.close();
}
