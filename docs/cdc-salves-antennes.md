# Cahier des charges — Salve de fabrication et salve de test des antennes

Ce document est destiné à une IA de développement qui travaille dans le dépôt **WEB_ANTENNA**. Il
se suffit à lui-même : tout ce qu'il faut savoir de l'outil y est, avec les noms exacts. Lis aussi
`README.md` (sections « Le journal des simulations », « Le modèle appris », « La fabrique de
données ») et `js/50-apprentissage.js` avant d'écrire une ligne.

---

## 1. Le but, en deux phrases

1. **Salve de fabrication** : simuler, sans personne, des dizaines de cartes tirées au hasard pour
   **chaque type d'antenne**, afin de remplir le journal dont le modèle appris se nourrit.
2. **Salve de test** : sur un **second lot de cartes, jamais vues**, mesurer si le modèle appris fait
   mieux que l'outil sans modèle, type par type, et en sortir un **rapport chiffré**.

La salve de fabrication existe déjà en grande partie (bouton « Fabriquer des données… »). Le travail
demandé est de la rendre **pilotable, reproductible et sûre sur une longue durée**, et d'écrire
**entièrement** la salve de test et son rapport.

---

## 2. L'outil tel qu'il est (à ne pas réinventer)

### 2.1 Architecture

- **Serveur Rust** (`src/`, `solveur/`, `modele/`) : lit l'IPC-2581, lance openEMS, tient le
  journal. Binaire : `target/release/web_antenna`.
- **Page web en JavaScript sans framework** (`index.html`, `js/NN-nom.js` chargés dans l'ordre
  par des balises `<script>`). **Toute la logique de recherche d'antenne tourne dans la page**,
  pas dans le serveur. Une salve doit donc s'exécuter dans la page (navigateur ouvert).
- Le canal « pilote » (`js/pilote.js`, `js/pilote-antenna.js`) ne fait que **lire et régler la
  vue** : il ne sait pas lancer de recherche. Ne pas s'en servir pour les salves.

### 2.2 Lancer le serveur

```bash
target/release/web_antenna --port 8733 --local --sans-navigateur --sans-maj --sans-banc --projets "<dossier>"
```

- `--projets <dossier>` : la racine des projets. **Le journal y est écrit** :
  `<dossier>/journal-simulations.jsonl`. Le dossier par défaut de l'utilisateur est
  `~/Documents/Antennes openEMS`.
- Compiler : la chaîne Rust n'est pas sur le PATH du poste de l'utilisateur. Utiliser
  `T=/Users/pilou/Desktop/IA/launchers/toolchain; export RUSTUP_HOME=$T/rustup CARGO_HOME=$T/cargo PATH="$T/rustup/toolchains/stable-aarch64-apple-darwin/bin:$T/cargo/bin:$PATH"`
  puis `cargo build --release --offline`.

### 2.3 Les fonctions de la page à réutiliser

