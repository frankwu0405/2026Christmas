// Fix a hand-transplant character.
// usage: node build2.mjs in.glb out.glb [--hand r,g,b] [--tex image] [--cuff dir] [--cuffcol r,g,b]   (colours sRGB 0-255)
//  --hand    HandSkin base colour
//  --tex     replace the body texture image
//  --cuff    replace CuffL/CuffR positions+normals with dir/Cuff{L,R}.spos/.snrm (smoothed)
//  --nocuff 1  remove the CuffL/CuffR tubes
//  --hshift d  slide each hand d metres up its forearm so the wrist tucks into the sleeve
//  --cuffcol cuffs get a copy of the body material (same roughness/specular) with this flat colour
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'; import fs from 'fs';
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [,, src, dst, ...a] = process.argv; const opt = {}; for (let i = 0; i < a.length; i += 2) opt[a[i].slice(2)] = a[i + 1];
const doc = await io.read(src); const root = doc.getRoot();
const lin = c => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
const col = s => s.split(',').map(Number).map(lin);
if (opt.hand) { const c = col(opt.hand); for (const m of root.listMaterials()) if (m.getName() === 'HandSkin') m.setBaseColorFactor([...c, 1]); }
if (opt.tex) { const img = fs.readFileSync(opt.tex), mime = opt.tex.endsWith('.png') ? 'image/png' : 'image/jpeg';
  for (const m of root.listMaterials()) { const t = m.getBaseColorTexture(); if (t) t.setImage(img).setMimeType(mime); } }
const cuffs = root.listMeshes().filter(m => /^Cuff[LR]$/.test(m.getName()));
if (opt.cuff) for (const me of cuffs) { const p = me.listPrimitives()[0], s = me.getName().slice(4);
  const P = new Float32Array(fs.readFileSync(`${opt.cuff}/Cuff${s}.spos`).buffer.slice(0)), N = new Float32Array(fs.readFileSync(`${opt.cuff}/Cuff${s}.snrm`).buffer.slice(0));
  const pa = p.getAttribute('POSITION'); if (pa.getCount() * 3 !== P.length) throw new Error('vertex count mismatch');
  const np = doc.createAccessor().setType('VEC3').setArray(P).setBuffer(pa.getBuffer()); p.setAttribute('POSITION', np);
  const nn = doc.createAccessor().setType('VEC3').setArray(N).setBuffer(pa.getBuffer()); p.setAttribute('NORMAL', nn); }
if (opt.cuffcol) { const body = root.listMaterials().find(m => m.getBaseColorTexture()); const m = body.clone().setName('SleeveFleece');
  m.setBaseColorTexture(null).setBaseColorFactor([...col(opt.cuffcol), 1]);
  for (const me of cuffs) me.listPrimitives()[0].setMaterial(m);
  for (const old of root.listMaterials()) if (old.getName() === 'CuffRibbed' && !old.listParents().some(p => p.propertyType === 'Primitive')) old.dispose(); }
if (opt.nocuff) { for (const n of root.listNodes()) if (n.getMesh() && /^Cuff[LR]$/.test(n.getMesh().getName())) { const me = n.getMesh(); n.setMesh(null); me.dispose(); n.dispose(); }
  for (const m of root.listMaterials()) if (m.getName() === 'CuffRibbed') m.dispose(); }
if (opt.hshift) { const d = +opt.hshift; const J = Object.fromEntries(root.listNodes().map(n => [n.getName(), n]));
  for (const me of root.listMeshes()) { const mm = /^Hand([LR])$/.exec(me.getName()); if (!mm) continue;
    const f = J['forearm.' + mm[1]].getWorldTranslation(), h = J['hand.' + mm[1]].getWorldTranslation();
    let v = [h[0] - f[0], h[1] - f[1], h[2] - f[2]]; const L = Math.hypot(...v); v = v.map(x => -x / L * d);
    const pa = me.listPrimitives()[0].getAttribute('POSITION'); const P = Float32Array.from(pa.getArray()); for (let i = 0; i < P.length; i += 3) { P[i] += v[0]; P[i + 1] += v[1]; P[i + 2] += v[2]; }
    me.listPrimitives()[0].setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(P).setBuffer(pa.getBuffer()));
    console.log(me.getName(), 'moved', v.map(x => x.toFixed(4)).join(',')); } }
await io.write(dst, doc); console.log('wrote', dst, fs.statSync(dst).size);
