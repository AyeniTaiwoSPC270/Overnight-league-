"""Till Daddy Calls, in Blender. Run with the bpy module (see README):
   python film.py stills <shot>=<second> ...      small test frames -> look/
   python film.py render <shot> [<shot> ...]      frames -> frames/<shot>/00001.jpg (existing frames are kept, so it can be resumed)
Every shot is a function that builds its set and returns move(u): the state of everything u seconds into the shot."""
import bpy, addon_utils, math, os, pathlib, random, sys, time
from mathutils import Vector, Matrix, Euler, Quaternion
HERE = pathlib.Path(__file__).resolve().parent; ASSETS = pathlib.Path(os.environ['FILM_ASSETS']); SCREENS = HERE / 'screens'
W, H, FPS = 540, 960, 15
bpy.ops.wm.read_userpref()
for a in ('io_scene_gltf2', 'cycles', 'bl_ext.user_default.mpfb'): addon_utils.enable(a)
from bl_ext.user_default.mpfb.services.humanservice import HumanService as HS
from bl_ext.user_default.mpfb.services.targetservice import TargetService as TS
from bl_ext.user_default.mpfb.services.locationservice import LocationService as LS
DATA = pathlib.Path(LS.get_user_data()); UNITS = pathlib.Path(LS.get_mpfb_data('targets')) / 'expression/units/african'
S = bpy.context.scene; COL = S.collection
def link(o): COL.objects.link(o); return o
rnd = random.Random(5); TAB = [rnd.uniform(-1, 1) for _ in range(512)]
def wob(x): i = math.floor(x); f = x - i; f = f * f * (3 - 2 * f); return TAB[i & 511] * (1 - f) + TAB[(i + 1) & 511] * f
def prog(t, a, b): return min(1, max(0, (t - a) / (b - a)))
def ease(p): return p * p * (3 - 2 * p)
def mix(a, b, p): return a + (b - a) * p
def tvlight(t): return .8 + .16 * wob(t * 5) + .1 * wob(t * 13 + 50)
# ---------------------------------------------------------------- materials
def nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); return m, nt, b
def plain(name, col, rough=.6, metal=0, emit=None, power=0, coat=0):
    m, nt, b = nodes(name); b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = power
    return m
def image(path, data=False): i = bpy.data.images.load(str(path), check_existing=True); i.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; return i
def surface(tex, scale=1.0, tint=(1, 1, 1), rough=1.0, two_tone=None, wet=0, bump=.6):
    """A Poly Haven surface laid on by box projection in metres. two_tone paints the lower wall, as shops do."""
    m, nt, b = nodes(tex); N, L = nt.nodes.new, nt.links.new; co = N('ShaderNodeTexCoord'); mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / scale,) * 3; geo = N('ShaderNodeNewGeometry'); L(geo.outputs['Position'], mp.inputs['Vector'])
    def t(kind, data): n = N('ShaderNodeTexImage'); n.image = image(ASSETS / 'tex' / f'{tex}_{kind}.jpg', data); n.projection = 'BOX'; n.projection_blend = .2; L(mp.outputs['Vector'], n.inputs['Vector']); return n
    mul = N('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1; d = t('diff', False); L(d.outputs['Color'], mul.inputs['A']); mul.inputs['B'].default_value = (*tint, 1)
    if two_tone:
        low, z = two_tone; sep = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], sep.inputs[0]); lt = N('ShaderNodeMath'); lt.operation = 'LESS_THAN'; lt.inputs[1].default_value = z; L(sep.outputs['Z'], lt.inputs[0]); pick = N('ShaderNodeMix'); pick.data_type = 'RGBA'; pick.inputs['A'].default_value = (*tint, 1); pick.inputs['B'].default_value = (*low, 1); L(lt.outputs[0], pick.inputs['Factor']); L(pick.outputs['Result'], mul.inputs['B'])
    L(mul.outputs['Result'], b.inputs['Base Color'])
    r = t('rough', True); rm = N('ShaderNodeMath'); rm.operation = 'MULTIPLY'; rm.inputs[1].default_value = rough; L(r.outputs['Color'], rm.inputs[0]); last = rm.outputs[0]
    if wet: ns = N('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = .9; L(geo.outputs['Position'], ns.inputs['Vector']); mr = N('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = .5; mr.inputs['From Max'].default_value = .58; mr.inputs['To Min'].default_value = 1; mr.inputs['To Max'].default_value = .07; L(ns.outputs['Fac'], mr.inputs['Value']); mn = N('ShaderNodeMath'); mn.operation = 'MULTIPLY'; L(last, mn.inputs[0]); L(mr.outputs[0], mn.inputs[1]); last = mn.outputs[0]
    L(last, b.inputs['Roughness']); nn = N('ShaderNodeNormalMap'); nn.inputs['Strength'].default_value = bump; L(t('nor', True).outputs['Color'], nn.inputs['Color']); L(nn.outputs[0], b.inputs['Normal']); return m
def screen(img, power=1.0):  # a glowing picture; returns the material and its image node, so the picture can change each frame
    m = bpy.data.materials.new('screen'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(img); e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Strength'].default_value = power; o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(t.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0]); m['e'] = e.name; return m, t, e
# ---------------------------------------------------------------- shapes, props, light
def box(name, size, loc, mat=None, bevel=0, rot=(0, 0, 0), segs=3):
    me = bpy.data.meshes.new(name); x, y, z = (s / 2 for s in size); v = [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]; me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); o = link(bpy.data.objects.new(name, me)); o.location = loc; o.rotation_euler = rot
    if mat: me.materials.append(mat)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = segs; me.shade_smooth()
    return o
def card(name, w, h, mat, loc, rot=(0, 0, 0)):  # a flat picture facing -Y
    me = bpy.data.meshes.new(name); me.from_pydata([(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)], [], [(0, 1, 2, 3)]); uv = me.uv_layers.new(); [setattr(uv.data[i], 'uv', c) for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)])]; me.materials.append(mat); o = link(bpy.data.objects.new(name, me)); o.location = loc; o.rotation_euler = rot; return o
def prop(name, loc=(0, 0, 0), rot=0, scale=1, only=None, skip=()):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=str(ASSETS / name / f'{name}.gltf')); new = [o for o in bpy.data.objects if o not in before]; root = link(bpy.data.objects.new(name + '_root', None))
    for o in new:
        if o.type == 'MESH' and ((only and o.name.split('.')[0] not in only) or any(s in o.name for s in skip)): bpy.data.objects.remove(o); continue
        if o.parent is None: o.parent = root
    root.location = loc; root.rotation_euler = (0, 0, rot); root.scale = (scale,) * 3; return root
def tint(root, col, rough=None):  # recolour a prop
    for o in root.children_recursive:
        if o.type == 'MESH':
            for s in o.material_slots:
                b = next(n for n in s.material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); i = b.inputs['Base Color']
                for l in list(i.links): s.material.node_tree.links.remove(l)
                i.default_value = (*col, 1)
                if rough is not None: [s.material.node_tree.links.remove(l) for l in list(b.inputs['Roughness'].links)]; b.inputs['Roughness'].default_value = rough
def lamp(kind, loc, power, col, size=.3, aim=None, h=None, spread=None, angle=None):
    d = bpy.data.lights.new(kind, kind); d.energy = power; d.color = col
    if kind == 'AREA': d.size = size; (h and (setattr(d, 'shape', 'RECTANGLE'), setattr(d, 'size_y', h))); (spread and setattr(d, 'spread', spread))
    else: d.shadow_soft_size = size
    if angle: d.spot_size = angle; d.spot_blend = .6
    o = link(bpy.data.objects.new(kind, d)); o.location = loc
    if aim is not None: o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = False; return o
CAM = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))); S.camera = CAM
def look(loc, at, lens=35, focus=None, f=2.0, roll=0, t=0, shake=1.0):
    """Handheld camera: where it is, what it looks at, lens in mm, where it is sharp."""
    a = Vector((wob(t * .7), wob(t * .6 + 30), wob(t * .65 + 60))) * .012 * shake; CAM.location = Vector(loc) + a; d = Vector(at) + a * .4 + Vector((wob(t * .9 + 90), 0, wob(t * .8 + 120))) * .008 * shake - CAM.location
    CAM.rotation_euler = (d.to_track_quat('-Z', 'Y') @ Euler((0, 0, roll + wob(t * .5 + 200) * .006 * shake)).to_quaternion()).to_euler(); c = CAM.data; c.lens = lens; c.dof.use_dof = f is not None; c.clip_start = .01
    if f: c.dof.aperture_fstop = f; c.dof.focus_distance = max(.02, (Vector(focus if focus is not None else at) - CAM.location).length)
