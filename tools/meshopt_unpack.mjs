#!/usr/bin/env node
// Unpack a shipped EXT_meshopt_compression GLB to a plain GLB, using the
// exact decoder the phone loads (street/lib/addons/libs/meshopt_decoder).
// This is what lets tools/audit_arms.py audit the *shipped* bytes
// (street/chars/*.glb, street/chars/crowd/*.glb) instead of only the
// uncompressed source models in outfits/modeled/.
//
// Usage: node tools/meshopt_unpack.mjs <in.glb> <out.glb>
//        node tools/meshopt_unpack.mjs --check <in.glb>   (print extensions)
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptDecoder } from '../street/lib/addons/libs/meshopt_decoder.module.js';

const args = process.argv.slice(2);
const checkOnly = args[0] === '--check';
const [inPath, outPath] = checkOnly ? [args[1], null] : args;
if (!inPath || (!checkOnly && !outPath)) {
  console.error('usage: meshopt_unpack.mjs [--check] <in.glb> [out.glb]');
  process.exit(2);
}

const data = readFileSync(inPath);
if (data.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${inPath}: not a GLB`);
const jsonLen = data.readUInt32LE(12);
const json = JSON.parse(data.toString('utf8', 20, 20 + jsonLen));
let bin = Buffer.alloc(0);
const binOff = 20 + jsonLen;
if (binOff + 8 <= data.length) {
  const binLen = data.readUInt32LE(binOff);
  bin = data.subarray(binOff + 8, binOff + 8 + binLen);
}

const exts = json.extensionsUsed || [];
if (checkOnly) {
  console.log(JSON.stringify({ file: inPath, extensionsUsed: exts,
    extensionsRequired: json.extensionsRequired || [],
    meshopt: exts.includes('EXT_meshopt_compression') }));
  process.exit(0);
}
if (!exts.includes('EXT_meshopt_compression')) {
  writeFileSync(outPath, data); // already plain; copy through unchanged
  console.log(`${inPath}: no EXT_meshopt_compression, copied unchanged`);
  process.exit(0);
}

await MeshoptDecoder.ready;
// Rebuild one plain buffer: every bufferView copied (decoded if meshopt),
// 4-byte aligned, views remapped to buffer 0. Accessors keep their
// in-view byteOffset, so no accessor rewriting is needed.
const chunks = [];
let offset = 0;
const push = (buf) => {
  const pad = (4 - (offset % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
  const at = offset;
  chunks.push(Buffer.from(buf)); offset += buf.length;
  return at;
};
let decoded = 0;
for (const view of json.bufferViews || []) {
  const ext = view.extensions?.EXT_meshopt_compression;
  let bytes;
  if (ext) {
    // The compressed payload lives in the GLB binary chunk (buffer 0 in
    // gltfpack output; the fallback buffer is virtual and never stored).
    const src = new Uint8Array(bin.subarray(ext.byteOffset || 0,
      (ext.byteOffset || 0) + ext.byteLength));
    const target = new Uint8Array(ext.count * ext.byteStride);
    MeshoptDecoder.decodeGltfBuffer(target, ext.count, ext.byteStride,
      src, ext.mode, ext.filter);
    bytes = target;
    decoded++;
    delete view.extensions.EXT_meshopt_compression;
    if (!Object.keys(view.extensions).length) delete view.extensions;
  } else {
    bytes = bin.subarray(view.byteOffset || 0,
      (view.byteOffset || 0) + view.byteLength);
  }
  view.buffer = 0;
  view.byteOffset = push(bytes);
  view.byteLength = bytes.length;
}
json.buffers = [{ byteLength: offset }];
for (const key of ['extensionsUsed', 'extensionsRequired']) {
  if (json[key]) {
    json[key] = json[key].filter(e => e !== 'EXT_meshopt_compression');
    if (!json[key].length) delete json[key];
  }
}
let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
if (jsonPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
const binBuf = Buffer.concat(chunks);
const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
const out = Buffer.alloc(total);
out.write('glTF', 0, 'ascii');
out.writeUInt32LE(2, 4);
out.writeUInt32LE(total, 8);
out.writeUInt32LE(jsonBuf.length, 12);
out.writeUInt32LE(0x4e4f534a, 16); // JSON
jsonBuf.copy(out, 20);
const bo = 20 + jsonBuf.length;
out.writeUInt32LE(binBuf.length, bo);
out.writeUInt32LE(0x004e4942, bo + 4); // BIN\0
binBuf.copy(out, bo + 8);
writeFileSync(outPath, out);
console.log(`${inPath}: decoded ${decoded} meshopt bufferViews -> ${outPath} (${out.length} bytes)`);
