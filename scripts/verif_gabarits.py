#!/usr/bin/env python3
"""Vérifie sur un VRAI openEMS que chaque gabarit d'antenne résonne où il le promet.

    python3 scripts/verif_gabarits.py              les 7 gabarits à 2,45 GHz (le plus court)
    python3 scripts/verif_gabarits.py --tout       les mêmes à 433, 868 et 5800 MHz aussi (plusieurs heures)
    python3 scripts/verif_gabarits.py mifa-868 ifa-2450     seulement ceux-là
    python3 scripts/verif_gabarits.py --fabricants   des antennes dont la mesure est publiée (heures)
    python3 scripts/verif_gabarits.py --candidats    ce que la recherche propose en premier : coins, cartes minces ou
                                                     petites, films souples (1 à 2 h). À relancer après tout changement de formule.

Ne touche ni au serveur déjà ouvert ni à vos projets : le script lance SA copie du serveur sur un
autre port (8733), avec un dossier de projets temporaire, et l'arrête à la fin. Les documents
simulés sont dans scripts/verif_gabarits/ : chaque gabarit posé avec ses cotes d'usine sur un
FR-4 1,6 mm 2 couches, bande simulée 0,6 à 1,5 fois la fréquence visée, maillage d'usine.
Le rapport est écrit à côté : scripts/verif_gabarits/rapport.txt — c'est lui qu'il faut renvoyer.

Un seul calcul à la fois : ne lancez pas de recherche pendant ce temps, elle fausserait les durées.
"""
import json, math, os, subprocess, sys, tempfile, time, urllib.request

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(ICI)
CAS = os.path.join(ICI, "verif_gabarits")
FABRICANTS = os.path.join(ICI, "validation_fabricants")
CANDIDATS = os.path.join(ICI, "verif_candidats")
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


def creux(s, seuil):
    """Les indices des minimums locaux de s sous le seuil."""
    return [i for i in range(1, len(s) - 1) if s[i] <= seuil and s[i - 1] > s[i] <= s[i + 1]]


def lire(nom, cible, r):
    """Une ligne de verdict pour un résultat du solveur."""
    f, s, zr, zi = r.get("f") or [], r.get("s11_db") or [], r.get("z_re") or [], r.get("z_im") or []
    if len(f) < 3 or len(zi) != len(f):
        return f"{nom:15s} PAS DE COURBE ({r.get('diagnostic') or 'résultat vide'})"
    # le creux adapté le plus proche de la cible : un patch de 5,8 GHz en a un second, plus profond, à 8,6 GHz
    k = min(creux(s, -10), key=lambda i: abs(f[i] / 1e6 - cible), default=min(range(len(s)), key=lambda i: s[i]))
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


def bandes(f, s, seuil=-10.0):
    """Les plages où s passe sous le seuil : [(début, fin)], bords pris sur les points."""
    plages, debut = [], None
    for i, v in enumerate(list(s) + [0.0]):
        if v < seuil and debut is None:
            debut = f[i]
        elif v >= seuil and debut is not None:
            plages.append((debut, f[i - 1]))
            debut = None
    return plages


# Les objectifs face aux fabricants : (visé, maximum accepté), en %
TOL_F0, TOL_BANDE, TOL_GAIN = (2, 3), (25, 40), (1, 2)


def note(ecart, tol):
    return "OK" if abs(ecart) <= tol[0] else ("acceptable" if abs(ecart) <= tol[1] else "HORS TOLÉRANCE")


def adapter(r, c):
    """Le S11 simulé, en dB, une fois ajoutée l'adaptation du fabricant : (« serie » ou « parallele », farads) ou rien."""
    s = []
    for v, a, b in zip(r["f"], r["z_re"], r["z_im"]):
        z = complex(a, b)
        if c:
            y = 2j * math.pi * v * c[1]
            z = z + 1 / y if c[0] == "serie" else 1 / (1 / z + y)
        s.append(20 * math.log10(max(abs((z - 50) / (z + 50)), 1e-6)))
    return s


