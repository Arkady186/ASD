import bpy, json, math, os, sys, time
from mathutils import Vector, Matrix, Euler

BL = '/home/claude/bl'
def conv(p): return Vector((p[0], -p[2], p[1]))   # three (Y up) -> Blender (Z up)

def bsdf(m):
    if not m.node_tree: return None
    return m.node_tree.nodes.get('Principled BSDF')

def clear_nodes(m):
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    return nt

def make_emission(m, rgb, strength):
    nt = clear_nodes(m)
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*rgb, 1); e.inputs['Strength'].default_value = strength
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs['Surface'])

def make_glass(m, tint=(0.95, 0.98, 0.97)):
    nt = clear_nodes(m)
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); tr.inputs['Color'].default_value = (*tint, 1)
    gl = nt.nodes.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = 0.0
    fr = nt.nodes.new('ShaderNodeFresnel'); fr.inputs['IOR'].default_value = 1.5
    mx = nt.nodes.new('ShaderNodeMixShader'); nt.links.new(fr.outputs[0], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(gl.outputs[0], mx.inputs[2])
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(mx.outputs[0], o.inputs['Surface'])

def alpha_of(m):
    b = bsdf(m)
    if not b: return 1.0
    a = b.inputs['Alpha']
    return 1.0 if a.is_linked else a.default_value

def set_in(b, name, val):
    if name in b.inputs: b.inputs[name].default_value = val
