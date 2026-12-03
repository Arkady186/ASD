from common import *
import bmesh

CFG = dict(spot_w=12.0, emit_k=7.0, sun_strength=18.0, sky_strength=0.9, hdr='pedestrian_overpass_1k.hdr', hdr_rot=0.0, lamp_scale=1.0, hdr_strength=4.0)

def import_scene(glb):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)

def fix_materials(cfg):
    bpy.context.view_layer.update()   # иначе matrix_world у вложенных объектов ещё единичная
    spots = []
    hide = []
    for m in bpy.data.materials:
        b = bsdf(m)
        if m.name.startswith('EMIT|'):
            _, r, g, bl, _n = m.name.split('|'); r, g, bl = float(r), float(g), float(bl); k = max(r, g, bl, 1e-6)
            if k >= 1.0:
                make_emission(m, (r / k, g / k, bl / k), cfg['emit_k'] * k * (0.45 if k >= 3.9 else 1.0))
                if k >= 3.9:   # шарик подвеса: в отражениях на глянце гасим, чтобы не было «дисков»
                    nt = m.node_tree; em = next(n for n in nt.nodes if n.type == 'EMISSION'); lp = nt.nodes.new('ShaderNodeLightPath'); mt = nt.nodes.new('ShaderNodeMath'); mt.operation = 'MULTIPLY_ADD'
                    mt.inputs[1].default_value = -0.8; mt.inputs[2].default_value = 1.0; nt.links.new(lp.outputs['Is Glossy Ray'], mt.inputs[0])
                    mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = em.inputs['Strength'].default_value; nt.links.new(mt.outputs[0], mu.inputs[0]); nt.links.new(mu.outputs[0], em.inputs['Strength'])
            else:
                nt = clear_nodes(m); p = nt.nodes.new('ShaderNodeBsdfPrincipled'); p.inputs['Base Color'].default_value = (r, g, bl, 1); p.inputs['Roughness'].default_value = 0.8
                o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(p.outputs[0], o.inputs['Surface'])
            continue
        if not b: continue
        if 'Coat Roughness' in b.inputs and b.inputs['Coat Weight'].default_value > 0: b.inputs['Coat Roughness'].default_value = max(b.inputs['Coat Roughness'].default_value, 0.22)
        a = alpha_of(m)
        if a < 0.99:
            if a < 0.12: hide.append(m)
            elif a < 0.3: make_glass(m)
            elif 0.6 < a < 0.8:   # зеркальный пол холла
                b.inputs['Alpha'].default_value = 1.0; set_in(b, 'Roughness', 0.06); set_in(b, 'Metallic', 0.0)
                if 'Specular IOR Level' in b.inputs: b.inputs['Specular IOR Level'].default_value = 0.8
        if hasattr(m, 'surface_render_method'):
            try: m.surface_render_method = 'DITHERED'
            except Exception: pass
    # односторонние материалы three.js: Cycles рисует обе стороны — скрываем «обратные» грани прозрачным шейдером
    for m in bpy.data.materials:
        if not m.use_nodes or not getattr(m, 'use_backface_culling', False): continue
        nt = m.node_tree; out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None) or next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
        if not out or not out.inputs['Surface'].is_linked: continue
        lk = out.inputs['Surface'].links[0]; src = lk.from_socket
        geo = nt.nodes.new('ShaderNodeNewGeometry'); tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(geo.outputs['Backfacing'], mx.inputs[0]); nt.links.new(src, mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs['Surface'])
    # объекты с прозрачным стеклом окна — скрыть; диски спотов — превратить в источники
    for o in list(bpy.data.objects):
        if o.type != 'MESH' or not o.data.materials: continue
        mats = [x for x in o.data.materials if x]
        if any(x in hide for x in mats): o.hide_render = True; o.hide_viewport = True; continue
        d0 = o.dimensions
        if max(d0.x, d0.y, d0.z) > 30: o.hide_render = True; o.hide_viewport = True; continue   # «вид из окна» — нарисованная плоскость
        if mats and mats[0].name.startswith('EMIT|'):
            d = o.dimensions
            if 0.08 < d.x < 0.13 and 0.08 < d.y < 0.13 and d.z < 0.01 or (0.08 < d.x < 0.13 and 0.08 < d.z < 0.13 and d.y < 0.01):
                p0 = o.matrix_world.translation.copy()
                if abs(p0.y - 8.3) > 0.25 or p0.z < 4.0: spots.append(p0)   # ряд у северной стены квартиры даёт «пятна» на фасадах — не нужен
    return spots