def comparer(nom, mesure, r):
    """Une ligne par bande mesurée sous -10 dB : son centre mesuré contre le creux ou la bande simulés
    les plus proches. L'adaptation du fabricant (un condensateur) est ajoutée à l'impédance simulée."""
    f = [v / 1e6 for v in r.get("f") or []]
    if len(f) < 3 or len(r.get("z_im") or []) != len(f):
        return f"{nom:10s} PAS DE COURBE ({r.get('diagnostic') or 'résultat vide'})"
    s = adapter(r, mesure.get("condensateur"))
    if mesure.get("creux_mhz"):                  # un article ne donne souvent que la fréquence du creux
        lignes, vus = [], creux(s, -4)
        for m in mesure["creux_mhz"]:
            i = min(vus, key=lambda k: abs(f[k] - m), default=None)
            ecart = 0 if i is None else (f[i] / m - 1) * 100
            lignes.append(f"{nom:10s} mesuré creux à {m:.0f} MHz | " + ("RIEN de simulé sous -4 dB" if i is None else
                          f"simulé creux {s[i]:.1f} dB à {f[i]:.0f} | écart {ecart:+5.1f} % {note(ecart, TOL_F0)}"))
        return "\n".join(lignes)
    simulees = [((a + b) / 2, f"{a:.0f}-{b:.0f}", b - a) for a, b in bandes(f, s)]
    simulees += [(f[i], f"creux {s[i]:.1f} dB", 0) for i in creux(s, -4) if s[i] >= -10]
    lignes = []
    for a, b in bandes(mesure["f_mhz"], mesure["s11_db"]):
        centre = (a + b) / 2
        if not simulees:
            lignes.append(f"{nom:10s} mesuré {a:.0f}-{b:.0f} MHz | RIEN de simulé sous -4 dB")
            continue
        v, quoi, large = min(simulees, key=lambda x: abs(x[0] - centre))
        ecart = (v / centre - 1) * 100
        lignes.append(f"{nom:10s} mesuré {a:.0f}-{b:.0f} MHz (centre {centre:.0f}) | simulé {quoi} (centre {v:.0f}) "
                      f"| écart {ecart:+5.1f} % {note(ecart, TOL_F0)} "
                      f"| bande {large:.0f} pour {b - a:.0f} MHz, {(large / (b - a) - 1) * 100:+.0f} % {note((large / (b - a) - 1) * 100, TOL_BANDE)}")
    return "\n".join(lignes)


def directivite_max(contour, mhz):
    """Harrington : ce qu'une antenne sans superdirectivité tient dans la sphère qui entoure la carte, en dBi."""
    kr = math.hypot(max(contour[::2]) - min(contour[::2]), max(contour[1::2]) - min(contour[1::2])) * math.pi * mhz / 299792.458
    return 10 * math.log10(kr * kr + 2 * kr)


def comparer_gain(nom, mesure, g, r, nf, contour=None):
    """Gain réalisé et puissance rayonnée (rendement, désadaptation comprise) à la fréquence de la mesure."""
    if not nf or nf.get("gain_dbi") is None or not r.get("f"):
        return f"{nom:10s} {g['mhz']} MHz | PAS DE CHAMP LOINTAIN"
    i = min(range(len(r["f"])), key=lambda k: abs(r["f"][k] - nf["f"]))
    perte = 10 * math.log10(max(1 - 10 ** (adapter(r, mesure.get("condensateur"))[i] / 10), 1e-6))
    gain, prad = nf["gain_dbi"] + perte, nf["gain_dbi"] - nf["dmax_dbi"] + perte
    mesuree = 10 * math.log10(g["rendement_pct"] / 100)
    d, borne = g["gain_dbi"] - mesuree, directivite_max(contour, g["mhz"]) if contour else math.inf
    alerte = f" | MESURE SUSPECTE : directivité {d:.1f} dBi, une carte de cette taille n'en permet que {borne:.1f}" if d > borne else ""
    return (f"{nom:10s} {nf['f'] / 1e6:.0f} MHz sans câble | gain {gain:.1f} pour {g['gain_dbi']:.1f} dBi, "
            f"{gain - g['gain_dbi']:+.1f} dB {note(gain - g['gain_dbi'], TOL_GAIN)} | puissance rayonnée {prad:.1f} pour "
            f"{mesuree:.1f} dB, {prad - mesuree:+.1f} dB {note(prad - mesuree, TOL_GAIN)}{alerte}")


def simuler(nom, mesure=None, dossier=CAS):
    doc = json.load(open(os.path.join(dossier, nom + ".json"), encoding="utf-8"))
    cible = 0.0 if mesure else float(nom.split("-")[1])
    debut = time.time()
    r = calculer(nom, doc)
    lignes = [comparer(nom, mesure, r) if mesure else lire(nom, cible, r)]
    gains = (mesure or {}).get("gain")
    if gains:                                    # un câble qui sort fausse le champ lointain : le gain se calcule sans lui
        seul = dict(doc, nf2ff={"actif": True, "f": [g["mhz"] * 1e6 for g in gains]}, primitives=[p for p in doc["primitives"] if not p.get("sort")])
        try:
            r = calculer(nom, seul)
            champs = [r.get("nf2ff")] + (r.get("nf2ff_autres") or [None] * len(gains))
            lignes += [comparer_gain(nom, mesure, g, r, nf, doc["carte"]["contour"]) for g, nf in zip(gains, champs)]
        except Exception as e:                   # la fréquence, déjà calculée, se garde
            lignes.append(f"{nom:10s} gain, ERREUR : {e}")
    return "\n".join(lignes) + f" | {time.time()-debut:.0f} s"