| Fonction / objet | Fichier | Rôle |
|---|---|---|
| `charger(File)` | `js/06-ouverture.js` | Importe une carte IPC-2581 (comme un glisser-déposer) |
| `RECH.spec`, `RECH.zone` | `js/40-cahier.js` | Le cahier des charges de la recherche et la zone d'antenne (mm) |
| `rechLancer(true)` | `js/42-recherche.js` | Lance une recherche **entière** ; la promesse se résout à la fin |
| `rechArreter()` | `js/42-recherche.js` | Arrête la recherche en cours |
| `RECH.etat.phase` | `js/42-recherche.js` | `rapide` → `accord` → `complet` → `reelle` → `fini` ; `arrete` si arrêtée |
| `RECH_C.stop` | `js/42-recherche.js` | `true` après un « Arrêter » volontaire |
| `apprCarteHasard(h, motif)` | `js/50-apprentissage.js` | Une carte au hasard **taillée pour un type** ; `h` est un tirage dans [0, 1[ |
| `apprFabriquer(n)` | `js/50-apprentissage.js` | La fabrique actuelle (`n` cartes, types à tour de rôle) |
| `apprTypeSuivant(faits)` | `js/50-apprentissage.js` | Le type de la prochaine carte |
| `apprCharger()` | `js/50-apprentissage.js` | Relit le journal et réentraîne tous les modèles |
| `APPR.modeles[motif]` | `js/50-apprentissage.js` | `{n, cartes, actif, erreur, base, raison, f, r}` |
| `apprPredire(carte, cand)` | `js/50-apprentissage.js` | `{f0, R}` prédits, ou `null` si le modèle du type est inactif |
| `apprAccorder(cand, carte, spec)` | `js/50-apprentissage.js` | La longueur de départ d'un finaliste par le modèle, ou `null` |
| `prjAppel(PRJ_ROUTE+"/journal")` | `js/28-projet.js` | Lit le journal : `{lignes:[…]}` |
| `prjFermer()` | `js/28-projet.js` | Ferme le projet ouvert (une recherche écrirait dedans) |

`apprCarteHasard` rend `{nom, motif, f1, f2, L, W, ep, er, patch, zone:{x1,y1,x2,y2,h}, xml}`.
Pour l'utiliser, `charger(new File([c.xml], c.nom+".xml", {type:"text/xml"}))`, puis poser
`RECH.zone=c.zone`, `RECH.etat=null`, `RECH.carte=null`, et dans `RECH.spec` : `f1`, `f2`,
`protocole:"libre"`, `budget_s:0` (sans limite de temps), `essais`, `finalistes`,
`motifs:[motif]`, `technos:[la techno qui contient ce motif]` et, pour un patch,
`patch:c.patch`. C'est exactement ce que fait `apprFabriquer` : la lire et la reprendre.

### 2.4 Les routes du serveur utiles

| Route | Rôle |
|---|---|
| `GET /api/projet/journal` | Le journal relu : `{"lignes": [...]}` (une ligne coupée est sautée) |
| `POST /api/projet/journal` `{"lignes":[{…}]}` | Ajoute des lignes au journal (objets JSON) |
| `POST /api/openems/effacer?id=<id>` | Efface le dossier d'un calcul **fini**, seulement s'il est dans le dossier temporaire |
| `GET /api/openems/journal?id=<id>&depuis=<n>` | Le suivi d'un calcul |

La page appelle déjà ces routes ; une salve n'a normalement pas à les appeler elle-même.

### 2.5 Les types d'antenne

| Motif | Techno (`RECH.spec.technos`) | Nom | Dans la salve |
|---|---|---|---|
| `ifa` | `pcb` | F inversé | oui |
| `mifa` | `pcb` | F inversé à méandres | oui |
| `monopole` | `pcb` | Monopôle imprimé | oui (bandes ≥ 2 GHz) |
| `fente` | `fente` | Fente quart d'onde dans la masse | oui |
| `brin` | `fil` | Brin coudé (fil) | oui (≥ 1,5 GHz, zone haute de 6 à 20 mm) |
| `helice` | `fil` | Hélice (fil) | oui (1,5 à 3 GHz) |
| `patch` | `patch` | Patch céramique | oui (GNSS et 2,4 GHz ; pavé tiré avec la carte) |
| `cms` | `cms` | Puce céramique CMS | **non** : son rayonnant est générique, pas celui de la fiche |
| `fpc`, `lds` | `fpc`, `lds` | Antennes de boîtier | **non** : il leur faut le boîtier du produit |

Les zones et bandes de chaque type sont dans `APPR_ZONES` et `APPR_BANDES`
(`js/50-apprentissage.js`).

### 2.6 Le journal : `journal-simulations.jsonl`

Une ligne JSON par enregistrement. Deux sortes de lignes.

**`type:"carte"`**, une par recherche :
- `v` (nombre), `date` (texte ISO), `id` (texte : l'empreinte de la carte, citée par les simulations) ;
- `carte` (objet) : `L`, `W` (mm), `pile` (l'empilage : couches `cu`/`die`, `ep` en mm, `er`, `df`),
  `zone` `{x1,y1,x2,y2,h}` (mm), `bord`, `pieces`, `origine`, `masse` (contour réel de la masse ou `null`) ;
- `cuivre` (objet ou `null`) : une grille 24 × 24 de la masse autour de la zone (carte importée seulement).

**`type:"simulation"`**, une par calcul fini :
- `phase` : `rapide`, `complet` ou `reelle` ;
- `carte` (l'`id` de la carte), `f1`, `f2` (Hz) ;
- `techno`, `motif`, `cotes` (objet de nombres, propre au type), `place` (`{pos, sens?}`) ;
- `pas` (2 nombres : retouches cumulées en log de la longueur et de la cote d'adaptation, ou `null`) ;
- `depart` : `"modele"` si la longueur de départ vient du modèle appris, sinon `null` ;
- `f0` (Hz), `s11_min_db`, `s11_pire_db` (dB), `z` ([R, X] en Ω au creux) ;
- `sans_resonance` (booléen), `bp` ([f bas, f haut] en Hz, ou `null`) ;
- `rendement` (0 à 1, ou `null`), `gain_realise_dbi` (ou `null`) ;
- `cellules`, `duree_s` ;
- `courbe` : 41 paires `[MHz, dB]`.

Le modèle n'apprend que des lignes `phase:"complet"` avec `sans_resonance:false` et `f0` présent.

### 2.7 Le modèle appris (rappel)

- Par type d'antenne, une loi de puissance qui prédit **le biais de l'essai rapide** :
  `ln(f0 / visée)` du premier calcul complet d'un finaliste, linéaire en ln des cotes et des traits
  de la carte (`apprTraits`). La visée est `vise` au journal, sinon le centre de la bande.
- Il s'**active** pour un type à **60 finalistes simulés de 20 cartes**, et seulement si, en
  prédisant chaque carte **sans l'avoir vue**, l'écart restant est d'au moins 20 % plus petit que
  le biais lui-même (`m.erreur < 0,8 · m.base`, en %).
- Actif, il ne fait qu'une chose : **déplacer la visée du réaccord des finalistes**
  (`apprAccorder(cand, carte, spec, accorder)`, appelé dans `rechFinalistes`). Il n'écarte aucun candidat.

---

## 3. Ce que l'expérience a appris (contraintes impératives)

Chacun de ces points a cassé une vraie nuit de calcul. Le code doit les tenir.

1. **Disque** : sans projet ouvert, chaque calcul laisse son dossier dans le dossier temporaire
   (`$TMPDIR/openems_antenne/<id>`) — **29 Go en une nuit, disque plein**. La fabrique appelle
   maintenant `/api/openems/effacer` après chaque simulation journalisée (`js/42-recherche.js`,
   `rechCalcul`). Toute nouvelle salve doit garder ce comportement, et **s'arrêter proprement si
   la place libre passe sous 5 Go**.
2. **Serveur muet** : un seul raté réseau déclarait un calcul perdu et arrêtait la nuit. Le suivi
   insiste désormais 2 minutes (`OE_PATIENCE_MS`). Une salve ne doit **jamais s'arrêter sur une
   recherche arrêtée sans `RECH_C.stop`** : elle passe à la carte suivante, sans la compter.
3. **Une simulation à la fois**, environ **5 à 20 minutes par carte**, soit 40 à 100 cartes par nuit.
4. **Veille** : la salve ne tourne que si le Mac reste éveillé (couvercle ouvert) et l'onglet ouvert.
5. **Brin et hélice** ne résonnent presque jamais seuls (8 à 10 Ω au port : c'est le réseau
   d'adaptation qui les accorde). Leurs lignes ont souvent `sans_resonance:true` et n'apprennent rien.
   La salve doit le **dire** dans son rapport, pas le cacher, et ne pas boucler indéfiniment sur eux
   (règle existante : un type cède son tour après 12 cartes d'avance).
6. **Patch à 5 GHz** : un pavé de 8 mm n'y résonnait pas (−0,7 dB) ; il est limité au GNSS et à 2,4 GHz.
7. La **vérification sur carte réelle** est sautée en fabrique (`rechReelleRaison`) : une carte
   tirée au hasard n'a rien de plus que sa carte équivalente.
8. Le cahier des charges de l'utilisateur (`RECH.spec`, `RECH.zone`) doit être **rendu tel quel**
   à la fin d'une salve, arrêtée ou non (voir le `finally` d'`apprFabriquer`).

---

## 4. Travail demandé

### 4.1 Rendre la salve de fabrication pilotable et reproductible

- **Lancement par l'adresse de la page**, sans dépendance nouvelle :
  `http://localhost:8733/?salve=fabrique&cartes=150&graine=1&types=ifa,mifa,monopole,fente,brin,helice,patch`.
  À l'ouverture, la page lance la salve sans boîte de confirmation : c'est l'adresse qui vaut accord.
  Tous les paramètres sont optionnels :
  - `cartes` : 300 par défaut ;
  - `graine` : un entier ; sans graine, `Math.random` ;
  - `types` : tous ceux de `APPR_FABRIQUE` par défaut.
- **Tirage reproductible** : un générateur pseudo-aléatoire à graine, simple et sans dépendance
  (par exemple mulberry32), passé à `apprCarteHasard` comme `h`. Même graine, mêmes cartes.
- **Garder `apprFabriquer`** comme unique moteur : l'étendre par un second argument d'options
  (`{graine, types, confirmer:false}`), sans dupliquer sa boucle.
- **Garde-fou disque** : avant chaque carte, demander au serveur la place libre. Il faut ajouter
  cette information à la réponse de `GET /api/openems` (champ `disque_libre_octets`). Sous 5 Go,
  la salve s'arrête et le dit.
- **Progression visible** : la ligne d'état du panneau de recherche (`apprEtat()`) affiche déjà la
  carte et le type en cours. Y ajouter le nombre de lignes journalisées depuis le début de la salve.

### 4.2 Écrire la salve de test

**Principe : des cartes jamais vues, chacune simulée deux fois — sans le modèle, puis avec — et la
différence mesurée.**

1. **Un interrupteur du modèle** : `APPR.sansModele` (booléen, faux par défaut). Vrai,
   `apprAccorder` rend `null` et la recherche se comporte exactement comme sans apprentissage.
2. **Un modèle figé pendant le test** : `rechLancer` réentraîne le modèle à chaque recherche
   (`apprCharger`). Pendant la salve de test, il doit être **chargé une fois au départ puis figé**
   (`APPR.gele=true` : `apprCharger` ne relit plus rien), sinon le test apprendrait de ses propres
   cartes.
3. **Un lot de test séparé** : une graine différente de toutes celles de fabrication (par défaut
   `graine=900001`), N cartes par type (`par_type`, 5 par défaut). Seuls les types dont le modèle
   est **actif** au départ sont testés ; les autres sont listés dans le rapport avec leur raison
   (`APPR.modeles[motif].raison`).
4. **Deux passes par carte** : passe A avec `APPR.sansModele=true`, passe B avec `false`. Même
   carte, même cahier des charges, mêmes essais rapides. Les lignes du journal portent un champ
   nouveau `salve:{nom:"test", passe:"A"|"B", carte_test:<n>}` pour être retrouvées. Ajoute-le
   dans `rechJournalLigne` (`js/42-recherche.js`) à partir d'un état global posé par la salve.
5. **Lancement** : `http://localhost:8733/?salve=test&par_type=5&graine=900001`.
6. **Les mesures**, par type puis au total, en comparant A et B sur les mêmes cartes :
   - **erreur de départ** : |ln(f0 / fc)| de la **première simulation complète** de chaque finaliste
     (lignes `phase:"complet"`, `pas:null`), en % ; moyenne et médiane ;
   - **retouches** : nombre de simulations complètes par finaliste jusqu'à la fiche gardée ;
   - **temps** : somme des `duree_s` par carte ;
   - **conformité** : part des cartes dont le retenu tient le S11 demandé, sans réseau d'adaptation
     (`RECH.etat` en fin de recherche) ;
   - **S11 au pire du retenu** (dB), médiane.
7. **Le rapport** : un fichier HTML autonome écrit dans le dossier des projets,
   `rapport-salve-test-<date>.html`, et un `.json` des mêmes chiffres. Il contient :
   - un tableau par type (A, B, écart) ;
   - le nombre de cartes testées et refusées, avec leurs raisons ;
   - l'état de chaque modèle au départ (`n`, `cartes`, `erreur`, `base`) ;
   - une **conclusion par type**, en une phrase : « le modèle fait gagner X % de temps / Y retouches »,
     ou « pas d'effet mesurable », ou « le modèle fait pire ». Une différence n'est dite que si elle
     tient sur au moins 5 cartes.

   Pas de bibliothèque de graphiques : du HTML et du SVG écrits à la main, comme
   `js/43-rapport-recherche.js`.

### 4.3 Ce qui n'est pas demandé

- Choisir la famille d'antenne par le modèle, ou écarter des candidats.
- Les antennes CMS, FPC et LDS.
- Un autre modèle que la loi de puissance existante.
- Lancer les salves sur un serveur distant ou en parallèle.

---

## 5. Règles du dépôt

- **JavaScript sans framework ni dépendance npm.** Pas de bundler. Les fichiers `js/NN-nom.js`
  sont chargés par `index.html` ; un fichier nouveau y prend sa balise `<script>`.
- **Code et commentaires en français**, dans le style des fichiers voisins : un commentaire dit
  *pourquoi*, pas *quoi*. Une limite connue s'écrit `shortcut: <la limite>, <quand y revenir>`.
- **Bancs** : chaque logique nouvelle a sa vérification dans `test/banc-*.js` (exécutés par
  `node test/banc-<nom>.js`, sans navigateur ; voir `test/banc-apprentissage.js` pour le modèle).
  Le générateur à graine, l'interrupteur `sansModele`, le gel, le calcul des mesures A/B et le
  garde-fou disque doivent être couverts. Côté Rust : `cargo test --offline` dans `solveur/` et
  `cargo test --offline --test banc_serveur` à la racine.
- **Tous les bancs existants doivent rester verts** (15 bancs JS, les essais du solveur et le
  banc du serveur).
- Le README est mis à jour (section « La fabrique de données » et une section « La salve de test »).
- Ne pas committer ni pousser sans l'accord de l'utilisateur.

---

## 6. Critères d'acceptation

1. `?salve=fabrique&cartes=3&graine=7` lance 3 cartes, sans boîte de dialogue. Relancé avec la même
   graine, il produit les mêmes cartes (même `nom` IPC-2581, mêmes zones).
2. Pendant toute la salve, le dossier temporaire `openems_antenne` ne garde que le calcul en cours.
3. Une coupure simulée du serveur de moins de 2 minutes ne fait perdre aucune carte ; un
   « Arrêter » arrête la salve et rend le cahier des charges de l'utilisateur.
4. Sous 5 Go libres, la salve s'arrête d'elle-même et le panneau le dit.
5. `?salve=test&par_type=2` sur un journal où au moins un type est actif produit le rapport HTML
   et le JSON, avec une ligne par type actif et la liste des types non testés.
6. Les lignes de la passe A n'ont jamais `depart:"modele"` ; celles de la passe B l'ont pour
   chaque finaliste dont le modèle a donné la longueur.
7. Pendant la salve de test, le nombre de simulations lues par le modèle ne change pas
   (le modèle est figé).
8. Tous les bancs passent.

---

## 7. Livrables

- Le code (JS, et Rust pour la place libre) et ses bancs.
- Le README mis à jour.
- Un court compte rendu : ce qui a été fait, comment lancer chaque salve (les deux adresses), ce qui
  n'a pas été vérifié sur de vraies simulations openEMS.