def add_spots(spots, cfg):
    for p in spots:
        sp = 'apt' if (p.x < -0.7 and p.z > 4.0) else ('lobby' if p.z > 4.0 else 'hall')
        l = bpy.data.lights.new('spot', 'SPOT'); l.energy = cfg['spot_w']; l.spot_size = math.radians(cfg.get('spot_cone',70)); l.spot_blend = 1.0; l.shadow_soft_size = 0.05; l.color = (1.0, 0.82, 0.6)
        o = bpy.data.objects.new('spot', l); o['sp'] = sp; bpy.context.collection.objects.link(o); o.location = p + Vector((0, 0, -0.03)); o.rotation_euler = (0, 0, 0)  # смотрит вниз (-Z)

def add_lamps(lamps, cfg):
    for L in lamps:
        p = conv(L['p']); l = bpy.data.lights.new('lamp', 'POINT'); l.energy = 40.0 * L['k'] * cfg['lamp_scale']; l.shadow_soft_size = 0.35
        c = L['c'].lstrip('#'); l.color = tuple(int(c[i:i + 2], 16) / 255 for i in (0, 2, 4))
        o = bpy.data.objects.new('lamp', l); o['sp'] = L['sp']; bpy.context.collection.objects.link(o); o.location = p

def world(cfg):
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; nt = w.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputWorld')
    sky = nt.nodes.new('ShaderNodeTexSky'); sky.sky_type = 'MULTIPLE_SCATTERING'; sky.sun_elevation = math.radians(11); sky.sun_rotation = math.radians(cfg.get('sun_rot', 90)); sky.altitude = 40; sky.air_density = 1.2; sky.sun_disc = False
    bg1 = nt.nodes.new('ShaderNodeBackground'); bg1.inputs['Strength'].default_value = cfg['sky_strength']; nt.links.new(sky.outputs[0], bg1.inputs['Color'])
    env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(f"{BL}/hdri/{cfg['hdr']}"); 
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value[2] = cfg['hdr_rot']; tc = nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(tc.outputs['Generated'], mp.inputs['Vector']); nt.links.new(mp.outputs[0], env.inputs['Vector'])
    bg2 = nt.nodes.new('ShaderNodeBackground'); bg2.inputs['Strength'].default_value = cfg['hdr_strength']; nt.links.new(env.outputs[0], bg2.inputs['Color'])
    lp = nt.nodes.new('ShaderNodeLightPath'); mx = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(lp.outputs['Is Camera Ray'], mx.inputs[0]); nt.links.new(bg1.outputs[0], mx.inputs[1]); nt.links.new(bg2.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs['Surface'])

def camera(w=960, h=540):
    cd = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cd); bpy.context.collection.objects.link(co)
    bpy.context.scene.camera = co; cd.sensor_fit = 'VERTICAL'; cd.clip_start = 0.05; cd.clip_end = 120
    cd.dof.use_dof = True; cd.dof.aperture_fstop = 4.5
    return co