def calculer(nom, doc):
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
                raise RuntimeError(f"{t['etat']}, {str(t.get('detail') or 'voir le journal').splitlines()[0]}")
            return t.get("resultat") or {}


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
    # une série RLC à 2,6 GHz contre une « mesure » 1 % plus haut, puis cachée derrière 2 pF en série
    rlc = {"f": f, "z_re": [45.0] * len(f), "z_im": [q[1] for q in serie]}
    faux = {"f_mhz": [2500, 2606, 2626, 2646, 2752], "s11_db": [-5, -11, -20, -11, -5]}
    assert "écart  -1.0 % OK" in comparer("x", faux, rlc), comparer("x", faux, rlc)
    derriere = dict(rlc, z_im=[x + 1 / (2 * math.pi * v * 2e-12) for x, v in zip(rlc["z_im"], f)])
    assert "écart  -1.0 % OK" in comparer("x", dict(faux, condensateur=["serie", 2e-12]), derriere)
    assert "HORS TOLÉRANCE" in comparer("x", dict(faux, f_mhz=[v * 1.1 for v in faux["f_mhz"]]), rlc)
    # un article qui ne donne que le creux ; et deux creux adaptés : celui de la cible, pas le plus profond
    assert "écart  +1.0 % OK" in comparer("x", {"creux_mhz": [2574]}, rlc), comparer("x", {"creux_mhz": [2574]}, rlc)
    deux = dict(rlc, s11_db=[-1, -12, -1, -30] + [-1] * 97)
    assert f"résonne à {f[1]/1e6:7.1f}" in lire("patch-1500", 1500.0, deux), lire("patch-1500", 1500.0, deux)
    # la même courbe des deux côtés : bande juste ; un creux simulé qui n'atteint pas -10 dB : bande nulle
    propre = {"f_mhz": [v / 1e6 for v in f], "s11_db": [s11(*q) for q in serie]}
    assert "+0 % OK" in comparer("x", propre, rlc), comparer("x", propre, rlc)
    assert "-100 % HORS TOLÉRANCE" in comparer("x", propre, dict(rlc, z_re=[14.0] * len(f)))
    # 3 dBi de gain, 5 de directivité, adapté : 3 dBi et -2 dB rayonnés ; 1,5 dB de moins que la mesure est « acceptable »
    champ = {"f": [2.6e9], "z_re": [50.0], "z_im": [0.0], "nf2ff": {"f": 2.6e9, "gain_dbi": 3.0, "dmax_dbi": 5.0}}
    ligne = comparer_gain("x", {}, {"mhz": 2600, "gain_dbi": 4.5, "rendement_pct": 63.1}, champ, champ["nf2ff"])
    assert "-1.5 dB acceptable" in ligne and "-2.0 pour -2.0 dB" in ligne and ligne.endswith("OK"), ligne
    # trois fois 50 ohms : un quart de la puissance est renvoyé, 1,25 dB de moins
    assert "gain 1.8 pour" in comparer_gain("x", {}, {"mhz": 2600, "gain_dbi": 4.5, "rendement_pct": 63.1}, dict(champ, z_re=[150.0]), champ["nf2ff"])
    # 5,1 dBi à 868 MHz : trop pour une carte de 45 x 95 mm (4,5 dBi), pas pour une de 95 x 95
    g = {"mhz": 868, "gain_dbi": 5.1, "rendement_pct": 100}
    assert "permet que 4.5" in comparer_gain("x", {}, g, champ, champ["nf2ff"], [0, 0, 45, 0, 45, 95, 0, 95])
    assert "SUSPECTE" not in comparer_gain("x", {}, g, champ, champ["nf2ff"], [0, 0, 95, 0, 95, 95, 0, 95])
    print("auto-contrôle : OK")


def main():
    if "--essai" in sys.argv:
        return essai()
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    mesures = json.load(open(os.path.join(FABRICANTS, "mesures.json"), encoding="utf-8")) if "--fabricants" in sys.argv else {}
    candidats = "--candidats" in sys.argv
    dossier = FABRICANTS if mesures else CANDIDATS if candidats else CAS
    tous = sorted(mesures) or sorted(n[:-5] for n in os.listdir(dossier) if n.endswith(".json"))
    noms = args or [n for n in tous if mesures or candidats or "--tout" in sys.argv or n.endswith("-2450")]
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
        if candidats:                            # redessinés par l'outil : sans cela on vérifierait les formules d'hier
            try:
                refaits = subprocess.run(["node", os.path.join(CANDIDATS, "documents.js"), f"http://127.0.0.1:{PORT}"]).returncode == 0
            except OSError:
                refaits = False
            if not refaits:
                lignes.append("ATTENTION : antennes non redessinées (il faut Node et Playwright), celles du dépôt sont peut-être d'avant le dernier changement.")
                print(lignes[-1])
        for nom in noms:
            try:
                ligne = simuler(nom, mesures.get(nom), dossier)
            except Exception as e:               # un cas qui échoue n'arrête pas les autres
                ligne = f"{nom:15s} ERREUR : {e}"
            print(ligne)
            lignes.append(ligne)
    except KeyboardInterrupt:
        lignes.append("Interrompu.")
    finally:
        serveur.terminate()
        rapport = os.path.join(dossier, "rapport.txt")
        open(rapport, "w", encoding="utf-8").write("\n".join(lignes) + "\n")
        print(f"\nRapport écrit : {rapport}")


if __name__ == "__main__":
    main()
