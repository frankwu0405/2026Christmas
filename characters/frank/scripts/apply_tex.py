import bpy, sys
inb,tex,outb=sys.argv[-3],sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=inb)
o=bpy.data.objects['Frank']; m=o.data
for a in [a for a in m.color_attributes]: m.color_attributes.remove(a)
mat=bpy.data.materials.new('Frank'); mat.use_nodes=True; nt=mat.node_tree
bs=nt.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value=0.85
if 'Specular IOR Level' in bs.inputs: bs.inputs['Specular IOR Level'].default_value=0.2
img=bpy.data.images.load(tex); img.pack()
tx=nt.nodes.new('ShaderNodeTexImage'); tx.image=img; nt.links.new(tx.outputs[0],bs.inputs['Base Color']); nt.nodes.active=tx
m.materials.clear(); m.materials.append(mat)
bpy.data.objects['Rig'].data.pose_position='POSE'
bpy.ops.wm.save_as_mainfile(filepath=outb)
