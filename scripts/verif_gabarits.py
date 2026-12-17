#!/usr/bin/env python3
"""Vérifie sur un VRAI openEMS que chaque gabarit d'antenne résonne où il le promet.

    python3 scripts/verif_gabarits.py              les 7 gabarits à 2,45 GHz (le plus court)
    python3 scripts/verif_gabarits.py --tout       les mêmes à 868 MHz aussi (plusieurs heures)
    python3 scripts/verif_gabarits.py mifa-868 ifa-2450     seulement ceux-là

Ne touche ni au serveur déjà ouvert ni à vos projets : le script lance SA copie du serveur sur un
autre port (8733), avec un dossier de projets temporaire, et l'arrête à la fin. Les documents
simulés sont dans scripts/verif_gabarits/ : chaque gabarit posé avec ses cotes d'usine sur un
FR-4 1,6 mm 2 couches, bande simulée 0,6 à 1,5 fois la fréquence visée, maillage d'usine.
Le rapport est écrit à côté : scripts/verif_gabarits/rapport.txt — c'est lui qu'il faut renvoyer.

Un seul calcul à la fois : ne lancez pas de recherche pendant ce temps, elle fausserait les durées.
"""
import json, os, subprocess, sys, tempfile, time, urllib.request

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(ICI)
CAS = os.path.join(ICI, "verif_gabarits")
PORT = int(os.environ.get("VERIF_PORT", "8733"))
BASE = f"http://127.0.0.1:{PORT}/api/openems"
# Qui résonne en parallèle au port (pied de court-circuit) : la résonance est là où la réactance
# passe de la self à la capacité. Les autres : là où elle passe de la capacité à la self.
PARALLELE = ("ifa", "mifa")


def appel(chemin, corps=None):
    req = urllib.request.Request(BASE + chemin, data=None if corps is None else json.dumps(corps).encode(),
                                 headers={"Content-Type": "application/json", "X-WEB_ANTENNA": "1"})  # l'entête que la page envoie
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode())


def croisement(f, x, montant):
    """La fréquence où x change de signe dans le sens voulu (interpolée), et son indice."""
    for i in range(len(f) - 1):
        a, b = x[i], x[i + 1]
        if (a < 0 <= b) if montant else (a > 0 >= b):
            return f[i] + (f[i + 1] - f[i]) * a / (a - b), i
    return None, None


def lire(nom, cible, r):
    """Une ligne de verdict pour un résultat du solveur."""
    f, s, zr, zi = r.get("f") or [], r.get("s11_db") or [], r.get("z_re") or [], r.get("z_im") or []
    if len(f) < 3 or len(zi) != len(f):
        return f"{nom:15s} PAS DE COURBE ({r.get('diagnostic') or 'résultat vide'})"
    k = min(range(len(s)), key=lambda i: s[i])
    fx, i = croisement(f, zi, montant=not nom.startswith(PARALLELE))
    if s[k] <= -6 and 0 < k < len(f) - 1:
        fr, quoi, rr = f[k], "creux du S11", zr[k]
    elif fx:
        fr, quoi, rr = fx, "réactance nulle", max(zr[i], zr[i + 1])
    else:
        bout = "self" if zi[-1] > 0 else "capacité"
        return (f"{nom:15s} visé {cible:7.1f} MHz | AUCUNE RÉSONANCE entre {f[0]/1e6:.0f} et {f[-1]/1e6:.0f} MHz "
                f"(S11 min {s[k]:.2f} dB, au port une {bout} : Z = {zr[k]:.1f} {zi[k]:+.1f}j Ω)")
    ecart = (fr / 1e6 / cible - 1) * 100
    juge = "OK" if abs(ecart) <= 3 else ("à recaler" if abs(ecart) <= 10 else "MAL DIMENSIONNÉ")
    adapt = "adapté" if s[k] <= -10 else ("moyen" if s[k] <= -6 else "MAL ADAPTÉ")
    return (f"{nom:15s} visé {cible:7.1f} MHz | résonne à {fr/1e6:7.1f} MHz ({quoi}) | écart {ecart:+6.1f} % {juge:16s}"
            f"| S11 min {s[k]:6.2f} dB à {f[k]/1e6:.0f} MHz, {adapt} | R à la résonance {rr:.0f} Ω"
            + (f" | cuivre absent {r['cuivre_ignore']}" if r.get("cuivre_ignore") else ""))


