"""The second half of setup.sh, run by Blender's Python from inside FILM_HOME: installs the people maker and fetches props and textures."""
import json, pathlib, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
import bpy
import addon_utils  # only exists once bpy is loaded
MODELS = 'plastic_monobloc_chair_01 rollershutter_door portable_generator lightbulb_01 WoodenTable_01 metal_jerrycan plastic_crate_01 ceiling_fan street_lamp_01'.split()
TEX = 'worn_plaster_wall dirt_floor concrete_floor_worn_001 rusty_corrugated_iron wood_table_worn painted_plaster_wall'.split(); OUT = pathlib.Path('assets')
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'asset-fetch'}), timeout=60).read()
def inside(root, p): q = (root / p).resolve(); assert q.is_relative_to(root.resolve()), p; q.parent.mkdir(parents=True, exist_ok=True); return q
def files(n): return json.loads(get(f'https://api.polyhaven.com/files/{n}'))
def model(n):
    d = OUT / n; main = d / f'{n}.gltf'
    if main.exists(): return n
    f = files(n)['gltf']; g = f['1k' if '1k' in f else sorted(f)[0]]['gltf']
    for p, i in g['include'].items(): inside(d, p).write_bytes(get(i['url']))
    inside(d, f'{n}.gltf').write_bytes(get(g['url'])); return n
def tex(n):
    f = None
    for k, s in (('Diffuse', 'diff'), ('Rough', 'rough'), ('nor_gl', 'nor')):
        p = inside(OUT / 'tex', f'{n}_{s}.jpg')
        if not p.exists(): f = f or files(n); p.write_bytes(get(f[k]['2k']['jpg']['url']))
    return n
with ThreadPoolExecutor(8) as ex: print('assets:', *ex.map(lambda a: a[0](a[1]), [(model, m) for m in MODELS] + [(tex, t) for t in TEX]))
if not any('mpfb' in a.module for a in bpy.context.preferences.addons):
    bpy.ops.extensions.package_install_files(filepath=str(pathlib.Path('dl/mpfb.zip').resolve()), repo='user_default', enable_on_install=True); bpy.ops.wm.save_userpref()
addon_utils.enable('bl_ext.user_default.mpfb')
from bl_ext.user_default.mpfb.services.locationservice import LocationService
data = pathlib.Path(LocationService.get_user_data()); data.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile('dl/mh_assets.zip') as z:
    skip = ('caucasian', 'asian', 'female', 'toon', 'fedora', 'bob', 'ponytail', 'long01', 'elegant'); keep = [n for n in z.namelist() if not any(k in n for k in skip)]
    [inside(data, n) for n in keep if not n.endswith('/')]; z.extractall(data, keep)
print('people:', len(keep), 'files')
