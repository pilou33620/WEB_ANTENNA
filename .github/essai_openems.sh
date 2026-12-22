#!/usr/bin/env bash
# Un openEMS fraichement compile : essai_openems.sh <dossier des executables> <antenne.xml>
# L'antenne du banc de vitesse, avec l'ancien moteur puis le rapide : memes tensions, memes courants.
set -eu
bin=$1; xml=$(cat "$2"); t=$(mktemp -d); cd "$t"
"$bin/nf2ff" 2>&1 | grep -qi nf2ff || { echo "nf2ff ne demarre pas"; exit 1; }
for m in sse cpu; do
  mkdir $m; printf '%s' "$xml" > $m/antenne.xml
  (cd $m && "$bin/openEMS" antenne.xml --engine=$m -v > journal.txt 2>&1) || { tail -20 $m/journal.txt; exit 1; }
  echo "$m : $(grep 'Speed:' $m/journal.txt | tail -1)"
done
grep -q 'enabled the CPU engine' cpu/journal.txt
"$(command -v python3 || command -v python)" - <<'P'
for s in ("port_ut_1", "port_it_1"):
    a, b = ([float(l.split()[1]) for l in open(m + "/" + s) if l.strip() and l[0] != "%"] for m in ("sse", "cpu"))
    haut = max(map(abs, a)); ecart = max(abs(x - y) for x, y in zip(a, b)) / haut
    print(s, len(a), "points, ecart relatif max %.1e" % ecart)
    assert len(a) == len(b) > 3 and haut > 0 and ecart < 1e-3
P
