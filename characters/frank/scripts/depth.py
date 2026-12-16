import bpy, sys
bpy.ops.wm.open_mainfile(filepath=sys.argv[-1])
m=bpy.data.objects['Hi'].data
for z0 in [0.40,0.45,0.50,0.55,0.60]:
    row=[]
    for xi in range(-14,15,2):
        x0=xi/200
        ys=[v.co.y for v in m.vertices if abs(v.co.z-z0)<0.003 and abs(v.co.x-x0)<0.003 and v.co.y<0]
        row.append(f'{min(ys):.3f}' if ys else '  -  ')
    print(z0,' '.join(row))
print('x:',' '.join(f'{xi/200:+.3f}' for xi in range(-14,15,2)))
