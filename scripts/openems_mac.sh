#!/bin/sh
# openEMS sur macOS, pour WEB_ANTENNA, moteur rapide compris.
#
#   ./scripts/openems_mac.sh maj            installe l'openEMS compile par GitHub (fait a chaque demarrage)
#   ./scripts/openems_mac.sh installer      compile openEMS sur ce Mac et le branche dans openEMS/
#   ./scripts/openems_mac.sh nettoyer       retire ce qui n'a servi qu'a compiler
#   ./scripts/openems_mac.sh desinstaller   retire tout, openEMS compris
#
# Rien n'est supprime sans une question. Ce qui etait deja sur le poste avant l'installation
# n'est pas propose a la suppression : `installer` note ce qu'il ajoute.
set -eu

ICI=$(cd "$(dirname "$0")/.." && pwd)       # la racine de WEB_ANTENNA
SOURCES="$HOME/openEMS-Project"             # les sources et les fichiers de compilation
PREFIXE="$HOME/opt/openEMS"                 # openEMS installe
NOTE="$PREFIXE/.ajoutes_par_web_antenna"    # les paquets Homebrew que `installer` a ajoutes
# Ne servent qu'a compiler / servent aussi a faire tourner openEMS.
POUR_COMPILER="bash cmake"
POUR_TOURNER="boost hdf5"

dire() { printf '%s\n' "$*"; }
oui() {
  printf '%s [o/N] ' "$1"
  read -r rep || rep=""
  case "$rep" in o|O|oui|Oui|y|Y) return 0 ;; esac
  return 1
}
a_brew() { brew list --formula "$1" >/dev/null 2>&1; }
# Un paquet est a nous si `installer` l'a note ; sans note (installation faite a la main), on
# demande, et seulement pour bash : cmake sert a trop d'autres choses pour etre devine.
ajoute_par_nous() {
  if [ -f "$NOTE" ]; then grep -qx "$1" "$NOTE"; else [ "$1" != cmake ]; fi
}

