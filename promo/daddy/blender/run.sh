#!/bin/bash
# film.py with its Python, assets and Blender user folder. FILM_HOME holds the downloads made by setup.sh (not in the repo).
export FILM_HOME=${FILM_HOME:-$HOME/.cache/overnight-film}; export BLENDER_USER_RESOURCES=$FILM_HOME/bluser FILM_ASSETS=$FILM_HOME/assets
exec "$FILM_HOME/bl/bin/python" "$(dirname "$0")/film.py" "$@" 2>&1 | grep -vE 'Saved|Deprecat|use_nodes|CUEW|OBJ import|mpfb\.|WARNING: Could not register|\[INFO|\[WARN|^\s*$|glTF|Data are|INFO:'
