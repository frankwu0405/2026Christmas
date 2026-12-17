# texel -> 3D map for a dumped mesh: which triangle covers each texel, its bind-pose 3D position and dominant joint
import numpy as np, json, sys
from PIL import Image, ImageDraw
def load(base):
    P = np.fromfile(base + '.pos', np.float32).reshape(-1, 3); UV = np.fromfile(base + '.uv', np.float32).reshape(-1, 2)
    I = np.fromfile(base + '.idx', np.uint32).reshape(-1, 3); D = np.fromfile(base + '.dom', np.uint8); meta = json.load(open(base + '.json'))
    return P, UV, I, D, meta
def build(base, N=2048):
    P, UV, I, D, meta = load(base)
    im = Image.new('I', (N, N), -1); dr = ImageDraw.Draw(im)
    px = UV * N - .5
    for t, (a, b, c) in enumerate(I):
        dr.polygon([tuple(px[a]), tuple(px[b]), tuple(px[c])], fill=t, outline=t)
    T = np.array(im, np.int64)
    ys, xs = np.nonzero(T >= 0); tt = T[ys, xs]; tri = I[tt]
    a, b, c = px[tri[:, 0]], px[tri[:, 1]], px[tri[:, 2]]; p = np.stack([xs, ys], 1).astype(np.float64)
    v0, v1, v2 = b - a, c - a, p - a; d00 = (v0 * v0).sum(1); d01 = (v0 * v1).sum(1); d11 = (v1 * v1).sum(1); d20 = (v2 * v0).sum(1); d21 = (v2 * v1).sum(1)
    den = d00 * d11 - d01 * d01; den[den == 0] = 1e-12
    w1 = (d11 * d20 - d01 * d21) / den; w2 = (d00 * d21 - d01 * d20) / den; w0 = 1 - w1 - w2
    W = np.clip(np.stack([w0, w1, w2], 1), 0, 1); W /= W.sum(1, keepdims=True)
    pos = (P[tri] * W[:, :, None]).sum(1)
    POS = np.full((N, N, 3), np.nan, np.float32); POS[ys, xs] = pos
    DOM = np.full((N, N), 255, np.uint8); DOM[ys, xs] = D[tri[np.arange(len(tt)), W.argmax(1)]]
    np.savez_compressed(base + '_map.npz', T=T.astype(np.int32), POS=POS, DOM=DOM)
    return T, POS, DOM, meta
if __name__ == '__main__':
    for b in sys.argv[1:]:
        T, POS, DOM, meta = build(b); print(b, (T >= 0).mean().round(3), 'covered', meta['names'])