def simuler(nom):
    doc = json.load(open(os.path.join(CAS, nom + ".json"), encoding="utf-8"))
    cible = float(nom.split("-")[1])
    tache = appel("/lancer", doc)
    ident, n, debut = tache["id"], 0, time.time()
    while True:
        time.sleep(3)
        t = appel(f"/journal?id={ident}&depuis={n}")
        n = t.get("n", n)
        a = t.get("avancement") or {}
        print(f"\r  {nom} : {t.get('etat')} {a.get('pourcent') or 0:5.1f} %  {time.time()-debut:5.0f} s   ", end="", flush=True)
        if t.get("etat") in ("fini", "echoue", "arrete"):
            print()
            if t["etat"] != "fini":
                return f"{nom:15s} {t['etat'].upper()} : {str(t.get('detail') or '').splitlines()[0] if t.get('detail') else 'voir le journal'}"
            return lire(nom, cible, t.get("resultat") or {}) + f" | {time.time()-debut:.0f} s"


def essai():
    """Auto-contrôle de la lecture, sans solveur : deux circuits de résonance connue."""
    f = [1.5e9 + i * 22e6 for i in range(101)]
    def s11(a, b):
        import math
        return 10 * math.log10(((a - 50) ** 2 + b * b) / ((a + 50) ** 2 + b * b))
    serie = [(45.0, 600 * (v / 2.6e9 - 2.6e9 / v)) for v in f]                      # monopôle à 2,6 GHz
    par = []
    for v in f:                                                                     # F inversé à 2,3 GHz, 900 Ω
        g, b = 1 / 900, 30 / 900 * (v / 2.3e9 - 2.3e9 / v)
        par.append((g / (g * g + b * b), -b / (g * g + b * b)))
    for nom, z, attendu in (("monopole-2450", serie, "résonne à  2600"), ("mifa-2450", par, "résonne à  2300")):
        r = {"f": f, "z_re": [q[0] for q in z], "z_im": [q[1] for q in z], "s11_db": [s11(*q) for q in z]}
        ligne = lire(nom, 2450.0, r)
        assert attendu in ligne.replace(".0 MHz (", " (").replace(".1 MHz (", " ("), ligne
    assert "MAL ADAPTÉ" in lire("mifa-2450", 2450.0, r) and "R à la résonance" in ligne
    print("auto-contrôle : OK")


def main():
    if "--essai" in sys.argv:
        return essai()
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    tous = sorted(n[:-5] for n in os.listdir(CAS) if n.endswith(".json"))
    noms = args or [n for n in tous if "--tout" in sys.argv or n.endswith("-2450")]
    inconnus = [n for n in noms if n not in tous]
    if inconnus:
        sys.exit(f"Cas inconnu(s) : {' '.join(inconnus)}. Disponibles : {' '.join(tous)}")
    binaire = os.environ.get("WEB_ANTENNA_BIN") or os.path.join(RACINE, "bin", "web_antenna")
    if not os.path.isfile(binaire):
        sys.exit(f"{binaire} introuvable : lancez l'outil une fois (demarrer_WEB_ANTENNA.sh), il s'y compile.")
    projets = tempfile.mkdtemp(prefix="verif_gabarits_")
    serveur = subprocess.Popen([binaire, "--port", str(PORT), "--local", "--sans-navigateur", "--sans-maj", "--sans-banc",
                                "--projets", projets], cwd=RACINE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    lignes = [f"Vérification des gabarits — {time.strftime('%Y-%m-%d %H:%M')} — {len(noms)} calcul(s)"]
    try:
        for _ in range(40):                      # le serveur met une seconde ou deux à écouter
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/", timeout=5).read()
                break
            except Exception:
                time.sleep(0.5)
        else:
            sys.exit(f"Le serveur de vérification ne répond pas sur le port {PORT} (déjà pris ? VERIF_PORT=8734 pour en changer).")
        for nom in noms:
            try:
                ligne = simuler(nom)
            except Exception as e:               # un cas qui échoue n'arrête pas les autres
                ligne = f"{nom:15s} ERREUR : {e}"
            print(ligne)
            lignes.append(ligne)
    except KeyboardInterrupt:
        lignes.append("Interrompu.")
    finally:
        serveur.terminate()
        rapport = os.path.join(CAS, "rapport.txt")
        open(rapport, "w", encoding="utf-8").write("\n".join(lignes) + "\n")
        print(f"\nRapport écrit : {rapport}")


if __name__ == "__main__":
    main()
