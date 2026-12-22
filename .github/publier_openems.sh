#!/usr/bin/env bash
# publier_openems.sh <archive> : dans la publication « openems », avec son empreinte et sa version.
set -eu
v=$(cat scripts/openems_version.txt)
note="openEMS avec le moteur rapide (--engine=cpu), compilé sans modification par .github/workflows/openems.yml. WEB_ANTENNA l'installe à son démarrage. Logiciel libre (GPL v3), sources : https://github.com/thliebig/openEMS-Project/tree/$v"
# Windows et macOS arrivent ensemble : un seul crée la publication
gh release view openems >/dev/null 2>&1 \
  || gh release create openems --title "openEMS (moteur rapide)" --prerelease --notes "$note" || true
gh release edit openems --notes "$note"
# la version en dernier : c'est elle que l'outil lit pour savoir que l'archive est prête
gh release upload openems "$1" "$1.sha256" --clobber
gh release upload openems "$1.version" --clobber