# Si openEMS/version.txt n'est pas la version de scripts/openems_version.txt : celle que GitHub a
# compilee (.github/workflows/openems.yml) prend sa place. L'openEMS deja la devient openEMS-ancien-1 ;
# pour y revenir : supprimer openEMS/, renommer openEMS-ancien-1 en openEMS et y creer garder.txt.
maj() {
  cd "$ICI"
  # une autre adresse : la verification automatique installe ce qu'elle vient de compiler
  source=${OPENEMS_SOURCE:-https://github.com/pilou33620/WEB_ANTENNA/releases/download/openems}
  archive=openEMS-macos-aarch64.tar.gz
  voulu=$(cat scripts/openems_version.txt)
  [ "$(cat openEMS/version.txt 2>/dev/null)" != "$voulu" ] || return 0
  [ ! -e openEMS/garder.txt ] || return 0
  dire "  Mise a jour d'openEMS disponible."
  rm -rf openEMS-neuf; mkdir openEMS-neuf
  if ! curl -fsSL --connect-timeout 10 -o openEMS-neuf/version "$source/$archive.version"; then rate "GitHub ne repond pas"; return 1; fi
  if [ "$(cat openEMS-neuf/version)" != "$voulu" ]; then
    dire "  GitHub la compile encore : elle s'installera a un prochain demarrage."
    rm -rf openEMS-neuf
    return 0
  fi
  dire "  Telechargement et installation..."
  curl -fsSL --connect-timeout 10 -o openEMS-neuf/archive "$source/$archive" \
    && curl -fsSL --connect-timeout 10 -o openEMS-neuf/empreinte "$source/$archive.sha256" || { rate "telechargement interrompu"; return 1; }
  recu=$(shasum -a 256 openEMS-neuf/archive)
  [ "${recu%% *}" = "$(cat openEMS-neuf/empreinte)" ] || { rate "empreinte de l'archive incorrecte"; return 1; }
  tar -xzf openEMS-neuf/archive -C openEMS-neuf || { rate "archive illisible"; return 1; }
  # il doit demarrer sur CE poste avant de prendre la place de l'autre
  ./openEMS-neuf/openEMS/openEMS 2>&1 | grep -q "cpu:" || { rate "le nouvel openEMS ne demarre pas sur ce Mac"; return 1; }
  if [ -e openEMS ]; then
    n=1
    while [ -e "openEMS-ancien-$n" ]; do n=$((n + 1)); done
    mv openEMS "openEMS-ancien-$n"
    dire "  L'ancien openEMS est garde dans openEMS-ancien-$n"
  fi
  mv openEMS-neuf/openEMS openEMS
  rm -rf openEMS-neuf
  dire "  openEMS est a jour."
}
rate() {
  rm -rf openEMS-neuf
  dire "  [!] openEMS n'a pas ete mis a jour ($1) : celui du poste reste en place."
}

verifier_poste() {
  [ "$(uname)" = Darwin ] || { dire "Ce script est pour macOS. Sous Linux : le paquet openEMS de la distribution."; exit 1; }
  command -v brew >/dev/null 2>&1 || { dire "Homebrew est absent : installez-le depuis https://brew.sh puis relancez."; exit 1; }
}

installer() {
  xcode-select -p >/dev/null 2>&1 || { dire "Outils Apple absents : lancez « xcode-select --install », puis relancez."; exit 1; }
  ajoutes=""
  for p in $POUR_COMPILER $POUR_TOURNER; do
    a_brew "$p" || ajoutes="$ajoutes $p"
  done
  if [ -n "$ajoutes" ]; then
    dire "Installation par Homebrew :$ajoutes"
    # shellcheck disable=SC2086
    brew install $ajoutes
  fi
  if [ ! -d "$SOURCES" ]; then
    git clone https://github.com/thliebig/openEMS-Project.git "$SOURCES"
  fi
  # La version essayee avec l'outil, moteur rapide compris : relancer « installer » y met a jour.
  version=$(cat "$ICI/scripts/openems_version.txt")
  git -C "$SOURCES" cat-file -e "$version" 2>/dev/null || git -C "$SOURCES" fetch origin
  git -C "$SOURCES" checkout -q "$version"
  git -C "$SOURCES" submodule update --init --recursive
  dire "Compilation d'openEMS (10 a 30 minutes)..."
  # Le bash de macOS (3.2) ne sait pas lancer le script d'openEMS : celui de Homebrew, si.
  (cd "$SOURCES" && "$(brew --prefix)/bin/bash" ./update_openEMS.sh "$PREFIXE" --disable-GUI)
  for p in $ajoutes; do echo "$p"; done >> "$NOTE"
  brancher
  dire ""
  dire "openEMS est pret. Relancez WEB_ANTENNA : le bouton « Lancer » doit s'allumer."
  dire "Pour liberer la place prise par la compilation : $0 nettoyer"
}

# Deux raccourcis dans openEMS/ : l'outil y regarde en premier, meme lance hors du Terminal.
brancher() {
  [ -x "$PREFIXE/bin/openEMS" ] && [ -x "$PREFIXE/bin/nf2ff" ] || { dire "openEMS ou nf2ff manque dans $PREFIXE/bin : la compilation a echoue."; exit 1; }
  mkdir -p "$ICI/openEMS"
  ln -sf "$PREFIXE/bin/openEMS" "$ICI/openEMS/openEMS"
  ln -sf "$PREFIXE/bin/nf2ff" "$ICI/openEMS/nf2ff"
  dire "Branche : $ICI/openEMS -> $PREFIXE/bin"
}

retirer_paquets() {
  for p in "$@"; do
    a_brew "$p" && ajoute_par_nous "$p" || continue
    if [ -n "$(brew uses --installed "$p" 2>/dev/null)" ]; then
      dire "  $p : garde, un autre paquet installe s'en sert."
    elif oui "  Desinstaller le paquet Homebrew « $p » ?"; then
      brew uninstall "$p"
    fi
  done
}

nettoyer() {
  dire "Ce qui n'a servi qu'a compiler openEMS :"
  if [ -d "$SOURCES" ]; then
    if oui "  Supprimer les sources $SOURCES ($(du -sh "$SOURCES" 2>/dev/null | cut -f1)) ?"; then
      rm -rf "$SOURCES"
    fi
  else
    dire "  sources : deja absentes."
  fi
  # shellcheck disable=SC2086
  retirer_paquets $POUR_COMPILER
  cache=$(brew --cache)/downloads
  if [ -d "$cache" ] && oui "  Vider les telechargements Homebrew de ces paquets ($cache) ?"; then
    for p in $POUR_COMPILER $POUR_TOURNER gcc gmp isl mpfr libmpc libaec ncurses; do
      rm -f "$cache"/*--"$p"--*
    done
  fi
  orphelins=$(brew autoremove --dry-run 2>/dev/null || true)
  if [ -n "$orphelins" ]; then
    dire "$orphelins"
    if oui "  Retirer ces dependances que plus rien n'utilise ?"; then brew autoremove; fi
  fi
  if [ -x "$PREFIXE/bin/openEMS" ]; then
    dire ""
    dire "Garde, car openEMS en a besoin pour tourner : $PREFIXE, et les bibliotheques Homebrew"
    otool -L "$PREFIXE/bin/openEMS" "$PREFIXE/bin/nf2ff" 2>/dev/null | grep "$(brew --prefix)" | awk '{print "  " $1}' | sort -u || true
    dire "Pour tout retirer, openEMS compris : $0 desinstaller"
  fi
}

desinstaller() {
  oui "Retirer openEMS de ce Mac ? WEB_ANTENNA ne pourra plus lancer de simulation." || exit 0
  for f in openEMS nf2ff; do
    if [ -L "$ICI/openEMS/$f" ]; then rm -f "$ICI/openEMS/$f"; fi
  done
  if [ -f "$ICI/openEMS/version.txt" ]; then rm -rf "$ICI/openEMS"; fi   # celui que « maj » a pose
  rmdir "$ICI/openEMS" 2>/dev/null || true
  # la note doit survivre a la suppression du dossier : on la lit avant
  if [ -f "$NOTE" ]; then cp "$NOTE" "${TMPDIR:-/tmp}/ajoutes_par_web_antenna"; fi
  if [ -d "$PREFIXE" ] && oui "  Supprimer $PREFIXE ($(du -sh "$PREFIXE" 2>/dev/null | cut -f1)) ?"; then
    rm -rf "$PREFIXE"
    rmdir "$HOME/opt" 2>/dev/null || true
  fi
  if [ -f "${TMPDIR:-/tmp}/ajoutes_par_web_antenna" ]; then NOTE="${TMPDIR:-/tmp}/ajoutes_par_web_antenna"; fi
  # shellcheck disable=SC2086
  retirer_paquets $POUR_TOURNER
  nettoyer
  rm -f "${TMPDIR:-/tmp}/ajoutes_par_web_antenna"
}

if [ "${1:-}" = maj ]; then maj; exit; fi
verifier_poste
case "${1:-}" in
  installer) installer ;;
  nettoyer) nettoyer ;;
  desinstaller) desinstaller ;;
  *) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