def render_settings(w=960, h=540, spp=16, threads=2):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.device = 'CPU'
    cy.samples = spp; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.04; cy.adaptive_min_samples = 2
    cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'
    try: cy.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; cy.denoising_prefilter = 'ACCURATE'
    except Exception: pass
    cy.max_bounces = 6; cy.diffuse_bounces = 3; cy.glossy_bounces = 3; cy.transmission_bounces = 4; cy.transparent_max_bounces = 6
    cy.sample_clamp_indirect = 3.0; cy.sample_clamp_direct = 0.0; cy.caustics_reflective = False; cy.caustics_refractive = False
    cy.use_light_tree = True
    cy.seed = 7; cy.use_animated_seed = False
    sc.render.resolution_x = w; sc.render.resolution_y = h; sc.render.resolution_percentage = 100
    sc.render.threads_mode = 'FIXED'; sc.render.threads = threads
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 95
    sc.render.use_persistent_data = True
    vs = sc.view_settings
    try: vs.view_transform = 'AgX'; vs.look = 'AgX - Medium High Contrast'
    except Exception as e: print('##view', e)
    sc.cycles.film_exposure = 1.0
    sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = 0.4
    try: sc.cycles.motion_blur_position = 'CENTER'
    except Exception: pass
    sc.render.fps = 24

def setup(glb, lamps_json, cfg=None, w=960, h=540, spp=16):
    cfg = dict(CFG, **(cfg or {}))
    import_scene(glb)
    spots = fix_materials(cfg)
    add_spots(spots, cfg)
    lamps = json.load(open(lamps_json))
    add_lamps(lamps, cfg)
    world(cfg)
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = cfg['sun_strength']; sun.angle = math.radians(1.2); sun.color = (1.0, 0.82, 0.62)
    so = bpy.data.objects.new('sun', sun); bpy.context.collection.objects.link(so)
    d = conv([-25.5, 5.6, 16.0]).normalized()   # направление НА солнце
    so.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()   # ось +Z лампы — к солнцу? Sun светит вдоль -Z
    so.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam = camera(w, h); render_settings(w, h, spp)
    door = bpy.data.objects.get('DOOR')
    return cam, door

def set_frame(cam, door, c):
    cam.location = conv(c['pos']); tgt = conv(c['target']); look = tgt - cam.location
    cam.rotation_euler = look.to_track_quat('-Z', 'Y').to_euler(); cam.data.angle = math.radians(c['fov'])
    cam.data.dof.focus_distance = max(1.0, min(12.0, look.length))
    if door: door.rotation_mode = 'XYZ'; door.rotation_euler = (0, 0, -c['door'])


def animate(cam, door, cams):
    """Ключи камеры и двери на каждый кадр (кадр N = индексу): нужны для размытия в движении."""
    cam.rotation_mode = 'QUATERNION'
    if door: door.rotation_mode = 'XYZ'
    for c in cams:
        f = c['i']
        cam.location = conv(c['pos']); tgt = conv(c['target']); look = tgt - cam.location
        cam.rotation_quaternion = look.to_track_quat('-Z', 'Y'); cam.data.angle = math.radians(c['fov'])
        cam.data.dof.focus_distance = max(1.0, min(12.0, look.length))
        cam.keyframe_insert('location', frame=f); cam.keyframe_insert('rotation_quaternion', frame=f)
        cam.data.keyframe_insert('lens', frame=f); cam.data.dof.keyframe_insert('focus_distance', frame=f)
        if door: door.rotation_euler = (0, 0, -c['door']); door.keyframe_insert('rotation_euler', frame=f)
    for ob in (cam, door):
        if ob and ob.animation_data and ob.animation_data.action:
            for fc in ob.animation_data.action.fcurves if hasattr(ob.animation_data.action, 'fcurves') else []:
                for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'


def light_ranges(i):
    """Свет «чужих» пространств не нужен камере — отключаем, чтобы считалось быстрее и чище."""
    on = {'hall': i <= 240, 'stair': i <= 310, 'lobby': 150 <= i <= 395, 'apt': i >= 268}
    for o in bpy.data.objects:
        if o.type != 'LIGHT' or 'sp' not in o: continue
        off = not on.get(o['sp'], True)
        if o.hide_render != off: o.hide_render = off
