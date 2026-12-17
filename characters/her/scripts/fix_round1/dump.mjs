// dump the textured body mesh (bind pose) to raw arrays for texel-space work in python
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import fs from 'fs';
import { MeshoptDecoder } from 'meshoptimizer'; await MeshoptDecoder.ready;
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(process.argv[2]); const out = process.argv[3];
const names = doc.getRoot().listSkins()[0].listJoints().map(j => j.getName());
for (const me of doc.getRoot().listMeshes()) for (const p of me.listPrimitives()) { if (!p.getAttribute('TEXCOORD_0')) continue;
  const node = doc.getRoot().listNodes().find(n => n.getMesh() === me); const M = node.getWorldMatrix();
  const P = Float32Array.from(p.getAttribute('POSITION').getArray()); for (let i = 0; i < P.length; i += 3) { const [x,y,z] = [P[i],P[i+1],P[i+2]]; P[i] = M[0]*x+M[4]*y+M[8]*z+M[12]; P[i+1] = M[1]*x+M[5]*y+M[9]*z+M[13]; P[i+2] = M[2]*x+M[6]*y+M[10]*z+M[14]; }
  const J = p.getAttribute('JOINTS_0').getArray(), W = p.getAttribute('WEIGHTS_0').getArray();
  const dom = new Uint8Array(P.length / 3); for (let v = 0; v < dom.length; v++) { let b = 0; for (let k = 1; k < 4; k++) if (W[v*4+k] > W[v*4+b]) b = k; dom[v] = J[v*4+b]; }
  fs.writeFileSync(out + '.pos', Buffer.from(P.buffer)); fs.writeFileSync(out + '.uv', Buffer.from(Float32Array.from(p.getAttribute('TEXCOORD_0').getArray()).buffer));
  fs.writeFileSync(out + '.idx', Buffer.from(Uint32Array.from(p.getIndices().getArray()).buffer)); fs.writeFileSync(out + '.dom', Buffer.from(dom.buffer));
  fs.writeFileSync(out + '.json', JSON.stringify({ names, mesh: me.getName() })); console.log(me.getName(), P.length / 3, 'verts');
}
