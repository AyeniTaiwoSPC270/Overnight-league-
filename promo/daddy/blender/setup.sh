#!/bin/bash
# Downloads what the 3D film needs into $FILM_HOME (about 2 GB, not in the repo): Blender as a Python module, the MPFB add-on that
# makes the people, MakeHuman's skins and clothes, and Poly Haven's props and textures. The assets are all CC0. Needs Python 3.13.
set -e
here=$(cd "$(dirname "$0")" && pwd); export FILM_HOME=${FILM_HOME:-$HOME/.cache/overnight-film}; export BLENDER_USER_RESOURCES=$FILM_HOME/bluser
mkdir -p "$FILM_HOME/dl"; cd "$FILM_HOME"
[ -x bl/bin/python ] || python3.13 -m venv bl
bl/bin/pip install -q bpy==5.3.1 numpy
[ -s dl/mpfb.zip ] || curl -fsSL -o dl/mpfb.zip https://extensions.blender.org/download/sha256:c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad/add-on-mpfb-v2.0.18.zip
echo "c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad  dl/mpfb.zip" | sha256sum -c --quiet
[ -s dl/mh_assets.zip ] || curl -fsSL -o dl/mh_assets.zip https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip
bl/bin/python "$here/setup.py"
(cd "$here" && node screens.cjs)
echo "Ready. FILM_HOME=$FILM_HOME"
