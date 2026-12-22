#!/bin/sh
# Quand GitHub n'a pas de machine macOS libre : fait sur ce Mac (Apple Silicon) le travail
# « macos-aarch64 » de workflows/binaires.yml. Archives dans target/publication/.
#   .github/publier_binaires_mac.sh            compile, emballe, essaye ; n'envoie rien
#   .github/publier_binaires_mac.sh publier    puis les envoie dans la publication « binaires »
# shortcut: la composition des archives est recopiee de binaires.yml, la changer aux deux endroits.
set -eu
cd "$(dirname "$0")/.."
RACINE=$(pwd -P)
CIBLE=aarch64-apple-darwin
NOM=macos-aarch64
PORT=${PORT_ESSAI:-8123}

stop() { echo "[X] $*" >&2; exit 1; }

case "${1:-}" in ''|publier) ;; *) sed -n '2,6p' "$0"; exit 2 ;; esac
[ "$(uname -s)-$(uname -m)" = Darwin-arm64 ] || stop "Il faut un Mac Apple Silicon."

# cargo : celui du poste, sinon celui range a cote du Web Launcher (launchers/toolchain)
if ! command -v cargo >/dev/null 2>&1; then
  if [ -x "$HOME/.cargo/bin/cargo" ]; then
    PATH="$HOME/.cargo/bin:$PATH"
  elif [ -x "$RACINE/../../../toolchain/cargo/bin/cargo" ]; then
    outils=$(cd "$RACINE/../../../toolchain" && pwd -P)
    export RUSTUP_HOME="$outils/rustup" CARGO_HOME="$outils/cargo"
    PATH="$CARGO_HOME/bin:$PATH"
  else
    stop "cargo introuvable : installer Rust (https://rustup.rs)."
  fi
  export PATH
fi

# On ne publie que ce qui est sur main : les archives portent le numero du commit.
commit=$(git rev-parse HEAD)
[ -z "$(git status --porcelain --untracked-files=no)" ] || stop "Des fichiers suivis sont modifies : les enregistrer d'abord."
if [ "${1:-}" = publier ]; then
  command -v gh >/dev/null 2>&1 || stop "gh introuvable : brew install gh, puis gh auth login."
  git fetch -q origin main
  [ "$commit" = "$(git rev-parse origin/main)" ] || stop "Ce dossier n'est pas a la version de main sur GitHub."
fi

# l'executable est public : pas de chemin personnel dedans
export RUSTFLAGS="--remap-path-prefix=$HOME=/poste"
cargo build --release --locked --bin web_antenna --target "$CIBLE"
exe="target/$CIBLE/release/web_antenna"
if strings "$exe" | grep -qF "$HOME"; then stop "L'executable contient encore des chemins de $HOME."; fi

S=target/publication
P=$S/prod/web_antenna
rm -rf "$S"
mkdir -p "$S/bin" "$P"
cp "$exe" "$S/bin/"
echo "$commit" > "$S/bin/commit"
# pris dans le commit, pas dans le dossier : aucun fichier local ne part avec
git archive -o "$S/sources.tar" "$commit" scripts demarrer_WEB_ANTENNA.sh demarrer_WEB_ANTENNA.cmd \
  README.md LICENSE index.html css js test/patch-2450.xml donnees/journal-simulations.jsonl
tar -xf "$S/sources.tar" -C "$P"
rm "$S/sources.tar"
cp -R "$S/bin" "$P/"

# sans quoi le tar de macOS ajoute des fichiers « ._ », les attributs du Mac et le nom du compte
export COPYFILE_DISABLE=1
archiver() { tar --no-xattrs --uid 0 --gid 0 --uname '' --gname '' -czf "$@"; }
archiver "$S/web_antenna-$NOM.tar.gz" -C "$S/bin" .
archiver "$S/web_antenna-prod-$NOM.tar.gz" -C "$S/prod" web_antenna
for f in "$S"/*.tar.gz; do shasum -a 256 "$f" | cut -d" " -f1 > "$f.sha256"; done

# Essai de l'archive de production, dans un dossier et un HOME neufs
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then stop "Le port $PORT est pris : relancer avec PORT_ESSAI=un autre."; fi
essai=$(mktemp -d)
serveur=""
trap '[ -z "$serveur" ] || { kill "$serveur"; wait "$serveur"; } 2>/dev/null || true; rm -rf "$essai"' EXIT
tar -xzf "$S/web_antenna-prod-$NOM.tar.gz" -C "$essai"
mkdir "$essai/maison"
(cd "$essai/web_antenna" && HOME="$essai/maison" exec bin/web_antenna --local --port "$PORT" --sans-navigateur --sans-maj) \
  > "$essai/journal" 2>&1 < /dev/null &
serveur=$!
n=0
until curl -fsS "http://127.0.0.1:$PORT/api/openems" >/dev/null 2>&1 && curl -fsS "http://127.0.0.1:$PORT/" >/dev/null 2>&1; do
  n=$((n + 1))
  if [ "$n" -ge 20 ] || ! kill -0 "$serveur" 2>/dev/null; then cat "$essai/journal"; stop "L'executable ne repond pas."; fi
  sleep 1
done
echo "  Essai reussi. Archives de ${commit} dans $S/"

if [ "${1:-}" = publier ]; then
  gh release upload binaires "$S"/web_antenna-*.tar.gz "$S"/web_antenna-*.sha256 --clobber
  echo "  Publie dans « binaires »."
else
  echo "  Rien n'a ete envoye. Pour publier : .github/publier_binaires_mac.sh publier"
fi