def world(col, power): w = S.world or bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; b = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); b.inputs[0].default_value = (*col, 1); b.inputs[1].default_value = power
# ---------------------------------------------------------------- the cast: generic people in league shirts, not likenesses of anyone
CAST = {  # shirt, trousers, hair, build
    'specstar': dict(tone=1.45, shirt=(.02, .10, .62), hair='low', muscle=.6, weight=.42, height=.6), 'onome': dict(tone=1.8, shirt=(.62, .03, .03), hair='high', muscle=.65, weight=.45, height=.65),
    'natty': dict(tone=1.25, shirt=(.02, .30, .16), hair='tall', muscle=.45, weight=.42, height=.5), 'bolu': dict(tone=1.6, skin='middleage', shirt=(.75, .32, .02), hair='low', muscle=.55, weight=.62, height=.5),
    'zion': dict(tone=2.0, shirt=(.16, .05, .42), hair='high', muscle=.5, weight=.4, height=.7), 'tolu': dict(tone=1.35, shirt=(.72, .55, .06), hair='low', muscle=.6, weight=.5, height=.55),
    'mighty': dict(tone=1.5, skin='middleage', shirt=(.04, .30, .42), hair='low', muscle=.8, weight=.7, height=.6), 'vincent': dict(tone=1.75, shirt=(.50, .50, .48), hair='low', muscle=.45, weight=.45, height=.5),
}
ALL = []
class Person:
    def __init__(s, name, face=True):
        c = CAST[name]; s.name = name; k = sum(map(ord, name)); m = TS.get_default_macro_info_dict(); m.update(gender=1.0, age=.46 + (k % 7) * .012, muscle=c['muscle'], weight=c['weight'], height=c['height'], proportions=.6); m['race'] = dict(asian=0, caucasian=0, african=1.0)
        s.body = HS.create_human(macro_detail_dict=m); r = random.Random(k)
        for t in ('nose/nose-scale-horiz-incr', 'nose/nose-scale-horiz-decr', 'cheek/l-cheek-volume-incr', 'cheek/r-cheek-volume-incr', 'chin/chin-width-incr', 'chin/chin-height-incr', 'head/head-round', 'head/head-square', 'head/head-oval', 'mouth/mouth-scale-horiz-incr'):
            f = pathlib.Path(LS.get_mpfb_data('targets')) / (t + '.target.gz')
            if f.exists(): TS.load_target(s.body, str(f), weight=r.uniform(0, 1.0), name=t.split('/')[1])
        TS.bake_targets(s.body); s.rig = HS.add_builtin_rig(s.body, 'mixamo'); parts = {}
        for kind, a in (('Clothes', 'clothes/male_casualsuit04/male_casualsuit04'), ('Clothes', 'clothes/shoes02/shoes02'), ('Eyebrows', 'eyebrows/eyebrow001/eyebrow001'), ('Eyes', 'eyes/high-poly/high-poly'), ('Teeth', 'teeth/teeth_base/teeth_base')) + ((('Hair', 'hair/afro01/afro01'),) if c['hair'] == 'afro' else ()): parts[a.split('/')[0] + a.split('/')[1][:2]] = HS.add_mhclo_asset(str(DATA / (a + '.mhclo')), s.body, asset_type=kind)
        hv = s.scalp(); s.skin(); s.kit(parts['clothesma'], c['shirt']); dp = parts['clothesma'].modifiers.new('off', 'DISPLACE'); dp.strength = .009 + .012 * max(0, c['weight'] - .5) * 2; dp.mid_level = 0
        if c['hair'] == 'afro': s.black(parts['hairaf'])
        elif c['hair'] in ('high', 'tall'): s.crop({'high': .015, 'tall': .042}[c['hair']], hv)
        s.brow(parts['eyebrowsey'])
        if face: s.keys = {k: TS.load_target(s.body, str(UNITS / f'{f}.target.gz'), weight=0, name=k) for k, f in dict(open='mouth-open', smile='mouth-corner-puller', blinkl='eye-left-closure', blinkr='eye-right-closure').items()}
        s.root = link(bpy.data.objects.new(name, None)); s.rig.parent = s.root; s.bones(); ALL.append(s)
        bpy.context.view_layer.update()
    def bones(s):
        B = s.rig.data.bones; k = lambda b: b.name[10:]; s.up = {k(b): k(b.parent) if b.parent else None for b in B}; s.rel = {k(b): (b.parent.matrix_local.inverted() @ b.matrix_local) if b.parent else b.matrix_local.copy() for b in B}; s.below = {k(b): {k(b)} | {k(c) for c in b.children_recursive} for b in B}; s.reset(); s.hand = {}
        for side in ('Left', 'Right'):
            w, i, p, m = (s.at(side + 'Hand' + f).translation for f in ('', 'Index1', 'Pinky1', 'Middle1')); f = (m - w).normalized(); n = (i - w).cross(p - w).normalized(); n = n if n.z < 0 else -n; n = (n - f * n.dot(f)).normalized(); inv = s.at(side + 'Hand').to_3x3().inverted(); s.hand[side] = (inv @ f, inv @ n)
    def skin(s):
        m, nt, b = nodes('skin'); N, L = nt.nodes.new, nt.links.new; t = N('ShaderNodeTexImage'); c = CAST[s.name]; f = next((DATA / f"skins/{c.get('skin', 'young')}_african_male").glob('*diffuse*.png')); t.image = image(f); g = N('ShaderNodeHueSaturation'); g.inputs['Value'].default_value = c.get('tone', 1.5); g.inputs['Saturation'].default_value = .92; L(t.outputs[0], g.inputs['Color'])
        at = N('ShaderNodeAttribute'); at.attribute_name = 'hairline'; hn = N('ShaderNodeTexNoise'); hn.inputs['Scale'].default_value = 300; ad = N('ShaderNodeMath'); ad.operation = 'MULTIPLY_ADD'; ad.inputs[1].default_value = .5; L(hn.outputs['Fac'], ad.inputs[0]); L(at.outputs['Fac'], ad.inputs[2]); hr = N('ShaderNodeMapRange'); hr.inputs['From Min'].default_value = .58; hr.inputs['From Max'].default_value = .95; hr.inputs['To Max'].default_value = .93; L(ad.outputs[0], hr.inputs['Value']); hm = N('ShaderNodeMix'); hm.data_type = 'RGBA'; hm.inputs['B'].default_value = (.007, .006, .005, 1); L(hr.outputs[0], hm.inputs['Factor']); L(g.outputs[0], hm.inputs['A']); L(hm.outputs['Result'], b.inputs['Base Color']); b.inputs['Specular IOR Level'].default_value = .32; rn = N('ShaderNodeTexNoise'); rn.inputs['Scale'].default_value = 28; rr = N('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = .46; rr.inputs['To Max'].default_value = .68; L(rn.outputs['Fac'], rr.inputs['Value']); L(rr.outputs[0], b.inputs['Roughness'])
        ns = N('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = 420; bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = .12; L(ns.outputs['Fac'], bp.inputs['Height']); L(bp.outputs[0], b.inputs['Normal']); s.body.data.materials.clear(); s.body.data.materials.append(m)
    def brow(s, o):
        m, nt, b = nodes('brow'); b.inputs['Base Color'].default_value = (.006, .005, .004, 1); b.inputs['Roughness'].default_value = .9; b.inputs['Specular IOR Level'].default_value = .1; t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(next((DATA / 'eyebrows/eyebrow001').glob('*.png'))); nt.links.new(t.outputs['Alpha'], b.inputs['Alpha']); o.data.materials.clear(); o.data.materials.append(m)
    def black(s, o):  # keep the hair's own cut-out, make it black
        for sl in o.material_slots:
            nt = sl.material.node_tree
            for n in nt.nodes:
                if n.type == 'BSDF_PRINCIPLED':
                    for l in list(n.inputs['Base Color'].links): nt.links.remove(l)
                    n.inputs['Base Color'].default_value = (.008, .007, .006, 1); n.inputs['Roughness'].default_value = .8
    def kit(s, o, col):  # plain league shirt with name and number on the back, jeans below
        m, nt, b = nodes('kit'); N, L = nt.nodes.new, nt.links.new; jeans = N('ShaderNodeTexImage'); jeans.image = image(next((DATA / 'clothes/male_casualsuit04').glob('*diffuse*'))); co = N('ShaderNodeTexCoord'); sep = N('ShaderNodeSeparateXYZ'); L(co.outputs['Generated'], sep.inputs[0])
        def calc(op, a, v): n = N('ShaderNodeMath'); n.operation = op; L(a, n.inputs[0]); (L(v, n.inputs[1]) if hasattr(v, 'links') else n.inputs[1].__setattr__('default_value', v)); return n.outputs[0]
        top = calc('GREATER_THAN', sep.outputs['Z'], .632); dark = N('ShaderNodeMix'); dark.data_type = 'RGBA'; dark.blend_type = 'MULTIPLY'; dark.inputs['Factor'].default_value = 1; dark.inputs['B'].default_value = (.35, .38, .45, 1); L(jeans.outputs[0], dark.inputs['A'])
        mp = N('ShaderNodeCombineXYZ'); bw = .27; L(calc('MULTIPLY_ADD', sep.outputs['X'], -1 / bw), mp.inputs[0]); mp.inputs[0].links[0].from_node.inputs[2].default_value = .5 + .5 / bw; L(calc('MULTIPLY_ADD', sep.outputs['Z'], 1 / .24), mp.inputs[1]); mp.inputs[1].links[0].from_node.inputs[2].default_value = -.705 / .24
        pr = N('ShaderNodeTexImage'); pr.image = image(SCREENS / f'back-{s.name}.png'); pr.extension = 'CLIP'; L(mp.outputs[0], pr.inputs[0]); on = calc('MULTIPLY', pr.outputs['Alpha'], calc('GREATER_THAN', sep.outputs['Y'], .5)); shirt = N('ShaderNodeMix'); shirt.data_type = 'RGBA'; trim = N('ShaderNodeMix'); trim.data_type = 'RGBA'; trim.inputs['A'].default_value = (*col, 1); trim.inputs['B'].default_value = (.62, .62, .6, 1); off = calc('ABSOLUTE', calc('SUBTRACT', sep.outputs['X'], .5), 0); L(calc('GREATER_THAN', off, .435), trim.inputs['Factor']); s.trim = trim
        cp = N('ShaderNodeCombineXYZ'); cw, ch = .10, .026; L(calc('MULTIPLY_ADD', sep.outputs['X'], 1 / cw), cp.inputs[0]); cp.inputs[0].links[0].from_node.inputs[2].default_value = -.56 / cw; L(calc('MULTIPLY_ADD', sep.outputs['Z'], 1 / ch), cp.inputs[1]); cp.inputs[1].links[0].from_node.inputs[2].default_value = -.893 / ch; ci = N('ShaderNodeTexImage'); ci.image = image(HERE.parent.parent.parent / 'public/icon-512.png'); ci.extension = 'CLIP'; L(cp.outputs[0], ci.inputs[0]); front = calc('MULTIPLY', ci.outputs['Alpha'], calc('LESS_THAN', sep.outputs['Y'], .5)); crest = N('ShaderNodeMix'); crest.data_type = 'RGBA'; L(front, crest.inputs['Factor']); L(trim.outputs['Result'], crest.inputs['A']); L(ci.outputs['Color'], crest.inputs['B'])
        L(crest.outputs['Result'], shirt.inputs['A']); shirt.inputs['B'].default_value = (.85, .85, .82, 1); L(on, shirt.inputs['Factor'])
        fin = N('ShaderNodeMix'); fin.data_type = 'RGBA'; L(top, fin.inputs['Factor']); L(dark.outputs['Result'], fin.inputs['A']); L(shirt.outputs['Result'], fin.inputs['B']); L(fin.outputs['Result'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .78; b.inputs['Sheen Weight'].default_value = .25
        n1 = N('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 5; n1.inputs['Detail'].default_value = 2; n1.inputs['Distortion'].default_value = .8; st = N('ShaderNodeMapping'); st.inputs['Scale'].default_value = (1.5, 1.5, .55); st.inputs['Rotation'].default_value = (0, .5, 0); L(co.outputs['Object'], st.inputs['Vector']); bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = .5; bp.inputs['Distance'].default_value = .055; L(st.outputs[0], n1.inputs['Vector']); L(n1.outputs['Fac'], bp.inputs['Height']); L(bp.outputs[0], b.inputs['Normal']); o.data.materials.clear(); o.data.materials.append(m)
    def scalp(s):  # how much hair each point of the head has, 0 to 1, fading at the hairline
        me = s.body.data; g = s.body.vertex_groups['scalp'].index; v = [0.0] * len(me.vertices); nb = [[] for _ in v]
        for x in me.vertices: v[x.index] = 1.0 if any(k.group == g and k.weight > .5 for k in x.groups) else 0.0
        for e in me.edges: a, b = e.vertices; nb[a].append(b); nb[b].append(a)
        for _ in range(3): v = [(v[i] + sum(v[k] for k in n)) / (1 + len(n)) if n else v[i] for i, n in enumerate(nb)]
        at = me.attributes.new('hairline', 'FLOAT', 'POINT'); at.data.foreach_set('value', v); return v
    def crop(s, thick, v):  # taller hair: the scalp lifted, from nothing at the hairline to full height on top
        import bmesh
        o = s.body.copy(); o.data = s.body.data.copy(); link(o); bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); keep = {x for x in bm.verts if v[x.index] > .45}; lay = {x: v[x.index] for x in keep}; bmesh.ops.delete(bm, geom=[x for x in bm.verts if x not in keep], context='VERTS'); top = max(x.co.z for x in bm.verts); bm.normal_update()
        for x in bm.verts: k = ease(prog(lay[x], .5, 1)); x.co += x.normal * (-.002 + k * (.004 + thick * (.25 + .75 * prog(x.co.z, top - .12, top - .01))))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0004); inner = [x for x in bm.verts if not x.is_boundary]; [bmesh.ops.smooth_vert(bm, verts=inner, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True) for _ in range(8)]
        bm.to_mesh(o.data); bm.free(); o.data.materials.clear(); m, nt, b = nodes('crop'); b.inputs['Base Color'].default_value = (.016, .013, .011, 1); b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = .25; co = nt.nodes.new('ShaderNodeTexCoord'); ns = nt.nodes.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = 190; ns.inputs['Detail'].default_value = 3; nt.links.new(co.outputs['Object'], ns.inputs['Vector']); bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .9; bp.inputs['Distance'].default_value = .008; nt.links.new(ns.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs[0], b.inputs['Normal']); o.data.materials.append(m); o.parent = s.body.parent
        for md in list(o.modifiers):
            if md.type == 'MASK': o.modifiers.remove(md)
        o.data.shade_smooth(); sd = o.modifiers.new('sd', 'SUBSURF'); sd.levels = sd.render_levels = 1
    # -- posing: bones are pointed along directions. The person faces -Y; +X is their left. flush() hands the result to Blender.
    def reset(s): s.basis = {}; s.memo = {}
    def base(s, b): p = s.up[b]; return s.at(p) @ s.rel[b] if p else s.rel[b]
    def at(s, b):
        if b not in s.memo: s.memo[b] = s.base(b) @ s.basis.get(b, Matrix())
        return s.memo[b]
    def put(s, b, m): new = s.base(b).inverted() @ m; s.basis[b] = new; s.memo = {k: v for k, v in s.memo.items() if k not in s.below[b]}
    def aim(s, b, d, twist=0):
        m = s.at(b); r = m.to_3x3(); d = Vector(d).normalized(); r = (r @ Vector((0, 1, 0))).rotation_difference(d).to_matrix() @ r
        if twist: r = Matrix.Rotation(twist, 3, d) @ r
        n = r.to_4x4(); n.translation = m.translation; s.put(b, n)
    def turn(s, b, x=0, y=0, z=0): m = s.at(b); r = (Matrix.Rotation(z, 3, 'Z') @ Matrix.Rotation(y, 3, 'Y') @ Matrix.Rotation(x, 3, 'X') @ m.to_3x3()).to_4x4(); r.translation = m.translation; s.put(b, r)
    def lift(s, z, y=0): m = s.at('Hips').copy(); m.translation += Vector((0, y, z)); s.put('Hips', m)
    def palm(s, side, fingers, normal):
        """Points a hand: which way the fingers go and which way the palm looks."""
        h = side + 'Hand'; f = Vector(fingers).normalized(); n = Vector(normal); n = (n - f * n.dot(f)).normalized(); fl, nl = s.hand[side]; A = Matrix((f, n, f.cross(n))).transposed(); B = Matrix((fl, nl, fl.cross(nl))).transposed(); m = (A @ B.inverted()).to_4x4(); m.translation = s.at(h).translation; s.put(h, m); s.flex = getattr(s, 'flex', {}); s.flex[side] = f.cross(n)
    def curl(s, side, k, thumb=.4, spread=0, only=None):
        h = s.at(side + 'Hand').to_3x3(); fl, nl = s.hand[side]; ax = (h @ fl).cross(h @ nl).normalized()
        for f in only or ('Index', 'Middle', 'Ring', 'Pinky'):
            for i in (1, 2, 3): b = f'{side}Hand{f}{i}'; m = s.at(b); r = (Matrix.Rotation(k * (.75 if i == 1 else 1.05), 3, ax) @ m.to_3x3()).to_4x4(); r.translation = m.translation; s.put(b, r)
        for i in (2, 3): b = f'{side}HandThumb{i}'; m = s.at(b); r = (Matrix.Rotation(thumb * .7, 3, ax) @ m.to_3x3()).to_4x4(); r.translation = m.translation; s.put(b, r)
    def flush(s): [setattr(b, 'matrix_basis', s.basis.get(b.name[10:], Matrix())) for b in s.rig.pose.bones]
    def face(s, open=0, smile=0, blink=0):
        ks = s.body.data.shape_keys.key_blocks
        for k, v in (('open', open), ('smile', smile), ('blinkl', blink), ('blinkr', blink)):
            if k in ks: ks[k].value = v
    def sit(s, lean=.25, hands=True, knees=.17, breathe=0):
        s.reset(); s.lift(-.43, .10)
        for b, k in (('Spine', .8), ('Spine1', 1), ('Spine2', 1.1)): s.aim(b, (0, -lean * k, 1 + breathe * .01))
        s.aim('Neck', (0, -.14 - lean * .35, 1)); s.aim('Head', (0, -.08, 1))
        for side, k in (('Left', 1), ('Right', -1)):
            s.aim(side + 'UpLeg', (k * knees, -1, .03)); s.aim(side + 'Leg', (k * .02, .06, -1)); s.aim(side + 'Foot', (k * .12, -1, -.42))
            if hands: s.aim(side + 'Arm', (k * .26, -.36 - lean * .4, -1)); s.aim(side + 'ForeArm', (-k * .47, -1, .22)); s.palm(side, (-k * .42, -.85, -.38), (-k * .72, -.12, .68)); s.curl(side, .78, .12)
            else: s.aim(side + 'Arm', (k * .2, -.3, -1)); s.aim(side + 'ForeArm', (-k * .1, -1, -.25)); s.palm(side, (-k * .1, -1, -.35), (-k * .3, 0, -1)); s.curl(side, .25, .1)
    def stand(s, walk=None, relaxed=.12):
        s.reset(); sw = math.sin(walk) if walk is not None else 0; s.aim('Spine', (0, -.05, 1)); s.lift(-.012 * abs(math.cos(walk)) if walk is not None else 0)
        for side, k in (('Left', 1), ('Right', -1)):
            g = sw * k; bend = max(0, math.cos(walk) * k) if walk is not None else 0; s.aim(side + 'UpLeg', (k * .04, -.45 * g - .22 * bend, -1)); s.aim(side + 'Leg', (k * .02, .25 * max(0, -g) + .75 * bend, -1)); s.aim(side + 'Foot', (k * .1, -1, -.45 + .2 * g)); s.aim(side + 'Arm', (k * relaxed, .38 * g, -1)); s.aim(side + 'ForeArm', (k * .03, .38 * g - .28, -1)); s.palm(side, (0, .3 * g - .2, -1), (-k, -.1, 0)); s.curl(side, .35, .15)
    def cheer(s, u, seed=0, both=True):
        j = abs(math.sin(u * 6.2 + seed)); up = ease(prog(u, 0, .28)); s.reset(); s.lift(mix(-.35, .17 * j - .03, up), mix(.1, 0, up)); s.aim('Spine', (.08 * wob(u * 2 + seed), mix(-.25, .02, up), 1)); s.aim('Spine2', (.1 * wob(u * 3 + seed), mix(-.25, .08, up), 1)); s.aim('Neck', (0, -.1, 1)); s.turn('Head', x=-.22 * up, z=.35 * wob(u * 1.7 + seed * 3))
        for side, k in (('Left', 1), ('Right', -1)):
            g = 1 - j; s.aim(side + 'UpLeg', (k * .14, mix(-1, -.45 * g, up), mix(0, -1, up))); s.aim(side + 'Leg', (k * .05, .55 * g * up, -1)); s.aim(side + 'Foot', (k * .1, -1, -.8)); hi = up if both or k > 0 else up * .35; w = wob(u * 4 + seed + k) * .3
            s.aim(side + 'Arm', (k * (.55 + w * .5), -.35 * hi, mix(-1, .9, hi))); s.aim(side + 'ForeArm', (k * (.12 + w), -.25 - .4 * (1 - hi), mix(.2, 1, hi))); s.palm(side, (k * w, -.1, 1), (-k * .3, -1, 0)); s.curl(side, 1.35, .9)
        s.face(open=up * (.75 + .25 * wob(u * 6 + seed)), smile=.35)
    def place(s, x, y, z=0, rot=0): s.root.location = (x, y, z); s.root.rotation_euler = (0, 0, rot); return s
    def bone(s, name): return Matrix.Translation(s.root.location) @ s.root.rotation_euler.to_matrix().to_4x4() @ s.at(name).translation
WARM, COOL = (1, .62, .30), (.42, .62, 1)
def pad():
    """A two-tone wireless controller, 16 cm wide, lying flat with its top edge towards +Y."""
    root = link(bpy.data.objects.new('pad', None)); u = .16 / 770; shell, dark, soft = plain('shell', (.70, .71, .74), .38), plain('padblack', (.012, .013, .016), .42), plain('rubber', (.018, .018, .02), .75)
    def slab(pts, depth, bev, mat, z):
        cu = bpy.data.curves.new('slab', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = depth; cu.bevel_depth = bev; cu.bevel_resolution = 5; cu.offset = -bev; sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1); sp.use_cyclic_u = True; sp.resolution_u = 10
        for b, (x, y) in zip(sp.bezier_points, pts): b.co = (x * u, -y * u, 0); b.handle_left_type = b.handle_right_type = 'AUTO'
        cu.materials.append(mat); o = link(bpy.data.objects.new('slab', cu)); o.parent = root; o.location.z = z; return o
    half = [(0, -188), (110, -190), (200, -203), (290, -170), (335, -80), (372, 60), (390, 180), (368, 262), (310, 278), (255, 235), (215, 165), (150, 135), (0, 132)]; ring = half + [(-x, y) for x, y in half[-2:0:-1]]; slab(ring, .006, .0125, shell, .0205); mid = [(0, -150), (118, -152), (128, -20), (170, 40), (178, 118), (120, 150), (0, 142)]; slab(mid + [(-x, y) for x, y in mid[-2:0:-1]], .0085, .0125, dark, .0205)
    tp = box('touch', (.050, .026, .004), (0, 98 * u, .0405), plain('tp', (.62, .63, .66), .3), .0018); tp.parent = root; g = plain('bar', (.1, .25, 1), .3, emit=(.12, .30, 1), power=9)
    for k in (-1, 1): b = box('bar', (.0011, .025, .0042), (k * .0262, 98 * u, .0405), g, .0004); b.parent = root
    def cyl(r, h, x, y, z, m, top=0): bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=40, location=(x * u, -y * u, z)); o = bpy.context.object; o.data.materials.append(m); o.data.shade_smooth(); b = o.modifiers.new('b', 'BEVEL'); b.width = top or r * .16; b.segments = 3; o.parent = root; return o
    for k in (-1, 1): cyl(.0125, .003, k * 118, 60, .0415, dark); cyl(.0055, .012, k * 118, 60, .047, soft); cyl(.0092, .0045, k * 118, 60, .054, soft, .0016)
    for x, y, m in ((245, -98, (.1, .5, .38)), (245, -2, (.15, .25, .7)), (197, -50, (.6, .2, .45)), (293, -50, (.65, .15, .14))): cyl(.0049, .004, x, y, .0405, plain('btn', (.75, .75, .78), .3)); cyl(.0022, .0006, x, y, .0427, plain('sym', m, .4))
    for x, y in ((-245, -92), (-245, -8), (-287, -50), (-203, -50)): b = box('d', (.0085, .0085, .004), (x * u, -y * u, .0405), plain('dp', (.72, .72, .75), .3), .0018); b.parent = root
    for k in (-1, 1): b = box('trig', (.028, .016, .013), (k * .0475, .0415, .024), dark, .005); b.parent = root
    return root
def hold(p, who, tilt=0):  # the controller sits between two hands
    a = (who.bone('LeftHandMiddle1') + who.bone('LeftHand')) / 2; b = (who.bone('RightHandMiddle1') + who.bone('RightHand')) / 2; f = who.root.rotation_euler.z; fwd = Matrix.Rotation(f, 3, 'Z') @ Vector((0, -1, 0)); p.location = (a + b) / 2 + fwd * .022 + Vector((0, 0, .012)); p.rotation_euler = Euler((.42 + tilt, 0, f + math.pi))
def chair(x, y, rot=0, col=None): c = prop('plastic_monobloc_chair_01', (x, y, 0), rot); (col and tint(c, col, .45)); return c
def bulb(x, y, z, power, seen=True):
    o = prop('lightbulb_01', (x, y, z), 0); o.rotation_euler = (math.pi, 0, 0); g = plain('glow', (1, .8, .5), .3, emit=(1, .66, .34), power=26); me = bpy.data.meshes.new('fil'); bpy.ops.mesh.primitive_uv_sphere_add(radius=.026, location=(x, y, z - .035)); b = bpy.context.object; b.data.materials.append(g); b.visible_shadow = False; box('flex', (.006, .006, 2.8 - z), (x, y, z + (2.8 - z) / 2), plain('flex', (.02, .02, .02))); return lamp('POINT', (x, y, z - .05), power, WARM, .04)
class Room:
    """The inside of the shop. The TV is on the +Y wall, the door is in the -Y wall."""
    def __init__(s, tv=True, players=(), door=True, warm=14):
        wall = surface('worn_plaster_wall', 1.6, (.86, .78, .62), two_tone=((.10, .33, .36), 1.15)); floor = surface('concrete_floor_worn_001', 1.5, (.55, .5, .46), .85); roof = surface('painted_plaster_wall', 2, (.6, .58, .52))
        box('floor', (5, 5, .1), (0, 0, -.05), floor); box('roof', (5, 5, .1), (0, 0, 2.85), roof); box('n', (5, .15, 2.8), (0, 2.4, 1.4), wall); box('w', (.15, 5, 2.8), (-2.4, 0, 1.4), wall); box('e', (.15, 5, 2.8), (2.4, 0, 1.4), wall); D0, D1 = .1, 1.05
        box('s1', (2.5 + D0, .15, 2.8), (-2.5 + (2.5 + D0) / 2, -2.4, 1.4), wall); box('s2', (2.5 - D1, .15, 2.8), (D1 + (2.5 - D1) / 2, -2.4, 1.4), wall); box('s3', (D1 - D0, .15, .7), ((D0 + D1) / 2, -2.4, 2.45), wall); fr = plain('frame', (.05, .032, .02), .5)
        for x in (D0, D1): box('jamb', (.05, .2, 2.1), (x, -2.4, 1.05), fr, .004)
        box('lintel', (D1 - D0, .2, .05), ((D0 + D1) / 2, -2.4, 2.1), fr, .004); s.warm = bulb(-1.25, -.5, 2.25, warm) if warm else None; world((.10, .14, .28), .06)
        s.tvn = None; prop('ceiling_fan', (.35, .2, 2.8))
        if tv:
            prop('WoodenTable_01', (0, 2.0, 0)); box('bezel', (1.27, .04, .75), (0, 2.03, 1.02), plain('bezel', (.006, .006, .007), .25), .006); box('foot', (.4, .2, .02), (0, 2.03, .58), plain('foot', (.01, .01, .01), .3), .004); box('neck', (.08, .04, .1), (0, 2.05, .62), plain('neck', (.01, .01, .01), .3)); m, s.tvn, e = screen(SCREENS / 'tv/000.jpg', 2.4); card('tv', 1.23, .70, m, (0, 2.005, 1.02)); s.glow = lamp('AREA', (0, 1.96, 1.02), 46, (.62, .85, .95), 1.2, aim=(0, -2, .95), h=.68)
            box('ps5', (.10, .26, .39), (.72, 1.98, .75), plain('ps5', (.75, .76, .8), .35), .03); box('ps5b', (.055, .262, .392), (.72, 1.975, .75), plain('ps5b', (.01, .01, .012), .2), .012); box('led', (.004, .264, .30), (.688, 1.973, .77), plain('led', (.1, .2, 1), .3, emit=(.15, .35, 1), power=6))
        logo = image(HERE.parent.parent.parent / 'public/icon-512.png'); pm, nt, b = nodes('poster'); t = nt.nodes.new('ShaderNodeTexImage'); t.image = logo; nt.links.new(t.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .5; card('poster', .5, .5, pm, (-1.2, 2.315, 1.75), (0, .03, 0)); card('poster2', .42, .42, pm, (-1.15, -2.315, 1.65), (0, .02, math.pi))
    def play(s, t, power=1.0):
        if s.tvn: s.tvn.image = image(SCREENS / f'tv/{int(t * 15) % 60:03d}.jpg'); s.glow.data.energy = 46 * tvlight(t) * power
def street(far=True):
    """Outside: the row of shops, the road, the poles, the generator that keeps the light on."""
    world((.035, .055, .13), .55); box('road', (40, 22, .1), (0, -9, -.05), surface('dirt_floor', 2.6, (.62, .42, .28), .95, wet=1)); wall = surface('worn_plaster_wall', 1.8, (.62, .52, .40), two_tone=((.09, .22, .25), .95))
    box('row', (3.1 + 4, .25, 3.1), (-4.05 + .6 - .1, .1, 1.55), wall); box('row2', (7, .25, 3.1), (4.55 + .0, .1, 1.55), wall); box('over', (1.15, .25, .95), (.52, .1, 2.63), wall); zinc = surface('rusty_corrugated_iron', 1.4, (.75, .72, .7)); box('awn', (13, 1.5, .03), (-.4, -.62, 2.78), zinc, rot=(.16, 0, 0)); [box('post', (.07, .07, 2.6), (x, -1.25, 1.3), plain('post', (.12, .07, .04), .8)) for x in (-3.4, -.55, 1.7, 4.2)]
    prop('rollershutter_door', (-2.9, -.03, 0), 0); prop('rollershutter_door', (1.9, -.03, 0), 0); prop('portable_generator', (2.15, -.95, 0), .5); prop('metal_jerrycan', (2.75, -.8, 0), 1.1); chair(-1.05, -.85, .55); chair(-1.75, -.7, -.3); c = prop('plastic_crate_01', (-.75, -.45, 0), .2)
    p = prop('street_lamp_01', (-3.9, -4.4, 0), .4, 1.25); lamp('SPOT', (-3.8, -4.3, 4.7), 420, (1, .55, .2), .12, aim=(-2.6, -2.4, 0), angle=2.3)
    pole = plain('pole', (.05, .04, .035), .9); wire = plain('wire', (.008, .008, .01), .6)
    for x, y in ((-5.2, -1.9), (5.6, -1.7), (1.2, 5.5)): box('pole', (.17, .17, 7.5), (x, y, 3.75), pole, .02); box('arm', (1.5, .09, .11), (x + .15, y, 7.3), pole); box('arm2', (1.1, .09, .11), (x - .1, y, 6.75), pole); box('trafo', (.42, .36, .62), (x + .33, y - .1, 5.9), pole, .05); [box('ins', (.05, .05, .16), (x + .15 + k, y, 7.43), pole) for k in (-.65, -.2, .25, .65)]
    for i in range(6):
        cu = bpy.data.curves.new('wire', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .009; sp = cu.splines.new('POLY'); sp.points.add(24); z = 6.8 - (i // 3) * .55; o = (i % 3 - 1) * .6
        for k in range(25): q = k / 24; sp.points[k].co = (mix(-5.2, 5.6, q) + o, -1.8, z - (1.0 + i * .13) * 4 * q * (1 - q), 1)
        cu.materials.append(wire); link(bpy.data.objects.new('wire', cu))
    # what is seen through the door, and the light that falls out of it
    box('in_floor', (3, 3, .05), (.52, 1.7, -.02), plain('inf', (.18, .16, .14), .5)); box('in_back', (3, .1, 3), (.52, 3.1, 1.5), surface('worn_plaster_wall', 1.6, (.8, .72, .55), two_tone=((.10, .33, .36), 1.15))); box('in_l', (.1, 3, 3), (-1, 1.7, 1.5), wall); box('in_r', (.1, 3, 3), (2, 1.7, 1.5), wall); box('in_top', (3, 3, .05), (.52, 1.7, 2.9), wall)
    s = lamp('AREA', (-.75, 1.7, 1.2), 60, COOL, .9, aim=(1.4, 1.2, 1), h=.6); lamp('POINT', (.9, 1.5, 2.3), 55, WARM, .05); bulb(.52, -.55, 2.3, 26); m, _, _ = screen(HERE.parent.parent.parent / 'public/icon-512.png', 1.1); card('sign', .62, .62, m, (1.42, -.06, 2.1)); box('signbox', (.68, .06, .68), (1.42, .0, 2.1), plain('sb', (.02, .02, .02)), .01); return s
# ---------------------------------------------------------------- the shots
SHOTS = {}
def shot(secs, fps=FPS):
    def d(f): SHOTS[f.__name__.replace('_', '-')] = (f, secs, fps); return f
    return d
@shot(3.6)
def t01_street():
    fl = street(); a = Person('tolu', False); b = Person('zion', False); c = Person('mighty', False).place(.05, 1.6, 0, 2.2); d = Person('natty', False).place(1.0, 1.9, 0, 3.6); c.stand(); d.stand()
    def move(u):
        fl.data.energy = 60 * tvlight(u); a.place(mix(-2.6, -.5, u / 3.6), mix(-3.6, -2.2, u / 3.6), 0, math.radians(125)); a.stand(u * 6.3); b.place(mix(-3.5, -1.35, u / 3.6), mix(-3.9, -2.45, u / 3.6), 0, math.radians(125)); b.stand(u * 6.1 + 1.4); q = ease(u / 3.6) if u < 3.6 else 1
        look((mix(1.5, 1.05, q), mix(-8.6, -7.7, q), 1.35), (.05, 0, mix(2.25, 2.0, q)), 30, (.3, -1.8, 1), 2.0, t=u)
    return move
@shot(3.4)
def t02_arrive():
    r = Room(tv=False, warm=7); box('ground', (14, 9, .1), (0, -7, -.06), surface('dirt_floor', 2.6, (.6, .4, .27), wet=1)); lamp('SPOT', (.9, -6.4, 3.6), 900, (1, .55, .22), .1, aim=(.55, -2.2, .8), angle=1.5); glow = lamp('AREA', (0, 2.1, 1.0), 34, COOL, 1.2, aim=(.3, -2, 1), h=.7); g = plain('st', (1, .5, .2), emit=(1, .5, .18), power=16); bpy.ops.mesh.primitive_uv_sphere_add(radius=.11, location=(.98, -7.2, 2.55)); bpy.context.object.data.materials.append(g); box('far', (14, .2, 3), (0, -10, 1.5), surface('worn_plaster_wall', 1.8, (.4, .3, .25)))
    P = [(Person('natty'), 0, .42, -.35), (Person('specstar'), .75, .72, .95), (Person('bolu'), 1.6, .56, .25)]
    def move(u):
        glow.data.energy = 34 * tvlight(u)
        for i, (p, t0, x, x1) in enumerate(P): v = u - t0 + .55; y = -3.6 + v * 1.25; p.place(mix(x, x1, ease(prog(y, -2.3, .2))), y, 0, math.pi + (.1 if x1 < 0 else -.12) * prog(y, -2.3, -1)); p.stand(v * 6.6 + i); p.turn('Head', z=.25 * wob(u * .8 + i * 9)); p.face(smile=.5 if i != 1 else .2)
        look((-.12, 2.0, 1.42), (.42, -2.4, 1.28), 31, (.5, -1.3 + u * .35, 1.3), 1.7, t=u)
    return move
@shot(2.4)
def t03_hands():
    r = Room(warm=10); p = Person('onome').place(0, .1, 0, math.pi); chair(0, .15, math.pi); g = pad()
    def move(u):
        r.play(u + .5, .95); p.sit(.3); [p.turn(f'{s}HandThumb{i}', x=.16 * wob(u * 7 + k * 40 + i * 5), z=.2 * wob(u * 8 + k * 70)) for k, s in enumerate(('Left', 'Right')) for i in (2, 3)]; hold(g, p, .1 + .03 * wob(u * 3)); c = g.location
        look((c.x + .16, c.y + .36, c.z + .27), (c.x, c.y - .01, c.z + .005), 46, c + Vector((0, .01, .03)), 2.0, t=u)
    return move
@shot(2.7)
def t04_backs():
    r = Room(warm=12); names = [('tolu', -1.2, .05), ('zion', -.4, -.25), ('natty', .42, -.2), ('bolu', 1.22, .1)]; P = [(Person(n, False).place(x, y, 0, math.pi - x * .16), i) for i, (n, x, y) in enumerate(names)]; [chair(x, y - .02, math.pi - x * .16) for _, x, y in names]
    def move(u):
        r.play(u + 1)
        for p, i in P: p.sit(.12 + .28 * ease(prog(u, 1.1 + i * .12, 2.1 + i * .12)) + .03 * wob(u + i * 9)); p.turn('Head', z=.12 * wob(u * .8 + i * 11), y=.05 * wob(u + i * 5))
        q = u / 2.7; look((mix(.25, .1, q), mix(-2.15, -1.8, q), 1.62), (0, 1.6, .98), 27, (0, -.1, 1.1), 2.4, t=u)
    return move
def _scream(names, seed, cam, secs):
    r = Room(warm=16); P = [(Person(n).place(x, y, 0, math.pi - rot), sd) for n, x, y, rot, sd in names]; [chair(x + .08, y - .55, math.pi + rot * .5) for n, x, y, rot, sd in names[:4]]
    def move(u):
        r.play(u + 2, 1.05 + .9 * math.exp(-u * 3))
        for p, sd in P: p.cheer(u + (.04 * sd), sd * 1.7 + seed, both=sd % 3 != 1)
        k = math.exp(-u * 1.4); a, b, l = cam; look(Vector(a) + Vector((wob(u * 9), 0, wob(u * 8 + 9))) * .05 * (k + .25), Vector(b) + Vector((wob(u * 7 + 40), 0, wob(u * 9 + 70))) * .07 * (k + .25), l, (0, -.2, 1.5), 2.2, t=u * 2, shake=2)
    return move
@shot(2.3, 30)
def t05_scream(): return _scream([('onome', -.55, .15, .1, 0), ('natty', .35, .3, -.15, 1), ('tolu', -1.35, -.35, .3, 2), ('mighty', 1.2, -.25, -.3, 3), ('bolu', -.15, -.8, 0, 4), ('zion', .8, -1.0, -.1, 5)], 0, ((.1, 1.88, 1.35), (0, -.6, 1.62), 27), 2.3)
@shot(.6, 30)
def h_scream2(): return _scream([('specstar', .1, .45, -.1, 1), ('zion', -.8, .1, .3, 2), ('bolu', .95, .0, -.35, 0), ('natty', -.2, -.7, .1, 3)], 3, ((-.95, 1.7, 1.15), (.1, .1, 1.62), 30), 1.1)
def _portrait(name, side, secs, act=None, cam=(0, 0), lean=.16, back=None, lens=74, push=.10):
    r = Room(warm=20); p = Person(name).place(.35 * side, -.35, 0, math.pi - .10 * side); chair(.35 * side, -.37, math.pi); extra = []
    for i, (n, x, y) in enumerate(back or ()): e = Person(n, False).place(x, y, 0, math.pi + .2 * (i * 2 - 1)); chair(x, y - .02, math.pi + .2 * (i * 2 - 1)); extra.append(e)
    r.glow.data.color = (.55, .75, 1); r.glow.location = (-1.5 * side, 1.15, 1.35); r.glow.rotation_euler = (Vector((.35 * side, -.4, 1.2)) - Vector(r.glow.location)).to_track_quat('-Z', 'Y').to_euler(); r.warm.location = (1.6 * side, -1.5, 1.9); lamp('AREA', (1.35 * side, -1.75, 1.75), 26, WARM, .5, aim=(.35 * side, -.4, 1.25))
    p.sit(lean, hands=False); h = p.bone('Head') + Vector((0, .02, .07))
    def move(u):
        r.play(u + 3, .85); br = math.sin(u * 1.7); p.sit(lean, hands=False, breathe=br); bl = 1 if (u * .31 + .2 * side) % 1 < .03 else 0; p.turn('Head', x=.012 * br, z=.02 * wob(u * .5)); p.face(blink=bl)
        for i, e in enumerate(extra): e.sit(.2 + .04 * wob(u + i * 7), hands=i == 0); e.turn('Head', z=.3 * wob(u * .7 + i * 20))
        if act: act(p, u)
        q = ease(u / secs); look((h.x - .22 * side + cam[0], h.y + mix(1.5, 1.5 - push * 2.6, q), h.z + .02 + cam[1]), (h.x + .015 * side, h.y, h.z - .06), lens, (h.x, h.y + .09, h.z + .02), 1.8, t=u)
    return move
@shot(4.0, 10)
def t06_specstar(): return _portrait('specstar', 1, 4.0, lambda p, u: p.turn('Head', x=.10 - .10 * ease(prog(u, .4, 1.6))))
@shot(7.8, 10)
def t07_onome(): return _portrait('onome', -1, 7.8, lambda p, u: (p.turn('Head', x=-.03, z=.05 * ease(prog(u, 5.2, 6.4)))), push=.15)
@shot(3.3, 10)
def t08_smile(): return _portrait('specstar', 1, 3.3, lambda p, u: (p.turn('Head', y=.09 * ease(prog(u, .5, 1.5)), x=-.03 * ease(prog(u, .5, 1.5))), p.face(smile=1.0 * ease(prog(u, .45, 1.35)))), lens=84)
@shot(1.7)
def t09_room():
    r = Room(warm=22); seats = [('specstar', -.40, .12), ('mighty', .42, .10), ('zion', -.78, -.78), ('tolu', .02, -.72), ('bolu', .80, -.80)]; up = [('natty', -.42, -1.55), ('onome', .44, -1.6)]; P = [Person(n).place(x, y, 0, math.pi + x * .15) for n, x, y in seats + up]; [chair(x, y - .02, math.pi + x * .15) for _, x, y in seats]
    def move(u):
        r.play(u, .85)
        for i, p in enumerate(P): p.sit(.14 + .03 * wob(u + i * 7), hands=i % 2 == 0) if i < 5 else p.stand(); p.turn('Head', x=-.04, z=(.5 if i % 2 else -.5) * ease(prog(u, .75 + i * .06, 1.25 + i * .06)) * (.4 + .6 * abs(wob(i * 3.3)))); p.face(smile=.7 * ease(prog(u, .7 + i * .05, 1.2)))
        look((0, 1.95, 1.45), (0, -.6, 1.04), 25, (0, -.1, 1.1), 3.2, t=u)
    return move
def _talk(seed, laugh=0):
    def act(p, u):
        env = prog(u, .12, .3) * (1 - prog(u, 1.75, 2.0)); o = max(0, .42 + .5 * wob(u * 8.5 + seed)) * env; p.face(open=o, smile=.25 + laugh * ease(prog(u, 1.1, 1.7))); p.turn('Head', x=.07 * wob(u * 3 + seed) * env, y=.06 * wob(u * 1.6 + seed), z=.14 * wob(u * 1.4 + seed + 9)); k = ease(prog(u, .2, .6)) * (1 - ease(prog(u, 1.7, 2.1))); s = 'Right' if int(seed) % 2 else 'Left'; d = -1 if s == 'Right' else 1
        p.aim(s + 'Arm', (d * .3, mix(-.3, -.5, k), -1)); p.aim(s + 'ForeArm', (d * mix(-.1, .15, k), -1, mix(-.25, .75 + .3 * wob(u * 4 + seed), k))); p.palm(s, (d * .1, -1, mix(-.35, .7, k)), (-d * .6, mix(0, -.2, k), mix(-1, .3, k))); p.curl(s, mix(.25, .45, k), .2)
    return act
@shot(2.2)
def t10_natty(): return _portrait('natty', 1, 2.2, _talk(3, .7), back=[('tolu', -1.3, -1.5), ('zion', -.45, -1.75)], lens=60)
@shot(2.2)
def t11_bolu(): return _portrait('bolu', -1, 2.2, _talk(14, .3), back=[('specstar', .5, -1.7), ('mighty', 1.35, -1.5)], lens=60)
@shot(2.2)
def t12_zion(): return _portrait('zion', 1, 2.2, _talk(25, .9), back=[('onome', -1.25, -1.45), ('natty', -.5, -1.8)], lens=60)
@shot(2.2)
def t13_tolu(): return _portrait('tolu', -1, 2.2, _talk(36, .2), back=[('bolu', .45, -1.75), ('zion', 1.3, -1.5)], lens=60)
@shot(2.2)
def t14_mighty(): return _portrait('mighty', 1, 2.2, _talk(47, .8), back=[('specstar', -1.3, -1.5), ('tolu', -.45, -1.75)], lens=60)
@shot(8.0, 10)
def t15_vincent():
    r = Room(tv=False, warm=0); world((.05, .07, .15), .02); p = Person('vincent').place(0, -.95, 0, math.pi); chair(0, -.97, math.pi); chair(-1.55, -1.7, .5); chair(1.5, -1.55, -.7); chair(1.75, -.3, -1.3); bulb(0, -.85, 2.28, 0); lamp('SPOT', (0, -.85, 2.2), 120, (1, .68, .38), .05, aim=(0, -.9, 0), angle=1.75); lamp('AREA', (0, -.8, 2.75), 5, WARM, .3, aim=(0, -.8, 0)); lamp('AREA', (.9, 1.2, 1.5), 7, COOL, .8, aim=(0, -.9, 1)); g = pad()
    def move(u):
        up = ease(prog(u, 5.7, 6.7)); br = math.sin(u * 1.5); p.sit(mix(.34, .24, up), breathe=br); p.turn('Neck', x=mix(.25, 0, up)); p.turn('Head', x=mix(.42, -.02, up), y=.02 * wob(u * .4)); p.face(blink=1 if 4.1 < u < 4.25 or 7.0 < u < 7.12 else 0, smile=.45 * ease(prog(u, 6.9, 7.7))); hold(g, p, .25); q = u / 8; look((mix(.12, 0, q), mix(1.55, .75, ease(q)), mix(1.08, 1.12, q)), (0, -.8, mix(1.14, 1.0, q)), 34, (0, -.95, 1.1), 2.0, t=u, shake=.5)
    return move
def _desk():
    world((.08, .10, .2), .05); t = surface('wood_table_worn', .9, (.62, .45, .33), .8); box('top', (3, 3, .06), (0, 0, -.03), t); lamp('AREA', (-.75, .75, .6), 5, COOL, .5, aim=(0, 0, 0)); lamp('AREA', (.9, .55, .8), 6.5, WARM, .3, aim=(0, 0, 0)); g = pad(); g.location = (.27, .235, 0); g.rotation_euler = (0, 0, -.5); return g
def _phone():
    root = link(bpy.data.objects.new('phone', None)); b = box('case', (.0755, .1585, .0085), (0, 0, 0), plain('case', (.012, .013, .016), .28, .6), .0036, segs=5); v = b.modifiers[0]; b2 = box('rim', (.0765, .1595, .0045), (0, 0, 0), plain('rim', (.25, .26, .28), .25, 1), .002); m, t, e = screen(SCREENS / 'phone.png', 1.0); s = card('scr', .0705, .1535, m, (0, 0, .00435), (-math.pi / 2, 0, 0)); cam = box('cams', (.034, .036, .003), (.016, .053, -.005), plain('cams', (.02, .021, .026), .2), .0014); L = plain('lens', (.002, .002, .004), .05, coat=1)
    for x, y in ((.024, .062), (.024, .045), (.009, .053)): bpy.ops.mesh.primitive_cylinder_add(radius=.0062, depth=.004, location=(x, y, -.0068)); o = bpy.context.object; o.data.materials.append(L); o.parent = root
    gl = lamp('AREA', (0, 0, .012), .35, (.55, .68, 1), .07, h=.15); gl.rotation_euler = (math.pi, 0, 0)
    for o in (b, b2, s, cam, gl): o.parent = root
    return root, e, gl
def _call(flip=None, ring=False, decline=None, secs=5.6):
    g = _desk(); ph, e, gl = _phone(); hand = Person('zion', False) if flip or decline else None
    def move(u):
        dead = decline is not None and u > decline; buzz = (not dead) if ring else (.5 < u < 1.55 or 1.95 < u < 2.95); q = ease(prog(u, flip, flip + .42)) if flip else 0; j = math.sin(u * 160) * .0011 if buzz else 0; ang = q * math.pi; ph.rotation_euler = (0, ang, .10 + (math.sin(u * 137) * .008 if buzz else 0)); ph.location = (-.02 + j + .03 * math.sin(ang), 0, .0055 + abs(math.sin(ang)) * .046 + .003 * q); on = 0 if dead or q > .98 else 1; e.inputs['Strength'].default_value = 1.15 * on; gl.data.energy = .35 * on
        if hand:
            t0 = flip if flip else decline; r = ease(prog(u, t0 - .75, t0 - .05)) * (1 - ease(prog(u, t0 + (.55 if flip else .12), t0 + (1.5 if flip else .7)))); hand.reset(); d = Vector((-.62, .62, -.28)) if flip else Vector((-.30, .9, -.34)); hand.aim('RightShoulder', d); hand.aim('RightArm', d); hand.aim('RightForeArm', d); hand.palm('Right', d + Vector((0, 0, .05)), (-.35, -.1, -1)); hand.curl('Right', .22, .15) if flip else hand.curl('Right', 1.2, .5, only=('Middle', 'Ring', 'Pinky'))
            tip = hand.at('RightHandMiddle3' if flip else 'RightHandIndex3').translation; goal = Vector((.045 + .02 * math.sin(ang), -.005, .028 + .035 * math.sin(ang))) if flip else Vector((-.034, -.052, .014)); hand.root.location = goal - tip + (1 - r) * Vector((.30, -.42, .22))
        look((.03, -.13 + .012 * u / secs, .42 - .035 * u / secs), (.005, .012, 0), 40, (0, -.01, .005), 2.8, t=u, shake=.18)
    return move
@shot(5.6)
def t16_phone(): return _call(flip=3.2)
@shot(1.1)
def h_ring(): return _call(ring=True, secs=1.1)
@shot(1.1)
def h_decline(): return _call(ring=True, decline=.8, secs=1.1)
@shot(.6, 30)
def h_controller():
    g = _desk(); g.location = (.9, .9, 0); p = pad()
    def move(u): q = prog(u, 0, .13); b = abs(math.sin(prog(u, .13, .42) * math.pi)) * math.exp(-u * 3); p.location = (mix(.05, 0, q), mix(-.05, 0, q), .24 * (1 - q * q) + .022 * b); p.rotation_euler = (mix(.5, 0, q) + .12 * b, mix(-.3, 0, q) - .1 * b, .35 + .25 * q); k = math.exp(-max(0, u - .13) * 10) * (u > .13); look((.05, -.36, .52), (0, .01, .0), 38, (0, 0, .01), 2.4, t=u + wob(u * 40) * k, shake=.4 + 3 * k)
    return move
def _goal(side, secs=.6):
    world((.02, .035, .09), .5); grass = surface('dirt_floor', 1.2, (.03, .20, .02), 1.0); box('pitch', (60, 40, .1), (0, 0, -.05), grass); wh = plain('post', (.85, .85, .85), .35); L = plain('line', (.75, .75, .75), .8); box('goal line', (30, .12, .004), (0, 6, .002), L); box('six', (18.3, .12, .004), (0, .5, .002), L); [box('p', (.12, .12, 2.5), (x, 6, 1.25), wh, .05) for x in (-3.72, 3.72)]; box('bar', (7.56, .12, .12), (0, 6, 2.5), wh, .05)
    me = bpy.data.meshes.new('net'); nx, nz = 62, 21; v0 = [Vector((mix(-3.7, 3.7, i / nx), 7.7 - .7 * (k / nz) ** 2, 2.5 * k / nz)) for k in range(nz + 1) for i in range(nx + 1)]; me.from_pydata(v0, [(k * (nx + 1) + i, k * (nx + 1) + i + 1) for k in range(nz + 1) for i in range(nx)] + [(k * (nx + 1) + i, (k + 1) * (nx + 1) + i) for k in range(nz) for i in range(nx + 1)], []); net = link(bpy.data.objects.new('net', me)); sk = net.modifiers.new('s', 'SKIN'); net.modifiers.remove(sk); gn = net.modifiers.new('w', 'NODES'); ng = bpy.data.node_groups.new('tube', 'GeometryNodeTree'); ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry'); N, K = ng.nodes.new, ng.links.new; a, b, c, d, f, sm = N('NodeGroupInput'), N('GeometryNodeMeshToCurve'), N('GeometryNodeCurveToMesh'), N('GeometryNodeCurvePrimitiveCircle'), N('NodeGroupOutput'), N('GeometryNodeSetMaterial'); d.inputs['Resolution'].default_value = 4; d.inputs['Radius'].default_value = .009; sm.inputs['Material'].default_value = plain('net', (.8, .8, .8), .7); K(a.outputs[0], b.inputs[0]); K(b.outputs[0], c.inputs[0]); K(d.outputs[0], c.inputs[1]); K(c.outputs[0], sm.inputs[0]); K(sm.outputs[0], f.inputs[0]); gn.node_group = ng
    st = plain('stand', (.02, .025, .05), .9); box('stand', (70, 1, 11), (0, 15, 5), st); r = random.Random(2); cols = [plain(f'f{i}', c, .8, emit=c, power=.05) for i, c in enumerate([(.22, .05, .05), (.04, .08, .28), (.2, .2, .2), (.05, .05, .06)])]
    for m in cols: vs = [(r.uniform(-24, 24), 14.3, r.uniform(1.2, 9.5)) for _ in range(1500)]; me2 = bpy.data.meshes.new('crowd'); q = [(x + dx, y, z + dz) for x, y, z in vs for dx, dz in ((-.1, -.14), (.1, -.14), (.07, .14), (-.07, .14))]; me2.from_pydata(q, [], [(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 3) for i in range(len(vs))]); me2.materials.append(m); link(bpy.data.objects.new('crowd', me2))
    for x in (-14, 14): lamp('AREA', (x, -4, 14), 2300, (.86, .93, 1), 3, aim=(0, 6, 1))
    lamp('AREA', (0, 11, 13), 1500, (.8, .9, 1), 3, aim=(0, 4, 0)); k = Person('tolu', False); nt = next(o for o in k.rig.children_recursive if 'casual' in o.name).data.materials[0].node_tree; [setattr(n.inputs['A'], 'default_value', (.8, .55, .02, 1)) for n in nt.nodes if n.type == 'MIX' and not n.inputs['A'].links]; bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=.13); ball = bpy.context.object; ball.data.shade_smooth(); bm = plain('ball', (.9, .9, .9), .35); ball.data.materials.append(bm); tx = side * 2.7
    vt = bm.node_tree.nodes.new('ShaderNodeTexVoronoi'); vt.inputs['Scale'].default_value = 11; rp = bm.node_tree.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].color = (.02, .02, .05, 1); rp.color_ramp.elements[0].position = .16; rp.color_ramp.elements[1].position = .2; rp.color_ramp.elements[1].color = (.9, .9, .9, 1); bm.node_tree.links.new(vt.outputs[0], rp.inputs[0]); bm.node_tree.links.new(rp.outputs[0], next(n for n in bm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'])
    def move(u):
        q = prog(u, 0, .24); hit = prog(u, .22, .34) * math.exp(-max(0, u - .34) * 4); p = Vector((mix(-side * 1.4, tx, q), mix(-4.5, 7.35, q), mix(.2, 1.95, q) + .5 * math.sin(q * math.pi))); fall = max(0, u - .32); p += Vector((0, .35 * hit - .5 * fall, -5 * fall * fall)); ball.location = p; ball.rotation_euler = (u * 30, u * 9, 0)
        for i, v in enumerate(me.vertices): d = math.exp(-((v0[i].x - tx) ** 2 + (v0[i].z - 1.95) ** 2) / .5) * hit; v.co = v0[i] + Vector((0, .75 * d, .12 * d))
        me.update(); r = ease(prog(u, .04, .40)); k.reset(); k.place(side * 1.75 * r, 5.4, .35 * r * (1 - .5 * prog(u, .4, .6)), 0); k.root.rotation_euler = (0, side * 1.15 * r, 0)
        for s, d in (('Left', 1), ('Right', -1)): k.aim(s + 'Arm', (d * .35 * (1 - r) + side * .12, -.15, mix(-.4, 1, r))); k.aim(s + 'ForeArm', (d * .1, -.35, 1)); k.aim(s + 'UpLeg', (d * .25, -.35 * (1 - r), -1)); k.aim(s + 'Leg', (d * .1, .35, -1))
        look((-side * 1.6, -6.2, 1.15), (tx * .45, 6.5, 1.55), 40, (tx * .6, 6.0, 1.5), .5, t=u, shake=1.5)
    return move
@shot(.6, 30)
def h_goal1(): return _goal(1)
@shot(.6, 30)
def h_goal2(): return _goal(-1)
def _score(n):
    r = Room(warm=9); r.tvn.image = image(SCREENS / f'{n}.png'); P = [Person(a, False).place(x, .72, 0, math.pi) for a, x in (('vincent', -.62), ('specstar', .66))]; [chair(x, .7, math.pi) for x in (-.62, .66)]; [p.sit(.1) for p in P]
    def move(u): r.glow.data.energy = 40; look((.02, -.35 + u * .22, 1.12), (0, 2.0, 1.03), 40, (0, 2, 1.03), 2.6, t=u, roll=.015)
    return move
for _n in ('s15', 's99', 's106', 's112'): SHOTS['h-' + _n] = ((lambda n: lambda: _score(n))(_n), .6, 15)
# ---------------------------------------------------------------- render
def setup(w, h, samples):
    r = S.render; r.engine = 'CYCLES'; c = S.cycles; c.device = 'CPU'; c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = .2; c.adaptive_min_samples = 4; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_quality = 'FAST'; c.max_bounces = 4; c.diffuse_bounces = 2; c.glossy_bounces = 2; c.transmission_bounces = 2; c.transparent_max_bounces = 6; c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 3; c.blur_glossy = 1; r.use_persistent_data = True; r.threads_mode = 'FIXED' if os.environ.get('THREADS') else 'AUTO'; r.threads = int(os.environ.get('THREADS', 4)); r.resolution_x, r.resolution_y = w, h; r.resolution_percentage = 100; r.image_settings.file_format = 'JPEG'; r.image_settings.quality = 95; S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = .85
def clear(): ALL.clear(); [bpy.data.objects.remove(o) for o in list(bpy.data.objects) if o != CAM]; bpy.data.orphans_purge(do_recursive=True)
if __name__ == '__main__':
    clear(); mode, args = sys.argv[1], sys.argv[2:]
    if mode == 'stills':
        out = HERE / 'look'; out.mkdir(exist_ok=True)
        for a in args:
            n, t = a.split('='); clear(); t0 = time.time(); mv = SHOTS[n][0](); t1 = time.time(); setup(*[int(x) for x in os.environ.get('SIZE', '324,576,20').split(',')]); mv(float(t)); [p.flush() for p in ALL]; S.render.filepath = str(out / f'{n}-{t}.jpg'); bpy.ops.render.render(write_still=True); print(f'LOOK {n} build {t1 - t0:.1f}s render {time.time() - t1:.1f}s', flush=True)
    else:
        for a in args:  # shot, or shot:20 for its first 20 frames only
            n, _, cap = a.partition(':'); f, secs, fps = SHOTS[n]; out = HERE / 'frames' / n; out.mkdir(parents=True, exist_ok=True); N = math.ceil(secs * fps) + 1; todo = [i for i in range(min(N, int(cap or N))) if not (out / f'{i + 1:05d}.jpg').exists()]
            if not todo: continue
            clear(); mv = f(); setup(W, H, int(os.environ.get('SAMPLES', 8))); t0 = time.time()
            for i in todo: mv(i / fps); [p.flush() for p in ALL]; S.render.filepath = str(out / 'tmp.jpg'); bpy.ops.render.render(write_still=True); os.replace(out / 'tmp.jpg', out / f'{i + 1:05d}.jpg')
            print(f'DONE {n} {len(todo)} frames {(time.time() - t0) / len(todo):.2f}s each', flush=True)
