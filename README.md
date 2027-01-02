# Antenne openEMS

Prendre une antenne **telle qu'elle est routée** dans un fichier IPC-2581 — ou
**la dessiner ici** quand elle n'existe encore nulle part —, la conduire
jusqu'à **openEMS**, et rendre le S₁₁, l'impédance d'entrée et le diagramme de
rayonnement.

L'outil ne dessine pas d'antenne à votre place, sauf quand on le lui demande (la
[recherche automatique](#la-recherche-automatique--un-cahier-des-charges-une-zone-vingt-essais)). Il fait la seule chose qui manque entre une
géométrie de cuivre et un solveur de champ : la traduire en un modèle FDTD
**dont on sait ce qu'il contient**, et le dire.

Deux points d'entrée, **un seul chemin derrière** : le fichier de fabrication,
et le mode conception. Le second fabrique un document au format du premier —
tout ce qui suit est le même code, y compris les refus.

Interface en HTML / CSS / JavaScript, traitement en Rust : un seul exécutable, `web_antenna`. Il n'y a plus de Python dans ce dépôt.

## Prérequis & Démarrage rapide

L'outil lui-même ne demande **rien sur le poste** : ni Python, ni paquet à installer. Le script de démarrage télécharge l'exécutable `bin/web_antenna` depuis GitHub (publication « binaires », compilée par la CI à chaque envoi sur `main`), ou le compile sur place si `cargo` est installé ([rustup.rs](https://rustup.rs)).

**Sans git ni cargo** : l'archive de production `web_antenna-prod-<système>` (`.tar.gz` ; `.zip` sous Windows) de la [publication « binaires »](https://github.com/pilou33620/WEB_ANTENNA/releases/tag/binaires) contient l'exécutable, les scripts de démarrage et la page, sans les sources. Décompressez-la, puis lancez `demarrer_WEB_ANTENNA` (voir *Lancement* ci-dessous). Elle ne se met pas à jour seule : pour changer de version, reprenez l'archive (le dossier `openEMS/`, s'il y est posé, est à reporter).

La page, la lecture d'un fichier IPC-2581, la préparation du modèle et l'export du fichier openEMS marchent ainsi partout : sans solveur, seul le bouton « Lancer » reste éteint. Pour lancer des simulations il faut **openEMS**, c'est-à-dire ses deux exécutables `openEMS` et `nf2ff` (et leurs bibliothèques) :

- dans un dossier **`openEMS/`** à la racine du dépôt : `demarrer_WEB_ANTENNA` l'y installe tout seul sous Windows et sur Mac Apple Silicon ;
- ou installés sur le poste, dans le `PATH` (Linux, Raspberry Pi, Mac Intel).

Plus de roues Python, plus d'environnement virtuel : voir [Installation d'openEMS](#installation-dopenems) en bas de page.

Les champs s'affichent et s'animent **dans l'outil** (panneau « Champs ») : aucun visualiseur externe n'est nécessaire.

### Lancement

**Double-cliquez sur `demarrer_WEB_ANTENNA.cmd`** (Windows) — ou, depuis un terminal :

```bash
./demarrer_WEB_ANTENNA.sh
```

Le script met `bin/web_antenna` à jour (téléchargé, ou compilé si `cargo` est là) puis le lance avec les
arguments reçus. Pour travailler sur le code : `cargo run -- --sans-maj`.

La page s'ouvre toute seule dans votre navigateur. **Le port affiché au démarrage n'est pas
toujours 8000** : voir « Le port » ci-dessous.

| Option | Effet |
| :--- | :--- |
| `--port N` | Port d'écoute (défaut 8000, replis décrits plus bas) |
| `--local` | N'écoute que sur 127.0.0.1 : aucun accès réseau |
| `--sans-navigateur` | N'ouvre pas le navigateur au démarrage |
| `--sans-pause` | Sans effet : le serveur n'attend jamais de touche (option commune aux web tools) |
| `--sans-maj` | Ne vérifie pas les mises à jour GitHub au démarrage |
| `--sans-banc` | Ne mesure pas la vitesse du poste (les fils du dernier banc restent en vigueur) |
| `--projets DIR` | Racine des projets pour ce lancement seulement, sans toucher au réglage retenu dans `~/.antenne-openems.json` ([WEB·SUITE](https://github.com/pilou33620/WEB_SUITE) y passe `PROJETS/ANTENNA`, synchronisé avec GitHub) |

Sans carte sous la main : `test/patch-2450.xml` est un patch 2,45 GHz sur FR-4 de 1,6 mm dont la
résonance se calcule à la main — de quoi essayer l'outil et savoir d'avance ce
qu'on doit trouver. Cette carte est fabriquée par `tests/carte_antenne.rs`, qui vérifie à chaque
`cargo test` que le fichier suivi est bien celui qu'il fabrique ;
`CARTE_ANTENNE_SORTIE=ma-carte.xml cargo test --test carte_antenne` l'écrit ailleurs.

### Utiliser depuis un autre appareil

Sans `--local`, le serveur écoute aussi sur le réseau. Le terminal affiche, sous l'adresse du poste, l'adresse **Réseau** à ouvrir depuis l'autre appareil (`https://<adresse>:<port>`, en `http://` sans `openssl`), celle de Tailscale s'il y en a une, et le code d'appairage. Lancé par WEB·SUITE, l'outil reçoit `--local`, sauf si le lanceur est lui-même en mode réseau (`--reseau`, le défaut sur Raspberry Pi).

Depuis un autre appareil du réseau (tablette), la page demande une fois un **code d'appairage** à 6 chiffres, affiché dans le terminal du serveur (ou dans les logs de WEB_ANTENNA, dans WEB·SUITE). L'appareil s'en souvient ensuite, pour tous les web tools de ce poste (caisse Rust `web_tools_commun` du dépôt web_suite, commune aux web tools) ; le poste lui-même n'en a jamais besoin.

En mode réseau, la connexion est **chiffrée (HTTPS)** quand la commande `openssl` est présente sur le poste (Raspberry Pi, Linux, macOS ; sous Windows, celle de Git) : une autorité propre au poste, créée une fois dans `~/.web_tools/tls/`, signe le certificat du serveur. Chaque appareil l'installe une fois, depuis le lien de la page du code (`/appairage/ca.pem`) ; sur iPad : Réglages › Profil téléchargé › Installer, puis Général › Informations › Réglages des certificats › activer. Comparer son empreinte SHA-256 avec celle du terminal. Sans `openssl` (ou avec `WEB_TOOLS_HTTP=1`), tout reste en HTTP et le terminal le dit.

### Le port

Windows **réserve des plages entières de ports** (Hyper-V, WSL, Docker), et
8000 y tombe souvent — sur le poste de développement, `netsh interface ipv4
show excludedportrange protocol=tcp` le liste noir sur blanc, et le service
HTTP du noyau (PID 4) l'écoute par-dessus le marché. La tentative échoue alors
sur un `WinError 10013`, « accès interdit par ses autorisations », qui laisse
croire à un droit administrateur manquant alors qu'aucun droit n'y changerait
rien.

Le serveur n'abandonne donc pas : il dit pourquoi le port est refusé, rappelle
la commande `netsh` qui le prouve, puis essaie 8080, 8010, 8800, 8081, 5000,
3000 — et, en dernier recours seulement, un port au choix du système. Des
ports fixes d'abord, pour que les favoris du navigateur survivent à un
redémarrage.

Deux pièges Windows sont désamorcés au passage, et tous deux donnaient un
serveur qui **démarre en annonçant une adresse qui n'est pas la sienne** :

* `SO_REUSEADDR` n'a pas le même sens sur Windows. Sur Unix il reprend un port
  laissé en `TIME_WAIT` ; sur Windows il autorise à se lier à un port **qu'un
  autre programme écoute déjà**. Le drapeau est donc désactivé là-bas.
* Une socket IPv6 en double pile se lie à `[::]:8080` **sans broncher** quand
  un autre programme tient `0.0.0.0:8080`, et `IPV6_V6ONLY` continue de rendre
  0 : aucun drapeau ne trahit la situation, et tous les clients IPv4 —
  `127.0.0.1` compris — atterrissent chez l'autre programme. L'IPv4 est donc
  sondée explicitement avant chaque tentative.

### Quel openEMS

Le solveur n'est plus un module chargé par le serveur : c'est un **exécutable** que le serveur
lance. Il le cherche d'abord dans le dossier `openEMS/` (ou `openems/`) du dépôt, puis dans le
dossier donné par la variable `OPENEMS_DLL`, puis (Windows) dans `C:\openEMS`, enfin dans le
`PATH`. Il le vérifie en le **lançant pour de vrai** : une archive incomplète ou une DLL absente
se voit au démarrage, pas au milieu d'un calcul. L'exécutable retenu est annoncé dans le terminal
(« via … »), et l'état renvoyé à la page (`GET /api/openems`, clé `solveur`) donne `executable`
et `nf2ff`. `nf2ff` ne sert qu'au champ lointain.

### Les mises à jour

Au démarrage, sauf avec `--sans-maj`, le serveur regarde si le dépôt a avancé sur
GitHub (`git fetch`, 10 s au plus, sans jamais demander de mot de passe) et l'annonce
dans le terminal. Il n'installe rien : c'est le bouton « Mettre à jour » de WEB·SUITE,
ou `git pull`, qui le fait. Sans `git`, hors d'un dépôt ou hors ligne, il démarre normalement.

Lancé par WEB·SUITE, c'est le lanceur qui vérifie, et il passe `--sans-maj`. Les projets
sont hors du dépôt (voir « Où vivent les données ») : une mise à jour n'y touche pas.

## Arborescence

```
├── Cargo.toml              l'exécutable web_antenna, et l'espace de travail (modele/, solveur/)
├── src/
│   ├── main.rs             le serveur : options, port, annonce, banc de vitesse au démarrage
│   ├── serveur.rs          les fichiers de la page et les routes de l'API
│   ├── projet.rs           les projets sur le disque : où on les range, et comment on les rouvre
│   └── maj.rs              la mise à jour git au démarrage
├── tests/                  les bancs du serveur (tests d'intégration Cargo, exécutable en boîte noire)
│   ├── banc_serveur.rs       ce que le serveur sert et refuse (.git, chemins Windows, Host), ses routes
│   ├── banc_github_relai.rs  le relai « Enregistrer + GitHub »
│   └── carte_antenne.rs      fabrique la carte d'essai IPC-2581, et la compare à test/patch-2450.xml
├── demarrer_WEB_ANTENNA.sh / .cmd  lancement : met bin/web_antenna à jour puis le lance
├── scripts/binaires.sh / .cmd  bin/web_antenna : compilé ici (cargo) ou téléchargé depuis GitHub
├── index.html              la page, avec la modale de classification des nets (PWR, GND, Signal)
├── docs/                   A-FAIRE.md, HISTORIQUE.md (le carnet de mesures) et mesures/ (les relevés *.json)
├── css/
│   ├── theme.css           le thème « dashboard nocturne » et les styles des modales / badges
│   ├── workspace.css       les panneaux détachables
│   ├── antenne.css         ce que cet outil ajoute
│   ├── rapport.css         le rapport d'ingénierie
│   ├── interface.css       l'interface simple du mode expert
│   ├── tuto.css            le mode tuto
│   ├── telephone.css       la disposition sur petit écran (copie de WEB_CAO)
│   └── pilote.css          le panneau « Claude » (copie de web_suite/lanceur)
├── js/
│   ├── 00 … 06             lire, afficher et classifier la carte IPC-2581 (GND, PWR, Signal)
│   ├── 10 … 16             l'outil : état, géométrie, assistant, 3D, surimpression 2D accélérée Path2D
│   ├── 17-objets.js        les objets qui ne sont pas sur la carte
│   ├── 18-champs.js        enregistrer les champs, et aller les regarder
│   ├── 19-demarrage.js     les branchements
│   ├── 20 … 23            le mode conception : dessiner au lieu d'importer
│   ├── 24-balayage.js      une ou deux cotes, une plage, une famille de courbes
│   ├── 25-polygones.js     l'intersection exacte de deux polygones
│   ├── 26-exemple.js       les boutons « Patch », « IFA », « Réseau 4×4 » et « Réseau 8 ports » : des cas connus, d'un clic
│   ├── 27-apercu-motif.js  le dessin coté d'un motif d'antenne, avant de le poser
│   ├── 28-projet.js        capturer la séance, et la reprendre
│   ├── 29-tableau-s.js     le tableau S complet, et son fichier Touchstone
│   ├── 29-lecture-antenna.js les lectures de la page, servies au canal de pilotage
│   ├── 31-cartes-antenna.js la liste des réglages et l'audit, pour les lectures du canal de pilotage
│   ├── 31-rapport.js       le rapport d'ingénierie (avec charge cellules × nmax et localisation de la plus petite cellule)
│   ├── 32-visionneuse.js   la carte de champ animée, lue dans les .vtr
│   ├── 33-pieces.js        les pièces importées (STEP, STL) : boîtier, piles, une matière par corps
│   ├── 34-placement.js     les placer à la souris en 3D : choisir, glisser, accrocher face contre face
│   ├── 35-fils.js          les fils de calcul, et le banc de vitesse qui dit combien en mettre
│   ├── 36-port-verdict.js  ce que touche chaque borne d'un port, avant le solveur
│   ├── 37-port-auto.js     un clic sur l'antenne, et le port se pose là où il est juste
│   ├── 55-port-points.js   le port en deux points (carte, coupe, 3D), le via isolé, le port coplanaire en un clic
│   ├── 38-tuto.js          le mode tuto
│   ├── 40-cahier.js        la recherche d'antenne : le cahier des charges et la zone d'antenne (2D, étirée en 3D)
│   ├── 41-candidats.js     la carte équivalente du produit, et les motifs qui tiennent dans la zone
│   ├── 42-recherche.js     l'enchaînement : essais rapides, réaccord, simulations complètes, le meilleur
│   ├── 43-rapport-recherche.js  le rapport de la recherche, et ses exports (.s1p, .csv, .dxf, .json)
│   ├── 50-apprentissage.js  le modèle appris du journal des simulations, la fabrique de données
│   ├── 52-reference.js     les antennes publiées (Cypress AN91445) et l'étude de maillage (Richardson)
│   ├── 53-poles.js         la courbe S11 en pôles (« vector fitting ») et le modèle qui la prédit
│   ├── 54-bayes.js         l'optimisation bayésienne : quel essai rapide lancer ensuite
│   ├── 51-salve.js         lancement des salves par l'adresse, salve de test A/B et rapport autonome (HTML/SVG + JSON)
│   ├── 44-antennes-boitier.js  les antennes portées par le boîtier : film collé (FPC), métallisation (LDS)
│   ├── 45-carte-reelle.js  le motif retenu injecté dans la carte importée, pour la vérification finale
│   ├── 46-client.js        le mode client : la recherche en huit étapes, outils experts cachés (`?mode=client`)
│   ├── 47-smith.js         l'abaque de Smith et le réseau d'adaptation (L, Pi, T ; valeurs E24 ; curseurs en direct)
│   ├── 48-radar.js         le repérage des points d'alimentation : connecteurs RF, points de test, passifs en bout de ligne
│   ├── 49-progression.js   la progression à deux niveaux : l'ensemble (recherche, balayage, tableau S) et la simulation en cours
│   ├── 56-interface.js     l'interface simple du mode expert : les mêmes commandes, rangées autrement (menus, sections, résumé)
│   ├── travailleur-occt.js le lecteur STEP/IGES/BREP, dans un fil à part
│   ├── 90-workspace.js     les panneaux détachables
│   ├── pilote.js, pilote-antenna.js  le canal de pilotage côté page (copie de web_suite), et son branchement ici
│   ├── telephone.js        la disposition sur petit écran (copie de WEB_CAO)
│   ├── vendor/three.min.js three.js r134, posé ici et non pris sur un CDN
│   └── vendor/occt/        OpenCascade en WebAssembly (occt-import-js), repris de WEB_3D
├── modele/                 caisse antenne_modele
│   ├── src/modele/         le document relu, vérifié, nettoyé (masse cachée, fusions, ports), maillé, chiffré
│   ├── src/pieces.rs       les pièces importées : recollées, vérifiées fermées, placées, leurs faces maillées
│   ├── src/champs.rs       les .vtr relus : inventaire, tranche, amplitude et phase
│   └── essais/             les sorties figées du modèle Python d'origine
├── solveur/                caisse antenne_solveur
│   ├── src/xml.rs, ports.rs    le modèle → le XML d'openEMS, autonome
│   ├── src/lancement.rs    l'exécution en sous-processus, et son suivi
│   ├── src/depouillement.rs, hdf5.rs  S, Z, ROE ; nf2ff et la lecture de son HDF5
│   ├── src/antenne.rs      la façade : les seules fonctions que le serveur connaît
│   ├── src/bin/faux_openems.rs  le faux solveur des essais
│   └── essais/             les références figées (voir essais/LISEZ-MOI.md)
├── test/
│   ├── patch-2450.xml      la carte d'essai IPC-2581 (fabriquée par tests/carte_antenne.rs)
│   ├── banc-polygones.js   le découpage des découpes, cas dégénérés compris
│   ├── banc-cahier.js, banc-candidats.js, banc-recherche.js, banc-rapport-recherche.js, banc-apprentissage.js,
│   │   banc-salve.js, banc-antennes-boitier.js, banc-carte-reelle.js  la recherche automatique et ses salves, fichier par fichier
│   │   banc-modeles.js, banc-reference.js  les modèles de la courbe et du choix, les antennes de référence et Richardson
│   │   banc-client.js      le mode client : état des étapes, verdict par critère
│   │   banc-interface-simple.js  rien de l'interface classique ne manque dans la simple
│   │   banc-smith.js, banc-radar.js, banc-combinaison.js, banc-progression.js  l'adaptation, le repérage des ports, la combinaison du tableau S, la progression
│   ├── banc-port-points.js  le port en deux points, le via isolé, la mesure et l'impédance d'une ligne coplanaire
│   ├── banc-interface.js   ports, balayage, unités, liste des réglages, audit, classification nets, robustesse
│   └── releve-lecture-antenna.json  le relevé auquel ce banc compare les lectures de la page
├── bin/                    l'exécutable compilé ou téléchargé (hors dépôt)
└── openEMS/                les exécutables du solveur (à télécharger, voir « Installation d'openEMS »)
```

## Ce que le serveur fait, et pourquoi il existe

Il ne sert que ce **qu'un navigateur ne sait pas faire** :

1. **lire un fichier IPC-2581.** Le lecteur est la caisse Rust `ipc2581` du dépôt web_suite,
   commune à WEB_CAO, et il ne tourne pas dans un navigateur. La page envoie le
   fichier tel quel, le modèle traduit revient en JSON, et à partir de là tout
   se passe dans le navigateur ;
2. **appeler openEMS.** Le solveur est un exécutable C++ : le serveur lui écrit son fichier
   XML, le lance et suit son journal ;
3. **écrire sur le disque, et relire.** Un projet est un dossier que vous
   choisissez — voir « Les projets » ci-dessous. Une page web n'écrit pas là
   où on lui dit, et le stockage local d'un navigateur n'est ni un dossier,
   ni sauvegardable, ni partageable ;
4. **relayer l'envoi sur GitHub**, quand WEB·SUITE l'a lancé : voir « Enregistrer
   + GitHub » plus bas.

Tout le reste — l'affichage, la désignation du cuivre, l'assistant, la 3D, les
courbes — est dans le navigateur et n'a besoin de personne.

`web_antenna` est un exécutable autonome ; openEMS ne sert qu'aux simulations, et le passage
en fréquence (S₁₁, impédance, ROE) comme la lecture du champ lointain sont faits par l'outil
lui-même, sans numpy ni h5py.

## Les projets — choisir où ranger, et reprendre où l'on s'était arrêté

Une antenne ne se dimensionne pas d'une traite : on simule, on allonge le patch
de 0,4 mm, on resimule, et cela prend plusieurs séances. Un projet est ce qui
rend la deuxième séance possible.

**Un projet est un dossier, et vous choisissez lequel.** Le panneau
« 📁 Projet » porte en haut le *dossier de travail* ; chaque projet y reçoit
son propre sous-dossier :

```
<dossier de travail>/<nom du projet>/
├── projet.json      le dessin, les réglages, l'affichage
├── carte.json       le document de la carte, tel que le parseur l'a rendu
├── recherche.json, rapport-recherche.html  la recherche d'antenne et son rapport, s'il y en a une
├── resultats.json   le dernier résultat : S₁₁, impédance, rayonnement
└── calculs/         un dossier par simulation lancée — scripts, journaux, champs .vtr
```

Le chemin saisi est celui du **poste qui fait tourner le serveur**, et non
celui du navigateur : sur un lecteur réseau, il doit y être connecté. Le choix
est retenu d'une séance à l'autre, dans `~/.antenne-openems.json`. Lancé avec
`--projets DIR` (c'est ce que fait WEB·SUITE), le dossier de travail est `DIR`
pour cette séance seulement, et le réglage retenu n'est pas modifié.

### Ce qu'un projet garde, et ce qu'il ne garde pas

| gardé | pourquoi |
|---|---|
| le **dessin** — formes, empilage, matériaux, grille, fréquence visée | c'est le seul qui ne se reconstitue pas : sans lui, la deuxième passe recommence au crayon |
| la **carte importée**, telle que le parseur l'a rendue | pour que les rangs auxquels le cuivre désigné fait référence désignent encore la même chose |
| le **cuivre désigné** — nets, formes une à une, plan de masse, couches | sur un fichier sans netlist, c'est un travail de clic qu'on ne veut pas refaire |
| les **réglages** — bande, ports, boîte, maillage, arrêt, champ lointain, enregistrements | |
| les **valeurs d'empilage saisies à la main** | elles décrivent *cette carte-ci*, pas un goût d'affichage |
| le **dernier résultat**, et l'affichage — couches masquées, face, cadrage | les courbes reviennent avec le projet, serveur éteint ou non |

| pas gardé | pourquoi |
|---|---|
| la disposition des panneaux | elle appartient au poste, pas au travail — elle reste dans le stockage local |
| le **suivi** d'une simulation en cours | une simulation tourne dans un processus du serveur ; c'est son *résultat* qui est gardé, et son dossier de calcul reste sur le disque à côté du projet, sans les plans de champ bruts (`nf2ff_E_*.h5`, `nf2ff_H_*.h5`, des centaines de Mo), effacés dès que le diagramme est calculé |

| gardé, mais pas dans le document | pourquoi |
|---|---|
| le **dossier de calcul d'openEMS** — journal, script, `.vtr` des champs | il pèse trop pour un fichier JSON ; il vit dans `calculs/`, et « Enregistrer » l'y range même s'il avait commencé dans le `TEMP` |

### Les simulations écrivent dans le projet

Tant qu'aucun projet n'est ouvert, openEMS écrit dans le dossier temporaire du
système : c'est le bon endroit pour un essai qu'on ne gardera pas. Dès qu'un
projet est ouvert, les dossiers de calcul vont dans `calculs/`. Ce n'est pas un
détail de rangement : un enregistrement de champ fait des centaines de
méga-octets de `.vtr` que la visionneuse relit, et les laisser dans `TEMP` revient à
les perdre au premier nettoyage de disque, sans que rien ne l'annonce.

**Et si le calcul a été lancé avant d'avoir nommé le projet ?** C'est le cas
le plus courant — on nomme son travail quand il a donné quelque chose.
« Enregistrer » **déplace alors le dossier de calcul du `TEMP` vers le
projet**, champs compris : les courbes et les `.vtr` partent ensemble, en un
seul geste, et il n'y a rien de plus à faire. Le bouton
**« 💾 Tout enregistrer dans « nom du projet » »**, à la fin de l'étape « Le calcul »,
fait exactement la même chose à l'endroit où l'on regarde quand la simulation
vient de finir.

Trois bornes, et elles comptent : le déplacement ne part **que** d'un dossier
que le serveur a lui-même créé (la page n'envoie jamais un chemin, seulement
un identifiant de simulation), il **refuse** de bouger un calcul qui tourne
encore, et il **n'écrase jamais** un dossier déjà rangé. Si le déplacement
échoue — disque plein, fichier tenu ouvert par un autre programme —, le projet est
enregistré quand même et l'outil dit ce qui n'a pas pu être rangé : les
courbes ne se perdent pas parce que les champs ont résisté.

La fin d'une simulation **lève le drapeau « modifications non enregistrées »**,
comme le ferait n'importe quel réglage. Sans cela, un projet enregistré juste
avant le lancement s'affichait « à jour » deux heures plus tard, alors que ses
courbes n'étaient nulle part.

### Retrouver un calcul, et en importer un

`resultats.json` ne retient qu'**un** calcul : le dernier. Un projet, lui, en
accumule un par simulation lancée. Après cinq simulations, cinq dossiers sont
dans `calculs/` avec leurs champs — et pendant longtemps la page n'en
atteignait qu'un seul.

Le bouton **« 📂 Dossiers de calcul du projet »**, à la fin de l'étape « Le
calcul », les liste tous : date, nombre de fichiers de champ, poids. Un clic
sur l'un d'eux l'ouvre dans la visionneuse — le pied du panneau dit alors
lequel on regarde, et « 🎞 Voir les champs » revient au dernier. Un nouveau
calcul lancé lève le choix de lui-même : regarder les champs d'avant-hier sur
une géométrie qu'on vient de modifier est exactement l'erreur qu'il faut
rendre impossible.

**Importer un dossier de calcul.** Le même bloc porte un champ de chemin :
celui d'une clé USB, d'un partage réseau, d'un calcul mené à la main sur une
autre machine. Le dossier est **copié** dans `calculs/` sous un identifiant
neuf, et devient un calcul comme les autres — visible dans la liste, lisible
par la visionneuse, emporté avec le projet.

| ce que l'import fait | ce qu'il ne fait pas |
|---|---|
| **copier** les fichiers d'un dossier de calcul : les `.vtr` des champs, le script, le journal, un seul niveau de sous-dossier | il ne **déplace** rien, et ne modifie jamais l'original — ce dossier-là appartient à quelqu'un |
| écrire dans `<projet>/calculs/<identifiant neuf>`, et nulle part ailleurs | il ne copie pas les fichiers étrangers à un calcul, et le dit : « n fichiers laissés de côté » |
| refuser un dossier **sans aucun `.vtr`** — il n'y aurait rien à regarder | il ne laisse jamais une copie à moitié faite : en cas d'échec, le dossier créé est retiré |

Le chemin est celui du **poste qui fait tourner le serveur**, pas celui du
navigateur : c'est la même règle que pour le dossier de travail, et pour la
même raison. C'est aussi le seul chemin, avec la racine des projets, qu'une
requête dicte au serveur — d'où les trois bornes du tableau ci-dessus.

**Et un projet entier venu d'ailleurs ?** Il n'y a rien à importer : on pointe
le *dossier de travail* sur le dossier qui le contient, ou on copie le projet
dans la racine actuelle. Les chemins absolus écrits dans ses fichiers n'ont
aucune importance — un dossier de calcul se retrouve par son **identifiant**
sous `<projet>/calculs/`, jamais par le chemin stocké. Un projet est donc
transportable tel quel, d'une machine à l'autre et d'un disque à l'autre.

### Enregistrer, reprendre

* **Enregistrer** : le bouton du panneau, ou <kbd>Ctrl</kbd>+<kbd>S</kbd>.
  Changer le nom avant d'enregistrer fait une copie sous ce nouveau nom —
  c'est l'« enregistrer sous » de l'outil, et c'est ce qu'on fait avant
  d'essayer une variante.
* **Reprendre** : la liste du panneau, ou les boutons de l'écran d'accueil.
  C'est la troisième façon de commencer, à côté d'ouvrir un fichier et de
  dessiner — et après la première séance, c'est la plus fréquente.
* **Enregistrer + GitHub** (☁, dans la barre d'outils et le panneau) : visible
  quand [WEB·SUITE](https://github.com/pilou33620/WEB_SUITE) a lancé l'outil.
  Le projet est enregistré, puis le lanceur envoie `PROJETS` sur GitHub
  (commit + pull + push) avec le message demandé — *Annuler* enregistre sans
  envoyer. Le même geste que dans WEB_CAO : depuis une tablette, le lanceur est
  dans un autre onglet. Un autre appareil que le poste doit d'abord avoir
  ouvert l'adresse Réseau du lanceur (`?jeton=…`). Les dossiers de calcul ne
  partent pas.

Le résultat de chaque sauvegarde s'affiche **en haut de l'écran** : enregistré
(vert), enregistré mais pas envoyé (orange), refusé (rouge, avec la raison,
jusqu'à ce qu'on le touche). L'écran d'accueil donne l'heure de la dernière
sauvegarde de chaque projet, et du dernier envoi sur GitHub depuis cet appareil.

La carte n'est **réécrite que si elle a changé**. Une carte de fabrication fait
des dizaines de méga-octets ; changer une fréquence ne doit pas les renvoyer.

### Ce que l'outil refuse de faire à votre dossier

Il n'y a **aucune route de suppression**. Le serveur ne crée que des
sous-dossiers dont le nom a passé une liste de ce qui est *permis* — pas de
séparateur, pas de `..`, pas de nom réservé par Windows, quatre-vingts
caractères au plus — et il n'écrit que les trois fichiers nommés ci-dessus, les deux de la
recherche d'antenne (`recherche.json`, `rapport-recherche.html`), le journal des simulations
(`journal-simulations.jsonl`), les rapports de salve de test (`rapport-salve-test-<date>.html` et
`.json`, à la racine des projets), et les dossiers de calcul sous `calculs/`. Un
outil qui écrit dans un dossier choisi à la main ne doit pas avoir de moyen
d'en détruire le contenu par une requête.

La seule exception est bornée : enregistrer retire `carte.json` ou
`resultats.json` quand la page les déclare vides (un projet qui repart d'un
dessin) ; dans un autre projet que celui qui est ouvert, il faut en plus l'accord
demandé par la page.

### Où vivent les données

| quoi | où |
|---|---|
| les projets | le dossier de travail : par défaut `~/Documents/Antennes openEMS` (`~/Antennes openEMS` sans dossier Documents), ou celui de `--projets DIR` (`PROJETS/ANTENNA` sous WEB·SUITE, un dépôt à part) |
| un calcul sans projet ouvert | `openems_antenne/` dans le dossier temporaire du système |
| le dossier de travail retenu, le débit mesuré, les fils de calcul, le moteur rapide, le dernier banc de vitesse | `~/.antenne-openems.json` |
| le jeton réseau, l'autorité et le certificat HTTPS, communs aux web tools du poste | `~/.web_tools/` |
| la disposition des panneaux et les préférences d'affichage | le stockage local du navigateur, sur chaque appareil |

## Les sept étapes, et pourquoi elles existent

Une simulation FDTD d'antenne échoue toujours de la même poignée de façons, et
**aucune de ces façons ne se voit dans le résultat**. Un S₁₁ calculé avec une
marge d'air trop courte, une permittivité devinée ou un port mal orienté ne
ressemble pas à une erreur : il ressemble à un résultat. Chaque étape existe
pour une de ces fautes.

### 1. Le cuivre — ce qui part au solveur

On désigne l'antenne en la **cliquant sur la carte** ; `Ctrl`+clic en prend
plusieurs morceaux, parce qu'une antenne coupée par un condensateur d'accord
n'est pas un net mais deux.

Ce qui est cliqué entre **par son net** quand le fichier en déclare un, et
**pièce par pièce** sinon. Beaucoup d'exports IPC-2581 ne portent aucune
connectivité : tout leur cuivre tombe alors dans un fourre-tout que le parseur
nomme `Non-Net`, et retenir ce « net » reviendrait à modéliser la carte
entière, antenne et masse confondues — le port exciterait un conducteur contre
lui-même. L'assistant le reconnaît, le dit, et retient la piste, le versement,
la pastille ou le via effectivement montrés du doigt. Chaque morceau retenu a
son jeton, et se retire du même clic.

Le net de **masse** est deviné (le plus grand versement dont le nom le dit, à
défaut le plus grand tout court, jamais un fourre-tout) et reste modifiable. Il compte autant que
l'antenne : une antenne imprimée rayonne **contre** son plan de masse, et le
tronquer change le diagramme et l'impédance.

Les **couches** se cochent une par une. C'est le principal levier sur la taille
du maillage, et c'est pourquoi il est à l'étape 1 et non caché dans les
réglages.

#### La classification des nets (GND, PWR, Signal) & préréglages de simulation

Pour les cartes complexes où cohabitent des dizaines ou centaines d'équipotentielles,
le bouton **« ⚡ Classifier »** du panneau Nets ouvre une modale dédiée :
- **Auto-détection multi-critères** : lit l'attribut officiel IPC-2581 `netClass`
  s'il est présent (`GROUND`, `POWER`, `SIGNAL`), applique des expressions
  régulières exhaustives sur les nomenclatures usuelles (`GND`, `0V`, `VCC`, `VDD`,
  `+3V3`, `1V8`...), calcule la tension nominale des rails, repère les condensateurs
  de découplage reliant une alimentation à la masse, et détecte les versements de
  cuivre surfaciques (> 25 % de l'aire de la carte).
- **Contrôle segmenté immédiat** : chaque net s'assigne d'un clic en ⏚ **GND**,
  ⚡ **PWR** ou 〰 **Signal**. Des filtres rapides par boutons (`Tous`, `Signal`,
  `PWR`, `GND`) et une recherche textuelle permettent un tri instantané.
- **Préréglages de simulation automatiques** : valider applique immédiatement
  le plan de masse dominant, configure les garde-fous pour les lignes RF / signaux
  rapides (SI) et identifie les plans d'alimentation pour l'intégrité de puissance (PI).

#### Le nettoyage géométrique transparent et la masse cachée

Sur une carte de fabrication réelle (comme le cas d'école `P01x274PCB-C.xml`, avec ses milliers de pastilles),
quatre simplifications automatiques évitent au solveur des millions de cellules inutiles :

* **La masse cachée par le plan de référence** : sur un empilage multicouche, le
  cuivre de masse situé entièrement derrière le plan de masse de référence (opaque
  en FDTD aux fréquences de calcul) ne participe pas au rayonnement de l'antenne.
  L'outil le retire automatiquement ainsi que les vias de couture devenus orphelins.
  Une case **« Garder toute la masse »** permet de désactiver ce filtre pour
  comparer — sur une carte 4 couches, l'écart sur le rayonnement est typiquement
  inférieur au dixième de décibel, pour un gain de maillage et de temps considérable.
* **L'absorption des polygones recouverts** : les pastilles et pistes tracées
  *à l'intérieur* d'un plan plein sur la même couche constituent le même métal.
  Leurs arêtes ajoutaient des dizaines de lignes de maillage parasites sans décrire
  la moindre frontière physique : elles sont désormais absorbées et décomptées.
* **L'écart des polygones dégénérés** : les débris d'exportation CAO inférieurs à
  1 µm (rayons de pastilles thermiques discrétisés, contours aplatis) tiraient la
  largeur de cuivre minimale vers zéro et faussaient le pas fin du maillage. Ils
  sont éliminés à l'entrée.
* **La réduction d'empilage** : deux couches diélectriques identiques séparées
  par une couche conductrice entièrement vide (aucun cuivre retenu, aucun via,
  aucun port) sont fusionnées en un seul diélectrique continu d'épaisseur cumulée,
  allégeant le maillage en Z.

### 2. L'empilage — ce que le fichier ne dit pas

Beaucoup de fichiers IPC-2581 ne listent que leurs conducteurs : l'épaisseur
des diélectriques et leur permittivité sont des informations de fabrication, et
l'outil de CAO ne les exporte pas toujours. **Une permittivité fausse de 10 %
déplace la résonance d'environ 5 %** — assez pour être hors bande sans savoir
pourquoi. Chaque valeur porte donc sa provenance : `fichier`, `saisi` ou
`supposé`.

### Les pertes du diélectrique, deux façons de les dire

* **Conductivité équivalente** (défaut) — κ = 2πf·ε₀·εᵣ·tanδ, la seule forme
  qu'openEMS accepte directement. Elle n'est juste qu'à **une seule
  fréquence** : ailleurs tanδ varie comme 1/f, alors qu'un stratifié réel le
  garde à peu près constant. Sur 2–3 GHz, l'écart aux bords atteint **25 %**.
  La fréquence de référence se choisit ; l'écart est affiché.
* **Pôles de Debye** — une somme de relaxations réparties en logarithme, qui
  tient tanδ plat sur toute la bande : **0,02 %** d'écart sur une bande
  étroite, 2,4 % sur une décade. L'écart affiché est **mesuré sur le jeu de
  pôles retenu**, pas promis par le modèle.

  Ce matériau n'était pas atteignable par les liaisons Python (CSXCAD 0.6.3
  n'expose aucune classe dispersive), et l'ancien script devait convertir le
  `<Material>` en `<DebyeMaterial>` dans le XML. L'outil écrit aujourd'hui ce XML
  lui-même, et y pose le `<DebyeMaterial>` directement, pôle par pôle.

  Une borne dure : openEMS **saute en silence** tout pôle dont le temps de
  relaxation ne dépasse pas deux pas de temps. Les pôles sont donc bornés à
  trois pas, et quand la borne mord, l'assistant le dit.

Le **modèle de cuivre** se choisit aussi ici, et le défaut n'est pas celui
qu'on croit :

* **Feuille conductrice** (défaut) — une surface sans épaisseur géométrique qui
  porte quand même la résistance du cuivre réel. À 2,4 GHz l'épaisseur de peau
  fait 1,3 µm : le courant ne voit pas les 35 µm de la couche, seulement sa
  résistance.
* **Conducteur parfait** — aucune perte. Pour dégrossir une géométrie.
* **Volume** — l'épaisseur entre dans le maillage. Comme le pas de temps FDTD
  est commandé par la **plus petite** cellule du domaine, une couche de 35 µm
  ralentit la simulation entière d'un facteur dix ou plus. À ne garder que si
  la géométrie de la tranche compte vraiment.

### Les revêtements extérieurs — la couche la plus coûteuse était la seule qu'on ne voyait pas

Un fichier IPC-2581 déclare son **masque de soudure** dans l'empilage comme
n'importe quelle autre couche : sur `antenna4c.xml`, `Resist-A` et `Resist-B`,
15 µm de résine de part et d'autre de la carte. Le tableau de cette étape, lui,
ne montrait que deux sortes de lignes — les conducteurs, et le diélectrique
**entre** deux conducteurs. Un vernis n'est ni l'un ni l'autre : il est posé
**sur** le cuivre extérieur, hors de tout intervalle. Il partait donc au
solveur sans jamais s'afficher.

Ce qu'il apporte est faible mais compte au réglage final : 25 µm d'εᵣ 3,8 abaissent la
résonance de 0 à 2 % (simulé sur cinq cartes de Texas Instruments, le plus sur les méandres
serrés). **Cochez la case pour le dernier calcul d'une antenne imprimée.** Ce qu'il coûte dépend de la carte : **les deux faces d'une couche de
l'empilage portent chacune une ligne de maillage obligatoire**, et 15 µm entre
deux lignes font une cellule quarante fois plus fine que le pas visé. Le pas de
temps FDTD suit la plus petite cellule de **tout** le domaine. Mesuré sur une
carte d'essai qui reprend l'empilage d'`antenna4c` — quatre couches,
120 × 55 mm, bande centrée sur 868 MHz, quatre millions de cellules :

| | plus petite cellule du domaine | pas de temps | durée annoncée |
|---|---|---|---|
| avec les deux vernis | 15 µm, en z | 0,0497 ps | 21 h |
| sans eux | 200 µm, dans le plan | 0,404 ps | 2 h 30 |

Sur une antenne à 2,4 GHz déjà maillée fin (AN043), il ne coûte qu'un facteur 2 sur le pas de temps.

Le maillage ne perd que cent mille cellules sur quatre millions : **ce n'est
pas une économie de mémoire, c'est le pas de temps et rien d'autre.**

Un revêtement extérieur plus fin que **50 µm** reste donc **hors du maillage**,
et il n'est pas effacé en silence : la couche a sa ligne dans le tableau, un
avis la nomme, et une case la remet. « Extérieur » se lit sur l'empilage et non
sur le nom de la couche — est extérieur ce qui n'est pas entre les deux cuivres
extrêmes, qu'un fichier nomme son masque `Resist-A` ou `L9`. **Ce qui est entre
deux conducteurs n'est jamais écarté**, si mince soit-il : c'est un substrat, il
porte le champ, et le supprimer collerait deux couches de cuivre l'une sur
l'autre.

Un masque **posé exprès** en mode conception, lui, reste dans le maillage sans
qu'on ait à le redemander : ce mode ne le pose pas d'usine, il le propose et
écrit ce qu'il coûte (voir plus bas). La borne des 50 µm ne vaut que pour ce qui
arrive dans un fichier sans qu'on l'ait demandé.

### 3. Autour — ce qui n'est pas sur la carte

Une antenne ne rayonne jamais toute seule : elle est dans un boîtier, au
dessus d'une batterie, au bout d'un câble. Le fichier IPC-2581 ne dit rien de
tout cela — il décrit une carte, pas un produit — et une simulation qui
l'ignore rend un diagramme propre et faux.

Quatre formes, saisies en coordonnées et visibles dans la vue 3D : **fil**
(polyligne épaissie : monopole, brin, câble), **cylindre** (vis, entretoise),
**boîte** (boîtier, batterie, écran ; plate, c'est un réflecteur) et
**sphère**. En métal ou en diélectrique. Une boîte peut **sortir de la simulation** par un bord : c'est le
**câble de mesure**, à poser pour comparer avec une mesure faite au bout d'un câble. Le gain n'est alors plus juste.

**Une antenne filaire se pose ici aussi**, en cotes et non en sommets : un
**brin coudé** (un pied plié soudé sur une pastille, puis un brin droit —
incliné à 90°, c'est un brin droit vertical) ou une **hélice** (antenne
ressort). Posez d'abord le port sur la pastille : le pied du fil s'y place, et
le port reste ce qu'il est pour une antenne imprimée, entre la pastille et la
masse. Pour le solveur c'est un « fil » comme les autres, à une différence
près : il porte un **pas de maillage** (cinq rayons pour un brin ; le huitième
du diamètre ou le quart du pas pour une hélice), et son emprise est maillée à
ce pas, une ligne sur chaque sommet. openEMS pose un fil sur les arêtes de sa
grille (`CalcPEC_Curves`) : sans ce pas, les spires d'une hélice tombent dans
la même cellule. Le modèle **refuse** un fil d'antenne dont le pied ne touche
aucun cuivre retenu, qui est soudé sur la masse, ou qui replonge dans la carte
au-dessus du cuivre. **Sans carte** : le même motif sur l'empilage « patch
suspendu sur 3 mm d'air » — la masse est une plaque nue, le port excite l'air
sous le pied.

**Une antenne 3D** — tôle pliée, PIFA, antenne du commerce — s'importe en STEP
juste en dessous. Dessinée dans [WEB_3D](../WEB_3D) avec l'origine au point de
soudure et Z vers le haut, puis exportée par « Exporter pour WEB_ANTENNA », ses
corps s'appellent « ANTENNE … » : à l'import ils passent en métal, l'origine de
la pièce est posée sur le port (bouton « origine au port » pour l'y ramener),
et le modèle **refuse** une antenne dont aucune face ne touche le cuivre retenu
de l'antenne. Mesuré de bout en bout sur une lame de 3 × 0,3 × 24,5 mm :
2,81 GHz, −15,7 dB ; une tige de 0,8 mm de même hauteur, 2,73 GHz.

Ces objets entrent dans l'emprise : la boîte d'air se mesure depuis eux aussi,
sinon un boîtier se retrouverait **dans** la couche absorbante — c'est-à-dire
hors du calcul, sans que rien ne le dise. Leurs faces portent des lignes de
maillage obligatoires.

Le métal est un **conducteur parfait**. Un boîtier en volume à conductivité
finie demanderait de mailler l'épaisseur de peau — quelques microns, hors de
portée — pour une différence qui se compte en centièmes de décibel.

Ce n'est **pas un éditeur 3D** : quatre formes et des nombres. Une pièce
mécanique réelle — un boîtier avec ses parois, ses bossages, ses congés — ne
se saisit pas en coordonnées : elle **s'importe**, en STEP, dans cette même
étape (voir « Le boîtier et les piles » juste en dessous).

### Le boîtier et les piles — des pièces STEP, une matière par corps

C'est le boîtier qui déplace la résonance : une paroi plastique d'εr ≈ 3 à
quelques millimètres d'une antenne imprimée la tire vers le bas de plusieurs
pour cent, et une pile métallique derrière elle lui coupe une part de son
rayonnement. Sa géométrie existe déjà, dans l'outil de mécanique : l'étape
« Autour » la prend telle quelle.

* **Importer** un fichier **STEP, IGES, BREP ou STL** (bouton, ou dépôt sur le
  bloc). Le STEP est lu **dans le navigateur** par OpenCascade compilé en
  WebAssembly — le même noyau que [WEB_3D](../WEB_3D), posé dans
  `js/vendor/occt/` — et triangulé à la finesse d'une grille FDTD (0,1 mm de
  flèche), pas d'un rendu. Chaque solide du fichier devient un **corps**.
* **Ou poser un modèle** : un **boîtier de principe** autour de la carte (jeu,
  hauteur au-dessus et en dessous, épaisseur de paroi réglables), ou une
  **pile** — CR2032, CR2450, AA, AAA, 18650, LiPo 503450 —, métallique, aux
  cotes des normes.
* **Chaque corps reçoit sa matière** : métal (conducteur parfait), un
  plastique de la liste — ABS, PC, PC/ABS, PA66, PA66-GF30, PLA, PMMA, PP,
  PTFE, silicone, verre, FR-4, alumine, mousse —, un diélectrique saisi à la
  main, ou **ignoré**. Les εr et tan δ de la liste sont des valeurs
  **typiques** autour du gigahertz ; la fiche du fournisseur fait foi, et les
  champs se corrigent. La matière est **devinée** sur le nom que la mécanique
  a donné (« Battery », « Vis M2 », « Shield » → métal), et la **carte
  elle-même**, quand l'export la contient, est ignorée d'office : elle est déjà
  dans le modèle, exacte, cuivre compris.
* **Placer** : une position et trois angles (X, puis Y, puis Z, autour du
  centre de la pièce). Position et rotation à zéro laissent la pièce **où son
  fichier la met** : un export fait dans le repère de la carte tombe juste sans
  rien toucher. Un fichier dessiné ailleurs est ramené au milieu de la carte à
  l'import, et l'outil le dit. Les boutons *centrer sur la carte*, *poser
  dessus*, *poser dessous*, *centrer en Z* et les quarts de tour font le reste.

**Placer à la souris, dans la vue 3D.** Le bouton **3D** d'une pièce ouvre la
vue sur elle ; une barre, en bas de la vue, porte trois gestes.

* **Choisir** — un clic sur une pièce la choisit (elle s'allume en jaune, sa
  fiche aussi, et la ligne du corps touché — c'est ainsi qu'on reconnaît un
  corps qu'un export STEP a nommé « Admi05EC3FB26751 » ; sa taille est écrite
  sous son nom). Un second clic au même endroit prend la pièce **derrière** :
  une pile dans un boîtier fermé se choisit ainsi.
* **Déplacer** — glisser la pièce choisie : dans le plan horizontal, ou le
  long d'un seul axe (boutons, ou touches X, Y, Z). Un **pas** arrondit la
  position. Ailleurs que sur la pièce, le glisser fait tourner la vue, comme
  d'habitude. Au clavier : flèches, Page haut/bas pour Z, Maj pour dix fois
  plus.
* **Accrocher** — deux clics : sur la pièce, puis sur ce qu'elle doit
  toucher — la carte, le boîtier, une autre pièce.
  * *face → face* : la pièce **tourne** pour que les deux faces se regardent
    (case « orienter ») et vient au **contact**, à plat ; « centrer » amène en
    plus le centre de sa face sur celui de l'autre. C'est le geste qui pose
    une pile sur un bossage, ou une coque sur la carte.
  * *point → point* : un point sur un point. Le point pris est le plus proche
    du curseur parmi les sommets, les milieux d'arête **et le centre de la
    face** — viser le milieu d'un disque donne son centre, que la
    triangulation ne porte pourtant pas.
  * *point → face* : la pièce glisse le long de la normale jusqu'au plan.

  Une bille et un anneau montrent ce qui sera pris, avant le clic. Maj vise
  **à travers** la première paroi touchée ; **masquer** retire une pièce de la
  vue (pas de la simulation) — le boîtier, le temps de poser ce qu'il
  contient. **Ctrl+Z** défait le dernier placement.

**Regarder.** La même barre porte le **rendu** — *plein* par défaut (le métal
gris acier, le plastique clair et mat, l'ignoré sombre), *transparent* ou
*filaire* —, une **coupe** par un plan X, Y ou Z qu'un curseur déplace (ce qui
est au-delà n'est ni dessiné ni visé), et les **masques** : chaque corps et
chaque pièce a sa case « visible » dans sa fiche, et *masquer le corps* /
*la pièce* fait la même chose depuis la vue. Masquer ne touche pas à la
simulation, et c'est gardé dans le projet.

**La carte, telle qu'elle est.** La vue 3D dessine aussi la carte
électronique entière — son contour, le **cuivre de ses deux faces** en
texture (les mêmes chemins que la vue 2D, perçages découpés) et ses
**composants** en blocs — pour poser un boîtier contre elle, y accrocher une
face, voir qu'un bossage tombe sur un condensateur. Les composants ont une
**hauteur supposée** (0,3 × √surface, entre 0,35 et 4 mm) : le fichier
IPC-2581 ne la donne pas. Cette représentation ne part pas au solveur ; ce qui
y part est dessiné par-dessus — le substrat et le cuivre retenu.

**La carte se place comme une pièce.** Elle se choisit d'un clic dans la vue
3D — y compris à travers un boîtier opaque —, se glisse, se tourne, s'accroche
face contre face, s'annule par Ctrl+Z, et sa fiche (en tête de la liste des
pièces) porte sa position et sa rotation, un quart de tour par bouton et
« ↺ origine ». Déplacer la carte déplace **la carte** : les pièces restent où
elles sont.

Le solveur, lui, ne voit jamais la carte bouger, et c'est voulu : sa grille
est alignée sur elle, et tout ce qu'il reçoit — cuivre, ports, substrat — est
compté dans le repère de la carte. La page garde donc la place de la carte
dans l'**assemblage**, et envoie les pièces **vues de la carte**
(B⁻¹ ∘ pièce). Tourner la carte de +90° envoie le boîtier tourné de −90° :
c'est la même physique, et le banc vérifie que B · (pièce vue de la carte)
redonne exactement la pièce dans l'assemblage. Tourner la carte d'un angle
quelconque met les parois du boîtier en biais dans la grille — des marches
d'escalier : c'est la vérité du calcul, pas un défaut de l'outil.

**Le substrat de la carte entière.** Par défaut, le stratifié simulé suit
désormais le **contour de la carte** (le `<Profile>` du fichier) et non la
seule emprise du cuivre retenu : une carte dont on n'a retenu que l'antenne
était simulée avec un stratifié tronqué, et la paroi d'un boîtier voyait une
carte plus petite que la vraie. Le substrat part en `AddLinPoly`, ses bords
droits portent une ligne de maillage, et l'emprise — donc le maillage fin —
couvre toute la carte — au pas de son stratifié, le pas fin restant sur le
cuivre. La case, en tête du bloc des pièces, rend l'ancien comportement ; un
projet enregistré avant cette option se rouvre avec l'ancien substrat, pour
que ses résultats restent comparables.

Aucun de ces gestes ne place la pièce de lui-même : il écrit sa position et sa
rotation, comme les champs de la fiche, et le modèle est revérifié. **Sans
modèle** — le serveur a refusé, le port n'est pas encore posé —, la vue 3D
dessine quand même la carte, en plaque, et les pièces : placer le boîtier est
souvent la première chose qu'on fait.

**Un solide fermé, ou rien — et c'est vérifié.** CSXCAD décide qu'une cellule
est dans la pièce en comptant les traversées d'un rayon. Sur une surface
**ouverte**, ou dont les sommets ne sont pas recollés, il répond « dehors »
partout, **sans un avertissement** : vérifié sur CSXCAD 0.6.3, un cube dont
les sommets sont dupliqués par face — c'est ainsi qu'OpenCascade les rend —
est vu vide jusqu'en son centre. La page **recolle** donc les sommets, compte
les arêtes qui ne bordent qu'une face, et **répare** ce qui se répare sans
toucher à la forme : sommets recollés à une tolérance croissante (jusqu'à
0,05 mm, par distance vraie et non par arrondi), **jonctions en T** coupées
(un sommet d'une face au milieu d'une arête de la voisine), **petits trous**
bouchés (moins d'1 mm² ou 2 mm de diagonale). Une vraie ouverture — un
couvercle absent — reste ouverte : la boucher serait inventer de la matière.
Un corps encore ouvert naît **ignoré**, marqué en rouge, avec un bouton
*réparer* aux tolérances élargies (0,2 mm, trous jusqu'à 5 mm²) ; lui donner
une matière fait refuser le modèle, avec la raison. Ce qui a été réparé est
écrit sur la ligne (✓, et le détail au survol). Le serveur refait la
vérification.

**Une ligne de maillage sur chaque paroi.** Une paroi de 1,5 mm qui tombe entre
deux lignes d'une grille à 3 mm est vue à moitié, ou pas du tout, selon
l'endroit où elle tombe — et le boîtier change d'épaisseur quand on le déplace.
Les grandes faces planes de chaque corps (alignées sur un axe, plus d'1 mm²,
seize par axe au plus) portent donc une ligne d'**affinage** : une paroi plus
épaisse que le quart du pas garde ses deux faces, donc au moins une cellule
entière à son épaisseur exacte.

**Le pas fin reste sur le cuivre.** Le maillage a trois zones par axe : l'air,
le pas « extérieur » — λ/20/√εr de la matière la plus lente qu'on y trouve,
une paroi de verre, le stratifié de la carte entière — dans le boîtier et la
carte au-delà du cuivre, et le pas fin du diélectrique, tenu par la largeur
des pistes, dans la seule emprise du cuivre et de ses ports. Avant, tout le
boîtier était maillé au pas des pistes : sur un boîtier de 190 × 190 × 80 mm
autour du patch, 34,9 M cellules (≈ 7 h 45) ; aujourd'hui 4,6 M (≈ 1 h), pour
2,9 M sans boîtier.

**Ce qui part au solveur.** Chaque corps devient un `AddPolyhedron` fermé,
écrit **dans le script** (sommets placés en flottants 64 bits, compressés et
encodés) — pas dans un STL à côté, qui se perdrait à la première copie. Un
plastique a la priorité 0 et **cède à la carte** là où ils se recouvrent (un
bossage contre le stratifié) ; un métal a la priorité 20. Un corps ignoré ne
voyage même pas avec ses triangles. La vue 3D dessine les triangles de la page
avec **la matrice que le serveur a appliquée** : le métal opaque, le
diélectrique translucide, l'ignoré en fantôme gris — c'est ainsi qu'on vérifie
qu'un export mécanique tombe sur la carte. Le projet garde les pièces,
triangles compris, et le rapport liste chaque corps avec sa matière.

### 4. La bande — elle commande tout le reste

La longueur d'onde **la plus basse** donne la marge d'air ; la **plus haute**
donne le pas de maillage. Une bande deux fois plus large, c'est huit fois plus
de cellules.

L'**excitation**, elle, est plus large que la bande analysée — une demi-octave
au minimum. La durée de l'impulsion varie comme l'inverse de sa largeur : une
bande d'analyse à ±15 % donnerait une impulsion de près de dix mille pas de
temps, et openEMS refuse de s'arrêter avant qu'elle ne soit finie. Exciter
large raccourcit le calcul, et cela évite en prime de lire les bords de la
courbe là où l'impulsion n'a presque rien mis.

Les trois champs partagent une **liste d'unités** Hz / kHz / MHz / GHz. Elle
n'est pas là par confort : écrire `868` dans un champ étiqueté GHz est une
faute qui ne se voit pas, et qui ne produit ni refus ni champ vide. Changer
d'unité **ne change pas la fréquence**, seulement son écriture : 2,45 GHz
devient 2450 MHz. Garder le nombre écrit divisait par mille, sans un mot, une
bande venue du fichier ou d'un motif ; un nombre tapé dans la mauvaise unité se
voit tout de suite une fois converti (868 GHz devient 868 000 MHz) et se retape.

### 5. Les ports — par où l'onde entre, et ce qui en ressort

Un port localisé est une résistance de 50 Ω **entre deux conducteurs**,
orientée dans le sens du champ électrique. Trois fautes reviennent toujours,
et les trois sont refusées plutôt que rendues :

* une hauteur nulle (les deux couches se touchent) ;
* un port qui relie une couche à elle-même ;
* un port posé hors du cuivre retenu.

**Ce qui part au solveur est une ligne, pas une boîte**, et ce n'est pas un
détail de style. openEMS mesure le courant du port en intégrant H sur une
surface qui est *toute l'empreinte du port*, prise à mi-hauteur. Donner à
cette empreinte la largeur du ruban revient à y compter, en plus du courant du
port, le courant de déplacement qui traverse le diélectrique sous le ruban — et
celui-là n'est pas du courant de port. Mesuré sur le patch 2,45 GHz de
l'exemple : avec une empreinte de 1,56 × 3,11 mm, la résonance n'apparaît pas
du tout ; avec la ligne, à géométrie et maillage identiques, elle revient.
C'est aussi la forme qu'emploient tous les exemples d'openEMS.

**On définit un port en piquant deux points** (`js/55-port-points.js`) : le
premier sur l'antenne, le second sur la masse. Une flèche montre le sens, du
point 1 au point 2 ; « Inverser le sens » la retourne. Les points se piquent :

* sur la **carte 2D** : l'outil prend le cuivre d'antenne, puis la masse la plus
  proche, et aimante le second point à l'aplomb du premier ;
* dans la **Coupe** (bouton à côté de « 2D / 3D ») : une tranche de l'empilage à
  l'échelle, où l'on choisit la couche en cliquant dessus ;
* sur la **vue 3D** : cliquer une hélice, un brin ou une tôle désigne son pied.

Les couches et les cotes de chaque point se retouchent à la main, et « ⌖ » en
repique un seul. Ce que font les deux points :

| Les deux points | Le port |
|---|---|
| au même endroit, deux couches voisines | vertical, de l'antenne à la masse |
| au même endroit, d'autres masses entre les deux | un **via traversant isolé** |
| sur la même couche | dans le plan ; les points sont ramenés aux bords de la fente |
| en biais, dans le vide, sur le même conducteur | refusé, avec la raison ; le calcul ne part pas |

**Le via traversant isolé** part de l'antenne, traverse toute la carte, et chaque
autre couche est percée autour de lui. La source est dans cet isolement, sur la
masse choisie, de la pastille vers la masse. Le choix « Masse : face arrière, par
un via » le demande aussi quand une masse est juste dessous. Perçage, pastille
et isolement se règlent (0,3 / 0,6 / 1,2 mm d'origine, 0,2 / 0,45 / 1,0 mm si le
premier jeu ne tient pas). Sont refusés : une pastille qui touche la masse
voisine, un autre via trop proche, une masse absente à côté du via.

**Le port coplanaire (CPW)** se pose d'un clic sur le ruban : l'outil le centre,
mesure la largeur du ruban et ses deux fentes, cherche un plan de masse dessous et
donne l'impédance estimée de la ligne. Il prévient si un bout de ruban pend
derrière le port, et sait le ramener au début du ruban.

Le genre « localisé » (tout à la main) reste disponible. Le port coaxial a été retiré :
un ancien projet qui en contient un se rouvre avec ce port à reposer, et un message le dit.

#### La ligne d'alimentation, et l'impédance au pied de l'antenne

**L'impédance est lue là où le port est posé**, c'est-à-dire au bord de la
carte quand l'antenne est alimentée par un ruban : le plan de référence est
celui du port, pas le pied de l'antenne. Déclarer la **longueur** et la
**largeur** du ruban qui les sépare permet de l'y ramener, et les deux
impédances s'affichent alors côte à côte — jamais l'une à la place de l'autre :
la première est une mesure, la seconde en est une rotation calculée. En mode
conception, les motifs qui ont une ligne d'alimentation la déclarent tout
seuls, à la pose comme au balayage.

**Cela n'améliore aucune adaptation, et ne le prétend pas.** Une ligne sans
perte dont l'impédance caractéristique est celle de référence ne change pas
|Γ| : elle le fait **tourner**. Le désembedage déplace donc l'impédance lue du
tout au tout, et l'adaptation d'un demi-décibel — ce que six millimètres de
FR-4 à tanδ = 0,02 dissipent, et rien de plus. Mesuré sur le patch du gabarit,
la ligne **doublée** : S₁₁ passe de −0,64 à −1,20 dB à 2,45 GHz pendant que Z
au port passe de 9,0 − 98,9j à 4,3 − 24,2j Ω. Une désadaptation ne s'explique
donc jamais par le plan de référence.

Deux réserves, écrites à côté du nombre et dans le script qui le calcule :

* le Z₀ et l'εᵣ effectif sont **analytiques** (Hammerstad), et donc ceux d'un
  ruban idéal — pas ceux de la ligne telle qu'elle est maillée. Ils se
  calculent sur la **largeur de la ligne**, et c'est le piège : prendre par
  mégarde la largeur du *patch* donne un εᵣ effectif de 3,99 au lieu de 3,27,
  un nombre parfaitement plausible et un résultat entièrement faux ;
* la rotation est **sans perte** : ce que la ligne dissipe reste dans le S₁₁
  lu. Près du bord de l'abaque — une antenne mal adaptée, |Γ| proche de 1 — la
  rotation amplifie toute erreur sur ces deux nombres, et l'impédance ramenée
  y est fragile. Elle se lit alors comme un ordre de grandeur, pas au dixième
  d'ohm.

#### Le port microruban (`MSLPort`), expérimental

Quand la ligne est déclarée, une case du panneau du port la fait mesurer **par
le solveur** au lieu de la calculer : le port microruban d'openEMS se pose sur
le ruban dessiné, du point d'alimentation au pied de l'antenne, avec sa
résistance de source au début et ses sondes de tension et de courant au
milieu. Il mesure le Z₀ et la propagation de la ligne **telle qu'elle est
maillée**, et ramène l'impédance au pied par elles. Rien n'est prolongé hors
de la carte : la géométrie simulée reste celle qui est dessinée. La direction
du ruban se lit au bord du plan de masse le plus proche du port.

Il reste **expérimental**, en option. Sur le patch corrigé à 2,45 GHz, il
mesure 47,5 Ω de Z₀ (50 calculés). Il plaçait la résonance 1 % au-dessus du
port localisé, et la campagne du 22/10/2026 a dit pourquoi : c'est le maillage,
le port localisé était sous-maillé (2,450 GHz, contre 2,468 sous les lignes du
`MSLPort` et 2,476 pour le `MSLPort` lui-même). Le ruban déclaré se maille
désormais fin sous les deux ports, et l'écart restant est de 0,3 %.

#### Un port collé sur la grille, au chiffre près

Une boîte d'excitation est **plate dans deux directions** : c'est un segment,
pas un volume. openEMS y cherche une composante de champ à exciter, et un
segment posé à quatre **microns** de la ligne de maillage n'en contient
aucune. Le solveur le dit une fois — `Unused primitive (type: Box) detected in
property: port_excite_1` — au milieu de trois cents lignes de démarrage, puis
il calcule jusqu'au bout un champ rigoureusement nul : énergie à 0,00e+00 d'un
bout à l'autre, aucune résonance, et tout le temps de calcul dépensé. C'est la
panne la plus chère que cet outil puisse produire, et la moins visible.

Les quatre microns venaient de **deux arrondis qui ne se parlaient pas** : les
lignes obligatoires sont arrondies au milliardième de millimètre, et le script
écrivait les lignes de maillage à cinq décimales quand il écrivait les côtes du
port à six. Un port à y = 30,111544 tombait sur une grille qui disait
30,11154. Aucune relecture de l'un ou de l'autre ne pouvait le montrer : il
fallait comparer les deux. Le port d'une antenne dessinée à la main tombe
souvent sur un compte rond et ne montrait rien ; celui du patch d'essai, dont
la côte sort d'une formule, tombait à côté **à chaque fois**.

Il y a donc deux verrous, et il en faut deux : les côtes des ports sont
**collées** sur la ligne de maillage la plus proche (elles y étaient posées en
lignes obligatoires — l'écart n'est qu'un arrondi), et le script écrit les
lignes et les côtes à la **même précision**. Deux nombres égaux dans le modèle
doivent s'écrire pareil, sinon le collage ne survit pas à l'impression. Si le
déplacement dépasse l'arrondi, l'assistant crie : cela voudrait dire qu'une
ligne obligatoire a été perdue en route.

#### Le port court-circuité par le cuivre lui-même, et le piège des pastilles parasites

Un cas particulièrement sournois se produit sur les circuits multicouches complexes
(rencontré sur `P01x274PCB-C.xml`) : une pastille de composant ou de test appartenant au
net d'antenne se retrouve dupliquée par l'outil de CAO sur la couche de masse,
dans une réserve (antipad) située *directement sous le port*.
Les deux bornes du port touchent alors le même potentiel ou un îlot parasite,
le solveur FDTD résout un court-circuit franc, et le S₁₁ ressemble à s'y méprendre
à une courbe de réflexion physique. Le calcul va au bout sans la moindre erreur,
et l'opérateur croit analyser son antenne alors qu'il mesure un court-circuit.

L'outil intègre un **contrôle topologique préventif** :
- Il vérifie la présence et la nature du cuivre sous chaque borne du port.
- Si une pastille d'antenne isolée de la masse se trouve sous le port côté masse,
  ou si la masse est présente des deux côtés du port, un avis **grave** bloque la
  validation avant tout lancement inutile.

#### Désignation intelligente au clic

Poser le port sur une antenne alors qu'aucun cuivre n'a encore été retenu (étape 1
laissée vierge) **désigne automatiquement le cuivre sous le curseur** comme antenne
(par son net s'il existe, ou pièce par pièce), en ignorant le plan de masse sous-jacent.
De plus, l'antenne est toujours prioritaire sur la masse lors de la détection de la
couche et de la largeur de ruban : cliquer sur un ruban de face inférieure ne lui
attribue plus par erreur la couche du plan de masse supérieur qui le croise.

#### Plusieurs ports, et le couplage

Un seul port donne le S₁₁. Deux donnent en plus le **S₂₁**, et c'est la seule
grandeur qui réponde à « ces deux antennes se gênent-elles ? » — elle ne se
déduit d'aucun S₁₁, et elle décide pourtant du sort d'un produit à deux
antennes : deux brins à 15 dB d'isolation partagent leur puissance au lieu de
la rayonner, et le diagramme de chacun devient celui de l'ensemble.

**Pour des paramètres S, un seul port excite à la fois, et ce n'est pas un
réglage mais une définition.** S(j,i) vaut « ce qui sort de j QUAND SEUL i excite » : deux
excitations simultanées superposent leurs ondes dans la boîte, et aucun
paramètre S ne se déduit du mélange. Les autres ports sont donc posés **en
charge** — fermés sur leur impédance, ils absorbent ce qui leur arrive et le
mesurent, exactement comme un analyseur de réseau à un port chargé. Une
simulation rend donc **une colonne** du tableau S, celle du port excité ;
l'autre colonne demande une seconde simulation, l'excitation déplacée.
Plusieurs ports excités ensemble forment un **réseau** (ou une paire
différentielle, voir plus bas) : le résultat est alors la réflexion *active* de
chaque port, pas un paramètre S. Seules deux excitations au même endroit sont
refusées, avec la raison.

Le couplage est affiché **à côté du S₁₁** et non dans un onglet où personne
n'irait le chercher, avec sa valeur à la résonance et sa pire valeur sur la
bande.

#### Alimenter un réseau : par le cuivre, ou port par port

| | un seul port, répartiteur gravé | plusieurs ports qui émettent ensemble |
|---|---|---|
| qui règle les phases | la longueur des lignes : le faisceau est fixe | le champ « phase » de chaque port : le faisceau s'oriente |
| ce qu'on lit | un vrai S₁₁, pertes des lignes comprises | un coefficient de réflexion *actif* par port, sans les pertes du répartiteur |
| pour quoi | la carte à fabriquer | un réseau à déphaseurs, ou étudier les éléments avant de tracer les lignes |

Le motif **Réseau 4 × 4 de patchs** fait les deux : la case « répartiteur gravé » passe de l'un à
l'autre, et Δφx / Δφy posent les phases des huit ports (Δφy = 60° incline le faisceau de 16°).
**Exemples › Réseau 8 ports** pose le second d'un clic : « Lancer les 8 calculs » alimente les ports un
par un, puis « Viser θ » et les curseurs de phase orientent le faisceau sans relancer. Sur un
dessin à vous : ajoutez les ports à l'étape « Les ports », puis choisissez l'excitation « Réseau
déphasé ». Neuf ports au plus.

### Les ports, par l'usage — ce qui a été ajouté pour aller plus vite

**Poser un port sans chercher.** À l'ouverture d'une carte, l'outil repère les
connecteurs RF (SMA, U.FL, MMCX…), les points de test et les passifs en bout
de ligne, et les propose aux étapes « Le cuivre » et « Les ports » : un clic
sur « Simuler depuis J1 » pose le port sur la pastille de signal et désigne
l'antenne. Un composant sélectionné s'ajoute à la liste. À l'étape du cuivre,
un clic sur une piste l'ajoute à l'antenne — la case « clic direct » le coupe.
Le connecteur lui-même n'est pas simulé : le port est posé sur la carte.

**Plusieurs ports ensemble.** Le sélecteur d'excitation propose : un port à la
fois, différentiel (0° / 180°), ou réseau déphasé (une phase par port). Un port
dans le plan posé entre deux brins de l'antenne est accepté comme alimentation
différentielle. Le serveur refuse désormais, par un avis grave, un port dans
le plan dont le milieu est sur du cuivre : il est en court-circuit.

**La source s'étale sur la largeur de la piste** (26/12/2026, `_etaler_ports`), sur les lignes de
grille déjà posées et sans déborder du cuivre. Avant, elle tenait sur une seule arête : 0,5 à 0,8 nH
de trop en série sur 1,5 mm de FR-4, soit 20 Ω de réactance à 5 GHz, trouvés en comparant à un second
solveur (EMerge, éléments finis). Un port posé au milieu d'un cuivre plus large que sa maille reste une arête.

**Une forme de source expérimentale**, à recouper avant de s'y fier : le **port coplanaire
symétrique** (deux bras de 2R, du ruban central vers les deux masses qui le bordent — un seul
bras n'exciterait qu'une fente).

**Après le calcul.** L'onglet **Smith** trace l'impédance sur l'abaque et
propose un réseau d'adaptation en L, Pi ou T, en valeurs E24, avec des curseurs
qui redessinent la courbe en direct. L'onglet **Rayonnement** garde la phase
du champ lointain : il sépare les composantes circulaires droite et gauche et
donne le **rapport axial** (0 dB = cercle parfait, 3 dB = limite d'usage
GNSS) ; le sens droite / gauche est à recouper sur une mesure. La vue 3D
dessine le **lobe** autour du produit (bouton « Lobe ») : deux contours avec
les deux plans de coupe habituels, une surface complète si l'on coche « Lobe
complet pour la vue 3D » à l'étape du calcul (douze plans). Le bouton
**Rayonnement**, à côté de 2D et 3D, place la carte **à l'intérieur** de son
diagramme, transparent et assez grand pour la contenir : on voit où est l'antenne
et vers où elle rayonne. Avec deux coupes seulement, la surface y est **estimée**
entre elles — l'aide de la vue le dit ; la taille du diagramme n'est pas à
l'échelle. Au-dessus du diagramme,
une case par **plan φ** choisit ceux qu'on affiche. Sous le **tableau
S**, des curseurs de phase combinent les ports sans relancer : réflexion
active de chaque port, part de puissance qui revient, pire couplage, modes
différentiel et commun.

**Un réseau, sans relancer.** Chaque colonne du tableau S garde son champ
lointain **complexe** (E_θ et E_φ, avec leur phase), à la fréquence visée et
rapporté à l'onde incidente de son port. La structure est linéaire : la page
somme ces champs avec les phases voulues, et c'est le vrai diagramme de
l'ensemble, couplages compris. Sous le diagramme, dès deux ports :

- un **curseur de phase par port**, et le diagramme suit en direct (la vue 3D,
  au relâchement) ;
- **Viser θ** règle toutes les phases pour envoyer le faisceau dans une
  direction, dans le plan choisi ; **Balayer le faisceau** le promène seul de
  −60° à +60° ;
- **Comparer à une simulation avec retards** lance *une* simulation, tous les
  ports actifs avec ces phases, la trace en pointillés sur la somme et donne
  l'écart en dB.

Le niveau affiché est le **gain réalisé** (ce qui revient aux ports est
compté), cherché tout autour de l'antenne, un plan tous les 15°, même quand
seules les deux coupes d'usage sont tracées. Un tableau enregistré avant le
25/12/2026 n'a que ses coupes : relancez-le pour un maximum sûr.

### 6. La boîte — l'air, la PML, le maillage

**La marge se compte en deux morceaux, et les confondre coûte cher.**

1. l'**air physique** entre l'antenne et le début de la couche absorbante : un
   quart de la longueur d'onde à la fréquence la plus basse. C'est la distance
   au bout de laquelle le champ proche réactif s'est assez éteint pour que la
   PML n'ait plus à l'absorber ;
2. la **PML elle-même**, qui occupe les N cellules les plus extérieures. Ce
   n'est pas de l'air : ce qui s'y trouve n'est pas simulé, il est mangé.

Une marge de « λ/4 » tout court place donc la PML **sur** l'antenne : avec un
pas d'air de λ/20, huit couches de PML font 0,4 λ. Le conseil rendu est la
somme des deux, et le panneau affiche toujours l'air qui reste réellement.

Le maillage vise vingt cellules par longueur d'onde, divisées par √εᵣ là où la
vitesse est plus faible — **mais λ/20 ne voit que la longueur d'onde**, et une
antenne imprimée n'est pas faite que de cela. Sous un ruban de 3 mm le champ
tourne sur la largeur du ruban, qui peut valoir le quart de la cellule que
λ/20 autorise ; le calcul tourne alors sans se plaindre et rend une antenne
**qui ne résonne pas**. Le pas dans le diélectrique est donc aussi borné par
la largeur du cuivre le plus étroit, divisée par quatre.

Cette seconde règle est plafonnée par un **budget** : deux cents lignes par
axe dans l'emprise du cuivre. Une pastille de 0,2 mm ne doit pas emmener la
carte entière avec elle. Quand le cuivre n'est pas résolu, l'assistant le dit
— **y compris quand le pas a été saisi à la main**, ce qui est le cas où cela
compte le plus : un pas de 0,8 mm entré pour aller vite, sur des brins de
1,0 mm, ne fait qu'**une** cellule en travers du cuivre, et la résonance sort
plusieurs pour cent trop haut sans qu'aucune alerte ne le signale. Le pas
saisi reste saisi ; il est commenté, pas corrigé.

Le panneau dit aussi **laquelle des trois règles tient le pas** — λ/20, la
largeur du cuivre, ou le plafond de lignes — parce que cela seul dit si l'on
peut relâcher : un pas tenu par λ/20 se relâche en resserrant la bande, un pas
tenu par le cuivre ne se relâche qu'en acceptant de moins bien le résoudre.

### Deux pas dans le plan — le fond, et les bandes fines

Le plafond de deux cents lignes ne dit pas « ce cuivre est trop fin pour être
résolu ». Il dit **« raffiner toute la carte à ce pas-là coûterait plus de
deux cents lignes par axe »** — et c'est une autre affirmation. Une piste
large de 0,5 mm et longue de 20 ne demande le pas fin qu'**en travers**
d'elle-même, sur un demi-millimètre : le champ tourne sur la largeur du ruban,
pas sur sa longueur. C'est la largeur qui fixe l'impédance.

Le maillage a donc **deux pas dans le plan**. Le *fond* reste ce que le budget
de lignes permet ; des *bandes fines* sont posées en travers de chaque
polygone trop étroit pour lui, **et seulement sur l'axe où il est étroit**.
**Chaque arête du cuivre y suit la règle du tiers** : une ligne à un tiers de
cellule dans le métal, la suivante à deux tiers dehors, et le reste en parts
égales, plus deux cellules de marge de chaque côté pour que le lissage rattrape
le fond sans marche brutale. Quand les brins d'un méandre sont si serrés que
leurs bandes se touchent, elles n'en font plus qu'une ; coupée en parts égales
sans regarder les arêtes, elle les laissait tomber n'importe où entre deux
lignes, et la résonance d'un MIFA passait de 2399 à 2305 MHz en affinant la
grille. Calée sur les arêtes, elle donne 2460, 2467 et 2435 MHz pour des pas
multipliés par 1, 0,7 et 0,5.

**La largeur est celle des brins, pas de la boîte.** Une antenne importée arrive
souvent en **un seul polygone** : un méandre dont la boîte fait 15 mm et les
brins 0,5. Chaque brin droit, horizontal ou vertical, est mesuré entre ses deux
bords (`_largeurs`, `modele/src/modele/maillage.rs`) et reçoit sa bande, comme
s'il avait été dessiné à part.

**Trois défauts corrigés le 26/12/2026**, trouvés contre des antennes publiées :

* la règle du tiers était posée **à l'envers sur les bords gauche et bas** d'un cuivre large : le métal y
  gagnait une demi-cellule. Un patch sur nitrure d'aluminium mesuré à 2202 MHz passait à 2082 ; 2172 à l'endroit ;
* une ligne régulière pouvait tomber **au milieu de la paire** et défaire la règle : un patch de 5,8 GHz sautait
  de 5816 à 5646 MHz pour 0,03 mm de plus. Affiner la grille ne déplace plus un patch de 2,45 GHz que de 0,2 % ;
* **une fente étroite dans un cuivre large** n'avait aucune ligne à elle. Ses deux bords sont calés au tiers,
  deux cellules en travers (`_fentes`). Les fentes d'un plan de masse et l'écart entre deux polygones ne sont pas vus.

Au même endroit, un **fil du décor plus fin que la maille** (câble, monopôle debout) disparaissait du calcul sans
un mot : il passe maintenant toujours par les arêtes de la grille.

**Et c'est l'antenne qui commande.** Seuls comptent son cuivre et la masse à
moins de 2 mm d'elle : un copeau de masse de 0,15 mm à l'autre bout d'une carte
réelle fixait le pas fin, et le budget reculait jusqu'à deux cellules sur les
brins de l'antenne. La même carte coûte maintenant 26 % de calcul en moins, avec
des brins mieux résolus. Le cuivre lointain reste dans le calcul, tenu par une ligne au moins.

**Les vias de l'antenne ont leur ligne.** openEMS ignore sans un mot un via
qu'aucun nœud de la grille ne touche ; celui qui court-circuite un F inversé en
est un. S'il tombe entre deux lignes, une ligne est posée sur son axe. Les vias
de masse lointains restent à la maille du fond, et un avis dit combien manquent.

**Ce que cela coûte, et le budget qui le borne.** Mesures sur la carte d'essai
du banc (patch 2,45 GHz, plan de masse de 70 mm, fond plafonné à 0,35 mm) :

| cuivre étroit ajouté | pas fin retenu | cellules en travers | prix |
|---|---|---|---|
| une piste de 1 mm | 0,25 mm | 0,9 → **4,0** | **×1,01** |
| vingt pistes de 0,5 mm | 0,125 mm | 1,4 → **4,0** | ×1,34 |
| vingt pistes de 0,3 mm | 0,098 mm *(budget)* | 0,9 → **3,1** | ×2,02 |

Une piste isolée est donc résolue **pour rien** — c'est le cas courant, celui
d'une ligne d'alimentation ou d'un brin d'IFA. Vingt pistes éparpillées se
paient, et le budget décide : il est exprimé en **cellules × pas de temps**
(la seule grandeur qui mesure vraiment le prix d'un maillage, et la seule qui
ne dépende pas de la machine), plafonné à cinq fois le maillage de fond et à
un plafond absolu. Quand il mord, le pas fin **recule d'un cran à la fois** —
trois cellules en travers au lieu de quatre — au lieu de renoncer, et
l'assistant écrit ce qu'il a obtenu et ce qu'il aurait fallu.

### Et trois cellules dans le substrat

Le même travers se cachait en z : `_maillage` avait pour consigne écrite
« au moins trois cellules dans un substrat, une seule ne représente pas le
champ qui se courbe sous une piste » — et cette consigne n'avait **jamais eu
lieu**. Ces lignes étaient rangées dans le *remplissage*, et sur une grande
carte le pas de fond (0,6 mm) est plus épais que le substrat lui-même
(0,37 mm) : le seuil du tiers les effaçait toutes les trois. Le patch d'essai
tournait donc avec **une** cellule pour ses 1,6 mm de FR-4, et c'est ce champ
vertical qui fait l'impédance de la ligne.

Elles sont désormais de l'**affinage**, et leur finesse est bornée par la
moitié de la plus petite cellule du plan : le pas de temps suit
1/√(1/dx² + 1/dy² + 1/dz²), donc une cellule en z deux fois plus fine que la
plus fine du plan pèse quatre contre deux — un facteur 1,4 au plus, pour les
trois cellules qui décrivent le champ sous le ruban. En dessous de ce plancher,
c'est le z qui commanderait le pas de temps de tout le domaine : c'est
exactement ce que faisait le vernis de 15 µm.

**Au contact d'un brin étroit, la cellule verticale ne dépasse pas la moitié de
sa largeur**, dans le substrat comme dans l'air au-dessus et au-dessous. Trois
cellules dans 1,5 mm de FR-4 puis 1 mm d'air suffisent à un patch ; sous un
méandre de 0,5 mm, elles décalaient la résonance de 2 % (2152 MHz, contre 2110
avec des cellules de 0,25 mm). Un cuivre large ne reçoit aucune ligne de plus.

### Zéro est un bon état, et un mauvais affichage

Sept réglages se calculent quand on les laisse à zéro : les quatre marges
d'air, les deux pas de maillage, le compteur de pas. Mais un champ qui affiche
« 0 » ne dit pas ce qui part au solveur, et « 0 = calculé » en petit sous le
libellé demande de croire sur parole. Les champs affichent donc **le nombre**,
en gris, avec une étiquette qui dit d'où il vient : `calculé` tant que le
modèle le fournit, `imposé ↺` dès qu'on en tape un — et le bouton rend le
champ au calcul.

Ce qui n'est **pas** écrit dans l'état, c'est ce nombre. Il y resterait figé au
maillage du jour, et l'on retomberait exactement sur le défaut que ces champs
corrigent. L'état garde zéro, l'affichage est rempli, et retaper à l'identique
la valeur affichée ne la fige pas : c'est le nombre qu'on y a mis soi-même.

Ces sept champs sont les mêmes qu'on vienne d'un **fichier IPC-2581**, du
**mode conception** ou d'un exemple : l'ouverture d'une carte les rend tous au
calcul, et le modèle les recalcule à chaque retouche du dessin. Sur une carte
importée à quatre couches, le pas sort ainsi à 0,60 mm — plafonné par le
budget de lignes, ce que le panneau dit — avec l'avis « le cuivre le plus fin
n'est pas résolu » à côté.

### Trois rangs de lignes, et la cellule-copeau qui coûtait trois heures

Le pas de temps FDTD est commandé par la **plus petite cellule de tout le
domaine** : une seule cellule dix fois trop fine multiplie par dix le nombre de
pas à calculer, sans rien décrire de plus. Deux mécanismes en fabriquaient.

Le premier est le dessin : deux arêtes de cuivre à quelques dizaines de microns
l'une de l'autre — l'arrondi d'un bout de piste, un ruban de 1,00 mm qui croise
un ruban de 1,02 mm sur le même axe. Aucun fabricant ne tient cette
différence-là. Les lignes qui en découlent sont donc **regroupées**, et
l'assistant dit combien : *le cuivre, lui, garde ses cotes* — c'est la grille
qu'on simplifie, jamais le dessin envoyé au solveur.

Le second était plus coûteux, et il tient au croisement de deux règles. La
règle du tiers pose ses lignes **là où l'arête tombe**, c'est-à-dire n'importe
où par rapport à la grille régulière : rien n'empêchait une ligne de
remplissage de se poser à quarante microns d'elle. Les lignes ont donc trois
rangs et non deux — la **géométrie**, qui ne cède jamais ; l'**affinage**, les
deux lignes de la règle du tiers et celles des bandes fines ; le
**remplissage**, qui doit désormais laisser un tiers de pas à l'affinage.
Élargir le seuil pour tout le monde serait l'erreur inverse : fusionner deux
lignes d'affinage entre elles efface le raffinement des bords rayonnants, et
cela s'est mesuré — le creux du S₁₁ du patch tombait de −6,6 à −2,1 dB.

**Et le rang décide de l'ordre, l'ordre décide de qui cède.** Les lignes d'une
bande fine rangées dans le remplissage arrivaient dans la même file que celles
du fond, triées par position : une ligne du fond posée juste avant une ligne de
marge était jugée la première, donc gardée, et la marge s'installait ensuite à
0,05 mm d'elle — au seuil *fin*, trois fois plus tolérant. Mesuré sur vingt
pistes de 0,5 mm : une cellule de 0,05 mm pour un pas fin de 0,125, et le pas
de temps de tout le domaine divisé par deux et demi. Chaque ligne est donc
jugée **à son propre seuil**, celui de l'endroit où on la pose, et le fond ne
passe pas sous une bande : elle l'y remplace.

Mesuré sur le F inversé du gabarit : plus petite cellule **0,043 → 0,235 mm**,
pas de temps multiplié par 2,2, et un calcul qui passe de trois heures et demie
à un peu plus d'une heure, *à maillage identique* — la grille n'a pas été
dégrossie, elle a cessé de se contredire.

Deux cellules voisines ne diffèrent jamais d'un facteur supérieur à **deux** :
une grille qui saute de 0,5 à 2 mm réfléchit numériquement sur la marche, et
ce parasite revient au port se confondre avec l'onde réfléchie par l'antenne.

Les lignes qui décrivent la **géométrie** (interfaces
de l'empilage, faces du port) sont posées d'abord et ne cèdent jamais ; les
lignes de remplissage s'écartent pour elles. Sans cela, un substrat de 1,6 mm
dont la face a glissé de 0,3 mm n'est plus le même substrat.

### 7. Le calcul

C'est l'**énergie résiduelle** qui arrête en pratique, pas le nombre de pas :
une simulation qui converge s'arrête à 30 % de `NrTS` et c'est normal.

Le nombre de pas, justement, **se calcule** : laissé à zéro — comme un pas de
maillage à zéro —, il est le plus grand de **deux durées qui n'ont rien à
voir**. Le temps d'**émettre** l'impulsion d'abord : quatre fois sa durée,
openEMS en exigeant trois sous peine de refuser de tourner. Le temps que met
l'antenne à **oublier** ensuite, qui ne dépend que de son facteur de qualité —
une structure résonante rend son énergie en exp(−ωt/Q), et descendre à −40 dB
demande environ 1,5 × Q périodes ; on en prend quarante, soit un Q chargé de
27, l'ordre de grandeur d'une antenne imprimée adaptée sur FR-4.

Le second est le plus long dès qu'une antenne résonne, et c'est celui qu'on
oubliait. Mesure faite sur le F inversé à 2,45 GHz : l'impulsion tenait en
31 125 pas, l'énergie n'est descendue sous −40 dB qu'au **39 165ᵉ**. Un
garde-fou posé sur la seule impulsion aurait coupé le calcul avant la mesure,
et la troncature se serait lue comme une résonance floue — sur la même grille,
la règle des deux critères en propose 43 459.

C'est le seul réglage dont la bonne valeur change avec le **maillage** :
l'impulsion dure un temps physique fixe, mais le nombre de pas qu'elle occupe
dépend du pas de temps, donc de la plus petite cellule. La même antenne
demande 23 000 pas maillée large et 81 000 maillée fin — un nombre saisi une
fois ne vaut plus rien dès qu'on retouche la grille. Il reste saisissable pour
qui veut borner un calcul ; l'assistant dit alors, à côté du nombre imposé,
celui qu'il calculait, et prévient si le premier est plus court que le second.
Le garde-fou ne coûte d'ailleurs rien quand le calcul converge : c'est un
plafond, pas une consigne — l'énergie arrête bien avant.

C'est aussi là qu'on demande d'**enregistrer les champs** — avant de lancer :
un calcul déjà fait ne peut plus en produire. Densité de courant, champ
électrique ou magnétique, sur un plan, une coupe, la structure ou toute la
boîte.

Le mode **fréquentiel** rend un champ complexe par fréquence demandée :
quelques fichiers, quelques mégaoctets — 46 fichiers et 0,9 Mo sur la carte
d'essai. Le mode **temporel** rend un fichier **par image**, huit par période
de la plus haute fréquence — 459 sur l'IFA d'exemple ; il ne sert qu'à faire
une animation, et son poids est annoncé avant. Sans hauteur donnée, le plan
enregistré est celui du **cuivre du dessus**. Les fichiers sont
des `.vtr`, et **l'outil les lit lui-même** : le bouton « Voir les champs »
ouvre le panneau **Champs**, qui affiche la carte et **l'anime**. Le bouton
« Ouvrir le dossier » reste à côté, pour lire les `.vtr` avec un autre outil.

Un S₁₁ dit que l'antenne résonne à 2,37 GHz ; il ne dit pas **pourquoi**. La
carte du courant de surface, elle, le montre d'un coup d'œil — et bien mieux
en mouvement qu'arrêtée : une onde stationnaire et une onde qui se propage
donnent la **même** image figée, et deux comportements opposés une fois
qu'on les regarde vivre.

#### La plus petite cellule, la charge globale et la durée annoncée

Le temps passé dans une simulation FDTD est le produit direct de deux grandeurs :
$$\text{Charge} = \text{Cellules} \times N_\text{pas}$$
Ni le nombre de mailles ni le nombre d'itérations ne résument le coût à eux seuls :
une cellule deux fois plus fine divise le pas de temps CFL par deux, ce qui double
le nombre d'itérations $N_\text{pas}$ nécessaires pour couvrir le même temps physique
tout en augmentant le maillage. La facture se paie donc **deux fois**.

* **Diagnostic précis de la plus petite cellule ("pincée")** : l'outil identifie
  l'axe critique ($x$, $y$ ou $z$), la dimension exacte en millimètres et le ratio
  par rapport au pas visé. Il nomme en clair les deux lignes de maillage qui la
  bornent et leur rang (`obligatoire`, `affinage` ou `remplissage`), ou la couche
  diélectrique responsable en Z (ex: vernis épargné de 15 µm). Si une maille est
  anormalement écrasée sous le plancher de grille, un avertissement en donne la cause
  exacte.
* **Charge totale chiffrée** : le produit $\text{cellules} \times n_\text{max}$ est
  chiffré en mises à jour dans le bilan et reporté fidèlement dans le rapport
  d'ingénierie Markdown (ex: $4{,}2\times 10^6 \times 190\,000 = 8{,}2\times 10^{11}$ mises à jour).
* **Durée annoncée réaliste** : elle se base sur le plafond $n_\text{max}$ entier
  (et non une fraction optimiste), exprimée en clair (« 3 h 26 », « 45 min », « 70 s »).
  Dès une demi-heure estimée au débit du poste, un avis préventif s'affiche avant tout
  lancement : « *Ce calcul prendra un moment* », puis « *Ce calcul se comptera en heures* »
  au-delà d'une heure, au rang d'avertissement à partir de deux heures.

#### Le diagnostic d'un calcul qui ne rend rien

Une simulation dont les grandeurs de sortie restent indéterminées ou corrompues
est automatiquement analysée sur sa courbe d'énergie résiduelle :
- **Divergence numérique** : l'énergie monte jusqu'au bout au lieu de décroître.
  Le diagnostic renvoie directement à la stabilité du maillage (rapport de pas excessif
  ou cellule aberrante).
- **Coupure prématurée** : le solveur a atteint le plafond d'itérations $n_\text{max}$
  alors que l'énergie était encore en pleine décroissance. Le diagnostic chiffre l'écart
  au seuil d'arrêt et conseille d'augmenter le garde-fou $n_\text{max}$.
- **Énergie éteinte sans résultat utile** : l'impulsion s'est bien dissipée mais aucune
  réflexion physique exploitable n'apparaît. Le diagnostic oriente vers la position
  du port ou un court-circuit métallique sous-jacent.

### Savoir où l'on en est — deux barres, et pourquoi 0 % n'est pas un blocage

Pendant un calcul, l'en-tête, le pied de page et l'assistant montrent **deux niveaux**, en mode
expert comme en mode client :

- **Ensemble** — quand le travail enchaîne plusieurs simulations (recherche automatique, balayage,
  tableau S) : l'étape en cours (« essai rapide 3 / 12 »), la part faite et le temps
  restant de toute la file. Ce temps est *mesuré* : le temps déjà passé, rapporté à la part faite.
  Avant d'avoir assez avancé pour mesurer, c'est le devis de la recherche, ou la durée de la
  simulation en cours multipliée par ce qui reste.
- **Cette simulation** — son pourcentage et son temps restant, extrapolé de la descente de
  l'énergie.

Au début d'une simulation il n'y a rien à mesurer : openEMS monte son maillage, puis l'impulsion
entre dans la structure, et l'énergie ne redescend qu'ensuite. La barre s'anime alors au lieu
d'afficher 0 %, et une phrase dit ce que fait le solveur. Si aucune ligne n'arrive pendant plus de
90 secondes, c'est dit aussi, avec la durée du silence — normal sur un gros maillage, sinon le
journal du solveur dit pourquoi.

### Le panneau « Champs »

Le serveur ne renvoie pas des images : il renvoie **l'amplitude et la phase**
de chaque point de la grille (`modele/src/champs.rs`). La page recalcule
l'image par `A·cos(φ + ωt)` à la cadence de l'écran — changer de composante,
d'échelle, de palette ou de vitesse ne lui demande donc plus rien. Un
enregistrement temporel, lui, est une vraie suite d'images : le serveur en
échantillonne au plus soixante, régulièrement espacées.

Ce que le panneau offre :

| Réglage | Ce qu'il fait |
| --- | --- |
| **Série** | quel champ (J, E, H, I) et à quelle fréquence |
| **Composante** | le module instantané, l'amplitude (enveloppe), ou Vx / Vy / Vz signés |
| **Échelle** | linéaire, ou décibels sur 20 à 80 dB de dynamique |
| **Gain** | éclaircit une carte trop sombre ; l'échelle affichée suit |
| **Palette** | feu (intensités), glace-feu (grandeurs signées), gris |
| **Cuivre** | le contour du cuivre et du port par-dessus la carte |
| **Coupe** | pour un enregistrement volumique : le plan, et sa position |
| **Transport** | jouer / arrêter (Espace), la phase ou le pas de temps, la vitesse |
| **PNG / film** | l'image affichée, ou un cycle complet en `.webm` |

Deux détails qui comptent. L'échelle est **fixe** pour toute l'animation : une
échelle recalculée à chaque image ferait clignoter la carte et donnerait à un
champ mourant l'air d'un champ intense. Et le maillage FDTD étant **gradué**
— cellules fines sous une piste, larges dans l'air —, chaque pixel est ramené
à sa coordonnée réelle : étaler le tableau de valeurs comme une image donnerait
une carte juste en valeurs et fausse en géométrie.

Deux boutons, un seul chemin : « Écrire le fichier openEMS (.xml) » et « Lancer »
produisent **le même texte**. Ce qui tourne est exactement ce qu'on exporte —
un fichier exporté qui ne reproduirait pas le résultat de l'interface serait
pire qu'inutile. L'export télécharge le XML et un lisez-moi qui donne la commande
(`openEMS <fichier>.xml`) et ce que le solveur écrira.

### Le balayage — une cote, une plage, une famille de courbes

Un motif d'antenne tombe à 2 ou 5 % de la résonance visée, et la première
simulation ne dit pas « c'est bon » : elle dit « c'est 3 % trop bas ». Le geste
qui suit est toujours le même — rallonger le patch de quatre dixièmes de
millimètre et relancer — et le refaire six fois à la main, c'est six fois
l'occasion de changer deux choses au lieu d'une et de ne plus savoir laquelle
a compté.

**Ce n'est pas un optimiseur**, et c'est délibéré : ni gradient, ni critère, ni
convergence. Une liste de valeurs, une simulation par valeur, une courbe par
valeur. La lecture reste humaine, parce que ce qu'on y lit n'est pas le
meilleur point : c'est la **sensibilité** — de combien la résonance bouge pour
un dixième de millimètre. C'est elle qui dit si la cote devra être tenue en
fabrication, et le point optimal, lui, ne survit pas au prochain lot de
stratifié. La pente est affichée en toutes lettres : « 62 MHz par millimètre ».

Ce qui se balaie dépend de ce qui est à l'écran, et c'est normal : sur une
carte importée la géométrie est routée — on ne rallonge pas un patch qui vient
d'un fichier de fabrication —, mais la position du port, sa largeur et la
permittivité qu'on a supposée, si. En conception, la géométrie est à nous : la
largeur, la hauteur, le rayon ou le diamètre de la forme choisie.

**Et les cotes du motif**, qui ne sont pas celles d'une forme. « La longueur du
patch » ne se recompose pas de tête à partir d'un rectangle : elle déplace le
patch, la carte qui le porte et le port au bout de la ligne — et sur un
méandre, elle redessine quatorze segments. Ce sont pourtant celles-là qu'on
veut faire varier, puisque c'est le motif qui tombe à quelques pour cent. Elles
sont donc proposées telles quelles — *longueur du patch*, *encastrement*,
*largeur des encoches* —, et chaque point **repose le motif** exactement comme
le bouton du panneau : la carte et le port suivent la cote, la bande et l'arrêt
ne bougent pas.

Elles ne sont proposées **que si le motif lui-même n'a pas été retouché**.
Reposer effacerait la retouche, et cela sur tous les points à la fois : une
famille de courbes décrirait alors une autre antenne que celle qu'on a sous
les yeux, sans que rien ne le dise. Un via du motif déplacé, et ses cotes
disparaissent de la liste — celles des formes, elles, restent. Des formes
**ajoutées** par-dessus le motif, en revanche, ne l'empêchent pas : à chaque
point, le motif est reposé et elles sont recollées telles quelles, aux mêmes
coordonnées. Elles ne suivent donc pas le motif quand il s'allonge — un stub
posé au bord d'un patch reste où il était.

**Deux cotes se croisent** quand elles ne se lisent pas l'une sans l'autre.
Sur un patch alimenté par ligne encastrée, la longueur pose la *résonance* et
l'encastrement pose l'*adaptation* : les balayer séparément fait tourner en
rond — on corrige l'une, l'autre se dérègle. Le croisement lance une
simulation par couple et range le résultat en tableau à deux entrées, une cote
par axe, la résonance et le S₁₁ minimal dans chaque case ; les cases dont la
résonance tombe à moins d'un pour cent de la cible sont marquées, et c'est la
ligne de crête sur laquelle on choisit ensuite au second critère.

Le prix est un **produit**, et il faut le dire avant : six valeurs croisées
avec six font trente-six simulations, pas douze. Le garde-fou des quarante
points porte donc sur le produit — c'est lui qu'on paie. Et aucune pente n'est
annoncée sur un croisement : du premier au dernier point, deux cotes ont
changé, et un nombre de mégahertz par millimètre ne dirait pas de laquelle.

**La famille de courbes d'un croisement se lit sur deux codes, pas un.** Sur un
balayage à une cote, la couleur porte le rang, qui est la seule chose qui
varie. Sur un croisement, ce rang est celui du produit : trente-six courbes sur
un dégradé unique ne désignent plus aucune des deux cotes. La **couleur** porte
donc le premier axe et le **trait** — plein, tireté, pointillé — porte le
second, si bien qu'une courbe se nomme en la regardant : « la bleue en
tirets ». La légende dit les deux. Le tableau à deux entrées reste ce par quoi
on commence.

**Comment un point est décrit.** Pas par une formule : par ce qu'il *change*
dans le document. Une cote qui existe dans le document se désigne directement,
et le point ne pèse alors que trois nombres. Une cote *dessinée* — la longueur
d'un patch — n'existe nulle part dans le document, qui ne connaît que des
polygones : la page refait alors le document pour chaque valeur et le compare
à celui de départ, ce qui diffère étant la modification. C'est plus lourd, et
c'est la seule façon honnête : la page est le seul endroit qui sache ce qu'est
« la longueur du patch ».

**Tous les points sont vérifiés avant que le premier ne parte.** Découvrir au
quatorzième point, une heure plus tard, que le port y tombe hors du cuivre
serait la pire façon de l'apprendre : le refus arrive avant le lancement, et
il dit quel point est en cause. Les simulations s'enchaînent ensuite une par
une — deux en parallèle ne vont pas deux fois plus vite sur un poste dont la
barrière est la bande passante mémoire, et la séquence laisse le premier
résultat arriver tôt : on voit le sens de la variation avant la fin, et on peut
arrêter dès qu'il est clair. Un point qui échoue n'efface pas les autres.

## Le mode conception — quand l'antenne n'existe pas encore

Le reste de l'outil part d'une antenne **déjà routée**. Mais on ne route pas
une antenne avant de savoir ce qu'elle doit mesurer, et le premier patch d'un
projet n'est dans aucun fichier de fabrication : il se dessine, se simule, se
corrige, et passe en CAO ensuite. Le bouton **✏️ Concevoir** ouvre ce
chemin-là.

### Ce que le mode ne fait pas, et c'est ce qui le rend sûr

Il **ne crée pas un second chemin vers le solveur**. Il fabrique un document
au format exact de celui que rend le lecteur IPC-2581, et le donne à la même
fonction de chargement. À partir de là, rien ne distingue une carte dessinée
d'une carte importée : même rendu, même désignation du cuivre, même assistant,
même aperçu 3D, même maillage, même script exporté, même solveur.

La conséquence pratique : **tout ce que l'assistant sait refuser, il le refuse
aussi sur une carte dessinée** — port entre une couche et elle-même, marge
d'air trop courte, polygone plus fin que la maille. Un mode qui aurait eu son
propre chemin aurait perdu ces refus en route, et ce sont eux qui font la
valeur de l'outil.

Ce n'est pas un éditeur de CAO : pas de contraintes, pas de DRC, pas de
netlist, pas d'empreintes. Des surfaces de cuivre, un empilage, des
matériaux — ce qu'un solveur de champ sait lire, et rien de plus. Une carte
dessinée ici ne se fabrique pas ; elle se simule.

### L'empilage — la première question, et elle vient avant le premier trait

Un patch n'a pas de cotes dans l'absolu : il en a **sur un substrat**. Dessiné
pour un FR-4 de 1,6 mm puis reporté tel quel sur un RO4350B de 0,762 mm, il
n'est plus un patch — c'est un rectangle de cuivre, à plusieurs centaines de
mégahertz de la bande visée. C'est pourquoi le mode conception s'ouvre sur
l'empilage, tant que rien n'est dessiné et que changer d'avis ne coûte rien :
**combien de couches de cuivre**, et **lequel des empilages qu'un fabricant
sait presser**.

**Les modèles d'usine.** Un fabricant ne vend pas « quatre couches » : il vend
des cuivres, des âmes et des prépregs d'épaisseurs données, tombant sur une
épaisseur totale normalisée. La liste va du double face FR-4 1,6 mm au huit
couches, en passant par les stratifiés hyperfréquence (RO4350B 0,508 et
0,762 mm, RO4003C, RT/duroid 5880 et 5870, RO3003), le polyimide souple, le
patch suspendu sur air et l'empilage hybride — RO4350B en surface, FR-4 au
milieu, qui est celui des cartes radio réelles. **Chaque modèle tombe
exactement sur l'épaisseur qu'il annonce**, et le banc d'essai le vérifie : un
empilage proposé ici se commande tel quel.

**Puis chaque couche se règle.** La coupe se lit comme la feuille d'empilage du
fabricant — du dessus vers le dessous, avec le nom, la matière, le rôle, le
poids de cuivre en onces, l'épaisseur, le Dk et le Df —, et une ligne cliquée
ouvre la fiche de sa couche : rôle (signal, masse, alimentation), métal et
conductivité, épaisseur normalisée pour un cuivre ; matériau de catalogue ou
valeurs libres, nature (âme ou prépreg), épaisseur, εᵣ et tanδ pour un
diélectrique. Un empilage à huit couches fait dix-sept lignes : tout déplier
rendrait illisible ce qu'on vient précisément comparer.

| ce que le panneau ajoute | à quoi cela sert |
|---|---|
| **épaisseur visée** et **répartir** | ramener l'empilage sur 1,6 mm — ou sur la cote mécanique imposée — en répartissant l'écart sur les diélectriques ; le cuivre et le masque ne bougent pas, ils se commandent |
| **synthèse** | l'épaisseur obtenue, le stratifié nu, le cuivre total, l'écart sur la visée |
| **symétriser** | un empilage asymétrique se voile à la cuisson : le fabricant le refuse, ou le compense à sa façon — et rend une carte dont l'empilage n'est plus celui qu'on a simulé |
| **masque** | le vernis épargne, 25 µm d'εᵣ 3,8 sur les deux faces |

**Changer le nombre de couches ne perd pas le dessin.** Les formes désignent
leur couche par un identifiant stable : le cuivre du dessus reste le cuivre du
dessus, celui du dessous aussi, les internes suivent par rang, et les formes
d'une couche interne qui disparaît sont reportées sur la voisine **et
comptées**. Ce qui est signalé aussi, parce que rien d'autre ne le dirait : un
**port devenu faux**. Un port qui reliait le dessus au dessous d'un double face
relie, sur un quatre couches, deux cuivres séparés par deux plans — les deux
couches existent toujours, le solveur ne se plaindra pas, et le S₁₁ sera celui
d'une antenne alimentée en travers de sa masse.

**Le masque n'est pas posé d'usine, et c'est un arbitrage chiffré.** Il compte
— 25 µm d'εᵣ 3,8 abaissent la résonance d'environ 1 % — mais chaque interface
de l'empilage porte une ligne de maillage obligatoire : le masque pose deux
lignes distantes de 25 µm là où la plus petite cellule du modèle en faisait 37,
et le pas de temps FDTD suit la plus petite cellule du domaine. Mesuré sur le
patch 2,45 GHz de l'exemple : **une fois et demie le temps de calcul** pour 2 %
de cellules en plus. On le pose au dernier tour, quand la géométrie est
arrêtée ; pas pendant qu'on la cherche.

**Et tout cela va jusqu'au solveur, par le même chemin que le reste.**
L'empilage réglé ici devient le tableau `empilage` du document — une entrée par
couche, avec son épaisseur, son εᵣ, sa tanδ, sa conductivité et son rôle —, que
`modele/src/modele/` transforme en cotes z : chaque diélectrique devient
un volume de matériau à pertes, chaque cuivre un plan (ou un volume, au choix
du modèle de cuivre), et chaque interface une ligne de maillage. Le masque y
arrive comme les autres, à une nuance près, et elle va dans le sens du choix
qu'on vient de faire : un revêtement extérieur plus fin que 50 µm est écarté du
maillage **quand il arrive d'un fichier**, parce qu'il n'y a alors rien qui dise
qu'on le voulait (voir « Les revêtements extérieurs », étape 2). Posé ici, il a
été demandé — le document le marque, et il reste. Il n'y a pour le reste aucun
chemin propre au mode conception : une carte dessinée et une carte importée
donnent le même document.

### Les matériaux — les deux nombres qu'aucun fichier ne porte

Une permittivité fausse de 10 % déplace la résonance d'environ 5 %. C'est
exactement la grandeur qu'un export de CAO ne donne jamais, et c'est ici
qu'on la choisit : une quinzaine de stratifiés de catalogue (FR-4, RO4003C,
RO4350B, RT/duroid 5880 et 5870, RO3003, RO3010, FR408HR, Megtron 6,
polyimide, PTFE, alumine, mousse, air), chacun avec son εᵣ, sa tanδ **et la
fréquence à laquelle le fabricant les donne** — l'εᵣ d'un FR-4 tombe de 4,5 à
1 MHz à 4,2 à 10 GHz, et prendre la valeur basse pour dimensionner à 5 GHz
place la résonance à côté. Toute valeur reste modifiable : le stratifié qu'on
a en magasin n'est jamais tout à fait celui du catalogue, et la fiche cesse
alors de prétendre qu'elle vient d'une notice.

Le **conducteur** se choisit aussi — cuivre, argent, or, aluminium, laiton,
encre argent sérigraphiée, ITO — et sa conductivité voyage jusqu'au script :
elle ne compte que par la résistance de surface du modèle « feuille », mais
c'est elle qui sépare un rendement de 80 % d'un rendement de 60 % sur une
antenne sérigraphiée. Un fichier IPC-2581 ne dit jamais de quel métal est sa
couche ; le cuivre reste donc le repli là-bas, et le choix n'existe qu'ici.

L'épaisseur de cuivre se prend en onces, comme on la commande — et la
coupe de l'empilage la redonne en onces à côté des micromètres.

### Les motifs d'antenne — un point de départ, pas une antenne finie

Une galerie de motifs, **dessinés** et non nommés : chaque
vignette est un vrai tracé, aux cotes que la fréquence et l'empilage courants
donnent. Un patch à 868 MHz n'a pas la silhouette d'un patch à 5,8 GHz, et
cela se voit dans la galerie.

| motif | ce qu'il pose |
|---|---|
| **Patch rectangulaire** | patch, plan de masse entier, ligne 50 Ω **encastrée** à la profondeur où l'impédance vaut 50 Ω |
| **Monopôle imprimé** | brin quart d'onde sur masse tronquée — la masse EST le second bras |
| **F inversé (IFA)** | quart d'onde replié, court-circuité par un **vrai via** métallisé |
| **F inversé à méandres (MIFA)** | le même quart d'onde replié en accordéon : deux fois plus court, plus étroit de bande |
| **Dipôle imprimé** | un bras par face, sans masse : c'est la forme qui se nourrit du port vertical |
| **Réseau 3 × 3 de dipôles** | neuf dipôles, un port chacun, à déphaser |
| **Réseau 4 × 4 de patchs** | seize patchs et leur répartiteur gravé, un port au centre ; répartiteur décoché, huit ports à déphaser (voir *Alimenter un réseau*) |
| **Ligne 50 Ω** | pas une antenne : la structure dont on connaît d'avance le résultat |
| **Brin coudé (fil)** | un fil soudé par un pied plié sur une pastille, masse dessous : couché (0°), incliné, vertical (90°) ou rabattu sur la masse (180°) |
| **Hélice (fil)** | le même pied, puis un fil enroulé — l'antenne ressort ; le nombre de spires est la cote à balayer |

**Choisir un motif n'écrit rien.** Il ouvre sa fiche : le dessin coté, les
cotes dans des champs, et deux nombres — la résonance que ces cotes-là
donnent, et l'encombrement de la carte. On retouche une cote, le dessin se
refait à la frappe, la résonance estimée suit. Rien n'entre dans le dessin
tant qu'on n'a pas pressé « Dessiner ce motif » — et ce qui entre alors est
exactement ce qui était montré, port compris : l'aperçu et la pose lisent le
même tracé. « ▶ Dessiner et simuler » fait les deux d'un coup : il pose le
motif, puis lance openEMS sur la bande ±15 % autour de la fréquence visée.

**La largeur de piste max**, à côté de la fréquence visée, borne les largeurs
que les motifs proposent — ligne d'alimentation, bras, brin — et les
longueurs se calculent **ensuite** sur les largeurs bornées : le bras d'un
IFA plus fin est recompté pour que le développé reste le quart d'onde, une
ligne plus étroite garde sa demi-onde guidée. Quand la borne passe sous la
largeur 50 Ω, la fiche dit l'impédance réelle de la ligne (par exemple
72 Ω pour 1,5 mm sur FR-4 1,6 mm) : le port ne sera plus adapté par
construction. Une largeur tapée à la main au-delà de la borne n'est pas
rabotée, elle est signalée. Champ vide : aucune borne.

**TOUTE longueur réglable est portée sur le dessin, et elle y porte la lettre
de son champ.** Onze cotes pour un F inversé, douze pour un MIFA : les grandes
en ligne de cote — deux tirets, un trait, un nom, comme sur un plan —, et
celles qu'une ligne de cote ne saurait porter (une largeur de piste, une
largeur d'encoche, un diamètre de via font deux pixels à cette échelle) en
**repère** : un point, un trait, un nom posé là où il reste de la place. Les
largeurs et les marges sont en retrait, parce que ce ne sont pas elles qui
font résonner et qu'une planche où dix cotes crient ensemble ne se lit plus.

Le lien entre la liste et le dessin va dans les **deux sens** : survoler ou
régler un champ allume sa cote, et **cliquer une cote ouvre son champ**, déjà
sélectionné. C'est le chemin qu'on prend le plus souvent — on voit sur le
dessin la longueur qu'on veut changer bien avant de savoir comment elle
s'appelle.

Les cotes qu'on n'a pas touchées suivent la fréquence et le substrat ; celles
qu'on a tapées restent, et la fiche du dessin posé dit lesquelles, avec la
valeur que le calcul proposait en regard.

Les formules sont celles des modèles de ligne de transmission — Hammerstad
pour le microruban, cavité de Balanis pour le patch. Elles ignorent
l'épaisseur du cuivre, le bord de la carte, le couplage ligne-patch, la masse
qui n'est pas infinie. **Leur écart honnête est de 2 à 5 % sur la
résonance** — soit 120 MHz à 2,45 GHz, la largeur de toute la bande ISM. Sur
un MIFA serré, compter davantage : les brins repliés se couplent, et la fiche
prévient dès que leur écartement descend sous deux largeurs de bras.

**Sur le patch, l'encastrement était le plus faux, et de loin.** La résonance
tombait à quelques pour cent ; l'*adaptation*, elle, était manquée. Le calcul de
`y₀` part de la résistance de bord du modèle de cavité, qui suppose
un patch **nu** — ni la ligne qui entre, ni les deux fentes qui l'isolent n'y
figurent. Un croisement `g` × `y₀` de neuf simulations, sur FR-4 1,6 mm à
2,45 GHz, mené avant que le gabarit ne la corrige, le chiffre :

| S₁₁ minimal | y₀ = 8,51 mm | y₀ = 11,51 mm *(calculé)* | y₀ = 14,51 mm |
|---|---|---|---|
| g = 1,49 mm | **−16,0 dB** | −2,6 dB | −0,9 dB |
| g = 2,49 mm *(calculé)* | −13,2 dB | −2,5 dB | −0,6 dB |
| g = 3,49 mm | −8,1 dB | −0,8 dB | −2,2 dB |

Soit une résistance de bord surestimée d'un facteur trois et demi, et un
encastrement trop profond d'un bon quart. Les fentes comptent aussi, dans le
sens attendu — elles ajoutent une capacité, et plus serrées valent mieux — mais
au second rang. Le gabarit corrige depuis la longueur et la résistance de bord
par une loi recalée sur huit cas simulés (voir « Limites connues ») ; les deux
cotes le **disent** dans leur aide, et sur un autre stratifié c'est le balayage
qui tranche.

Un motif n'est donc pas une antenne : c'est un dessin qui tombe assez près
pour que la **première** simulation soit exploitable. Sans lui, elle part d'un
dessin au hasard et ne dit rien ; avec lui, elle dit de combien il faut
allonger le patch. Chaque motif affiche son calcul ligne par ligne — εᵣ
effectif, allongement des bords, impédance au bord, développé du brin replié,
largeur de ligne **relue** et son impédance réelle — parce qu'un chiffre rendu
sans son calcul n'est qu'un chiffre.

La bande est posée à **±15 %** de la cible, et ce n'est pas un détail :
simuler sur ±2 % rendrait une courbe sans creux, dont on ne saurait même pas
de quel côté chercher.

### Dessiner

Rectangle, piste, polygone, disque, via, et la **découpe** — une fente dans un
patch, un dégagement autour de la ligne, un trou dans le plan de masse. Grille
d'accrochage, couche et net courants, largeur de piste.

**Ctrl+Z annule, Ctrl+Y refait** (Ctrl+Maj+Z aussi, et Cmd sur un Mac), et deux
boutons de la barre le montrent — un raccourci qu'on ne voit pas n'existe que
pour qui le connaît déjà. Ce qui est retenu est un *instantané* du dessin et
non le journal des gestes : un motif posé refait la carte, l'empilage, la bande
et le port, et il n'a pas d'inverse simple. L'instantané, lui, n'a rien à
savoir de ce qui a changé — annuler un patch rend donc aussi la carte et le
port d'avant, et non les seules formes, ce qui laisserait un port posé sur du
cuivre effacé. Il se pousse dans `conAppliquer()`, le passage obligé par lequel
toute modification acceptée refait le document : un geste ajouté demain y
entrera sans qu'on ait rien à écrire. Une polyligne *en cours*, elle, se défait
sommet par sommet — tant qu'elle n'est pas fermée, elle n'est dans aucun
historique.

**Les cotes se tapent, elles ne se visent pas.** Un patch dont la longueur
bouge de 0,3 mm à 2,45 GHz se décale de 20 MHz, et personne ne vise 0,3 mm à
la souris : le canevas pose la forme là où elle va, le panneau lui donne sa
cote. Un rectangle se règle en X, Y, **largeur et hauteur** — pas en deux
coins : c'est ainsi qu'on écrit « 38,2 mm de long » sans faire l'addition de
tête.

Une découpe est **coupée au bord du versement** qu'elle perce. C'est un calcul
d'intersection de polygones exact — algorithme de Greiner-Hormann —, et il rend
plusieurs morceaux quand il le faut : une fente qui coupe un versement en U en
donne deux. Ce qui déborde ne retire donc rien ailleurs, et une même fente peut
percer deux versements de la même couche, chacun de son propre morceau.

La vraie difficulté n'est pas l'algorithme, ce sont les **dégénérescences** —
un dégagement rectangulaire aligné sur le bord d'un versement rectangulaire,
c'est-à-dire le cas courant et non le cas rare. Elles sont levées par une
perturbation de 10⁻⁷ mm : un dix-millième de micron, trois ordres de grandeur
sous la plus petite cellule qu'on maille jamais. Et quand le découpage
n'aboutit pas, la découpe est **comptée et dite**, jamais approchée en silence
— une fente qui manque change complètement une antenne, et rien dans le S₁₁ ne
le dirait. `test/banc-polygones.js` vérifie treize cas, les dégénérés compris.

**Les cotes s'écrivent en millimètres, en pouces ou en mils**, au choix, et le
dessin reste en millimètres dans tous les cas : seule leur écriture change.
Changer d'unité ne touche à aucune cote — c'est ce qui rend l'opération sûre.
Le mil est là parce que c'est l'unité réelle du métier en Amérique du Nord :
« 0,012 pouce » ne se lit pas, « 12 mil » se lit.

**La fréquence visée se saisit en Hz, kHz, MHz ou GHz** — la même liste que
l'étape « La bande », et la même pour une raison : la fréquence visée du motif
devient la fréquence cible du balayage à l'instant où le motif est posé. Deux
réglages séparés auraient permis de dimensionner en MHz et de relire la bande
en GHz. Les bandes sub-GHz — 868, 915 — se disent en mégahertz partout, et les
taper en GHz demande une division de tête qui finit par se rater. Là aussi,
changer l'unité ne change pas la fréquence : 2,45 GHz devient 2450 MHz. La
résonance estimée sous le dessin suit l'unité choisie, avec le nombre de
décimales qui garde la même finesse — le dixième de mégahertz.

### Ce que le mode met de côté pendant qu'il tourne

Les valeurs d'empilage saisies à la main sur des cartes importées vivent dans
le stockage local, **par nom de couche**, et elles ont la priorité sur ce que
le document déclare. Ici le document déclare exactement ce qu'on vient de
choisir : une surcharge d'un autre jour, portant le même nom de couche,
écraserait donc en silence la valeur qu'on est en train de régler — on
changerait l'εᵣ sans que rien ne bouge. Elles sont mises de côté à l'entrée du
mode, relues à la sortie, et l'écriture des préférences est suspendue entre
les deux pour que ce vidage ne parte jamais sur le disque.

Une seule chose fait le chemin inverse : le **rôle** des couches. Il est
deviné ailleurs au taux de cuivre qu'une couche porte — un patch qui couvre
plus de 40 % de la carte serait classé « masse » — et ici il est déclaré.
Une décision explicite l'emporte sur une supposition.

Ouvrir un fichier fait sortir du mode : un dessin et une carte réelle ne
cohabitent pas, et le premier coup de crayon effacerait la seconde.

## L'interface du mode expert — simple ou classique

Le mode expert s'ouvre sur l'interface **simple** :

- **en haut**, trois menus : Fichier, Exemples, Outils ;
- **à gauche**, les réglages en sections, dans l'ordre : Antenne, Réseau d'antennes (dès deux
  ports), Fréquence et port, Carte et boîtier, Calcul. Les réglages rares sont derrière
  « Réglages avancés », les textes d'aide derrière « Afficher les explications » ;
- **au centre**, les vues (2D, 3D, Lobe, Coupe, Maillage, Champs E / H) et « Lancer le calcul » ;
- **à droite**, l'essentiel du résultat. « Toutes les courbes » ouvre la vue complète.

**Rien n'est supprimé** : ce sont les mêmes boutons et les mêmes panneaux, déplacés. Ceux qu'on ne
voit pas (couches, nets, composants, journal…) s'ouvrent par « Espace de travail ».
**Outils › Interface classique** remet la page comme avant ; le choix est retenu, et chaque
interface garde sa propre disposition. Sur téléphone, c'est toujours la classique.
`node test/banc-interface-simple.js` vérifie que chaque bouton, chaque étape et chaque panneau
garde une place : un bouton ajouté à la barre sans être rangé fait échouer ce test.

## La recherche automatique — un cahier des charges, une zone, vingt essais

### Le mode client

À l'ouverture, la page demande : **trouver une antenne pour un produit** (mode client) ou
**concevoir et simuler une antenne** (mode expert). L'adresse retient le choix (`?mode=client`,
`?mode=expert`) : un lien avec `?mode=client` s'envoie tel quel à un client, et un rechargement
y revient. Le bouton « 👤 Mode client » de la barre et le bouton « Mode expert » de la colonne
passent de l'un à l'autre **sans rien perdre** : c'est la même page et le même état, le client
saisit son besoin et l'expert reprend.

Le mode client cache les outils experts (dessin, exemples, réglages du solveur,
maillage) et mène la recherche en huit étapes, dans une colonne à gauche :

| Étape | Ce qu'on y fait |
| :--- | :--- |
| 1 La carte | dire son but (possible ? prototype ? série ?), facultatif ; ouvrir le fichier IPC-2581 (formats et export KiCad, Altium, Allegro rappelés), ou « Essayer avec la carte d'exemple » |
| 2 L'empilage | compléter les valeurs absentes, puis « C'est vérifié » |
| 3 Le boîtier | ajouter les pièces une à une (STEP, IGES, BREP, STL, boîtier de principe, piles), une matière chacune, ou cocher « pas de boîtier » |
| 4 La zone | dessiner la zone d'antenne, lui donner une hauteur |
| 5 La bande | protocole ou f1 … f2 |
| 6 Les exigences | S11, efficacité, directivité, gain, technologies |
| 7 Le lancement | effort et temps maxi, chiffrage, lancement, suivi |
| 8 Le résultat | l'un des trois verdicts, où en est le projet, un feu par critère, rapport complet, vue 3D, courbes détaillées |

Chaque étape porte un exemple et une liste « à faire » qui se coche seule ; **« Suivant » reste
éteint tant qu'elle n'est pas faite**, et une étape ne s'ouvre qu'après les précédentes (une
recherche finie les ouvre toutes). **Un résultat ne vaut que pour sa demande** : changer ensuite la bande,
la zone, une exigence, l'empilage, le boîtier ou la carte fait passer les étapes 7 et 8 en jaune
(« ! »), et l'étape 8 dit de relancer ; le rapport garde le cahier des charges du calcul. Sur un téléphone, la carte passe
au-dessus des étapes et la zone se dessine au doigt. Une recherche arrêtée
puis la page rechargée : rouvrir la même carte et « Lancer » la reprend où elle en était. La carte d'exemple est `test/patch-2450.xml`, le seul fichier
de `test/` que le serveur sert. « C'est vérifié » et « pas de boîtier » s'enregistrent avec le
projet, comme les pièces ; ouvrir une autre carte les décoche.

**Ce que le résultat autorise à dire.** Une simulation ne garantit rien ; le verdict dit donc jusqu'où elle va, à l'écran et dans le rapport :

| Verdict | Ce qu'il veut dire | Où en est le projet |
| :--- | :--- | :--- |
| ⚠ Fragile | tient la demande telle que calculée, plus si la fréquence bouge de ± 2 % (± 5 % en main ou sur le corps, ± 3 % près du métal) | possible, mais à améliorer avant de fabriquer |
| ✔ Conforme en simulation | tient la demande, écart de fabrication compris | prêt pour un prototype, à mesurer |
| ✔ Validé par la mesure | le `.s1p` de la carte fabriquée tient le S11 dans toute la bande | série possible, après 3 à 5 cartes mesurées et le laboratoire (efficacité, certification) |

Sinon : « Non conforme », ou « Non conforme à la mesure » — la mesure l'emporte sur le calcul. Une antenne fragile ou non conforme vient avec
ce que le client peut changer (ou, quand les finesses de calcul ne s'accordent pas sur la fréquence, « à régler après mesure d'un prototype » au lieu d'« agrandir la carte »), et « 🔁 Chercher plus longtemps… », qui double l'effort et rend l'étape 7 avec la durée. Le but se choisit à
l'étape 1, s'enregistre avec le projet et ne change aucun calcul.

Le feu d'un critère : vert tenu, orange manqué de moins de 1 dB, rouge manqué ou non mesuré,
gris quand aucune limite n'était demandée. Le verdict juge la vérification sur la carte réelle
quand elle a tourné, sinon la simulation complète sur la carte équivalente, et il le dit. Sous « Jugée
sur la carte réelle », il rappelle, comme le rapport, que seuls
l'antenne, la masse et les pièces déclarées (boîtier, piles) sont simulés.
La disposition des panneaux du mode client n'est pas enregistrée : celle de l'expert revient
intacte.

Le bouton **🎯 Recherche** part d'un produit (la carte IPC-2581 ouverte, ou une carte dessinée,
avec son boîtier et ses piles posés à l'étape « Autour ») et cherche l'antenne qui tient un cahier
des charges.

1. **La zone d'antenne.** « Dessiner la zone » tire un rectangle sur la vue 2D ; il doit toucher un
   bord de la carte. « Point par point » dessine un contour quelconque, un clic par coin (double-clic,
   Entrée ou clic sur le premier point pour fermer, retour arrière pour ôter le dernier) : la masse
   est découpée selon ce contour, et l'antenne va dans le plus grand rectangle qui y tient contre un
   bord de la carte, montré en pointillé fin ; au-delà de ce rectangle vers l'intérieur, la masse
   reste. En vue 3D, glisser la face du dessus du volume l'étire en hauteur : c'est ce
   volume qui borne tout ce qui n'est pas imprimé. À hauteur nulle, seules les antennes imprimées
   et la fente sont essayées. **Zone stricte** : cochée, tout le cuivre de l'antenne et son port
   tiennent dans la zone (la masse avance alors sous le pied, dans la zone) ; décochée, le pied
   d'alimentation peut entrer de quelques millimètres dans la masse.
   **Zone de la ligne d'excitation** (facultatif) : un second rectangle, dessiné de la même façon,
   où la piste qui amène le signal doit passer. Il touche la zone d'antenne et finit à la puce
   radio. Le motif est glissé le long du bord (retourné s'il le faut) pour que son pied y tombe ;
   la ligne, de la largeur du pied (limites de piste respectées), part du pied, droite ou avec un
   coude, et arrive au bout le plus loin de l'antenne, où est posé le port : le S11 est celui vu
   de là. « Arrivée de la ligne » choisit ce bout (gauche, droite, bas, haut de la zone ;
   automatique : le fond d'une zone profonde, le bout le plus loin du pied d'une zone large).
   Quand le pied du motif ne peut tomber dans la zone ni à l'endroit ni retourné (zone au milieu
   du bord), il est **déporté** : une piste couchée entre la masse et le bras, à mi-hauteur,
   l'amène jusqu'à la zone, et le motif garde toute son empreinte (simulé : résonance à
   868 MHz pour 868 visés, 9,5 Ω, comme avec le pied dans la zone ; raccourcir le motif ou
   éloigner son pied le désaccordait, et des replis plus serrés n'y changeaient rien).
   Sur la carte réelle, le cuivre existant de la couche du dessus cède la place à la ligne et au
   pied, à 0,3 mm près, et le rapport le dit. Ne vaut que pour les antennes imprimées et en fil.
   **Fentes et tôle pliée** se raccordent aussi à cette ligne, ou, sans zone dessinée, à la ligne trouvée sur la carte : une piste
   50 Ω est tracée et simulée avec l'antenne. Sans ligne connue, le verdict dit « Raccord non simulé ».
   « Largeur de la ligne » (vide ou 0 : celle du pied) garde à la ligne sa largeur 50 Ω quand les
   pistes de l'antenne sont plus fines : l'antenne est alors réglée seule, port à son pied, et la
   ligne n'est posée que sur la carte réelle, à 0,2 mm de la masse, port à son bout.
   **Contrôles automatiques de chaque calcul** (recherche, mode client, et tout lancement à la main :
   simulation, balayage, tableau S) : avant le calcul, la maille du diélectrique est
   divisée par deux — deux fois au plus — tant que le maillage soude l'antenne à la masse, et les
   avis graves du modèle sont gardés ; c'est dit dans le suivi, les résultats et le rapport. Dans
   la recherche, un essai dont le port voit quand même un court-circuit est refait une fois, maille
   encore affinée.
   **Largeur de piste mini / maxi** (mm, 0 : libre) : tenue sur les largeurs de bras et de brin des
   antennes imprimées (pas sur une ligne 50 Ω, dont la largeur fait l'impédance). Exemple : maxi
   0,5 mm pour replier une antenne 868 MHz dans une petite zone ; mini 0,15 mm = classe de gravure.
2. **Le cahier des charges.** Protocole (il remplit la bande) ou bande libre en MHz, S₁₁ à tenir
   sur toute la bande, efficacité minimale en dB, directivité maximale et gain réalisé minimal
   (vides : sans limite), et les technologies permises :

Un essai rapide dont le creux tient le S₁₁ demandé et que la zone laisse réaccorder est classé sur **le pire S₁₁ de sa bande une
fois recentrée**, pas sur sa fréquence du moment : la fréquence se corrige, la largeur de bande non (un écart de 4 % coûte
1 dB). La profondeur du creux trompait : à 4,4–5 GHz, un creux de −55 dB trop étroit écartait l'antenne qui tenait la bande. Et le devis du serveur étant un plafond, la recherche garde sur le poste **la part que ses
calculs en consomment vraiment** (20 à 70 % mesurés) et planifie avec ; la vérification sur la
carte réelle est chiffrée sur la vraie carte, dont les détails resserrent la maille.

Quand la zone le loge, un F inversé est aussi proposé **plus haut** (1,6 fois la hauteur classique,
bras inchangé) : c'est le remède d'une résistance trop basse. Simulé à 5,5 GHz sur FR-4 0,8 mm : le
pire S₁₁ sur 5,15–5,85 GHz passe de −5,3 à −10,5 dB, rendement 94 %.

De même, une hélice debout est aussi proposée **étirée** jusqu'en haut de la zone (pas de 1,4 fois le diamètre au plus) :
serrée, elle ne montait qu'à 7 mm. Simulations complètes retouchées, 2,4 GHz, zones de 14 mm de haut : pire S₁₁ sans réseau de
−7,0 à −12,4 dB et de −4,5 à −8,1 dB ; derrière un réseau, de −9,1 à −13,4 dB et de −8,3 à −14,5 dB.

**Le pied avancé au large.** Dans une zone moins profonde que le fil n'est long, le brin était couché contre la masse, à 8 Ω.
Son pied, et celui de l'hélice, est maintenant aussi essayé au bout d'une pastille allongée, loin de la masse. Zones de 15 à
20 mm de profondeur, pire S₁₁ du brin sans réseau : Bluetooth −3,9 → −18,0 dB, GPS −2,2 → −18,1 dB (simulations complètes, sauf le « avant »).
À 868 MHz, l'hélice est resserrée pour tenir sous 15 mm. Simulation complète, 863–870 MHz : −7,0 dB
seule, −18,1 dB derrière un réseau, rendement 96 %. L'hélice : −12,7 dB seule en Bluetooth, −13,5 dB en GPS.

**Contre du métal**, la tôle pliée tient derrière un réseau : Bluetooth −2,5 → −20,4 dB, LoRa 868 −29,7 dB (complètes, métal à
quelques millimètres). Elle ne suffit pas en GPS ni en LTE 800 et 1800 MHz (−6 à −10 dB en essai rapide) : bande large, et en GPS la carte de 80 mm essayée résonnait elle-même contre le métal.

**Les petites zones.** Quand la piste du gabarit (un vingtième du quart d'onde : 0,9 mm à 2,44 GHz, 2,7 mm
à 868 MHz) ne laisse pas la place des replis, le F inversé à méandres est proposé en piste de 0,5, 0,3
puis 0,2 mm, sans jamais descendre sous la piste mini du cahier des charges, et avec un **court-circuit
couché** le long de la masse, comme dans la note AN91445 : droit, il laissait 20 à 33 Ω au port et un S₁₁
de −5 à −7 dB. Si rien ne tient, le refus dit la taille de zone qu'il faudrait. Simulé (carte équivalente,
FR-4 1,6 mm, quatre retouches) : dans 11,5 × 7,5 mm, 2400–2483,5 MHz tenu à −10,6 dB, 50 Ω au creux,
rendement 69 % ; dans 50 × 15 mm, 863–870 MHz à −8,4 dB seul (creux à 884 MHz, 45 Ω, rendement 82 %),
tenu avec un réseau de deux composants.

Un finaliste non conforme après sa simulation complète est retouché jusqu'à quatre fois d'après ce qu'elle a mesuré, et resimulé à chaque fois ; la meilleure fiche reste, et une retouche qui ne fait pas mieux laisse quand même son point de mesure à la suivante. Quand aucun creux n'est vu, la retouche resimule sur 0,6 à 1,6 fois la bande pour le mesurer. Un F inversé (IFA, MIFA) s'adapte à 50 Ω au creux du S11, qui se trouve 1,2 à 1,7 fois au-dessus de sa résonance parallèle (≈ 1 kΩ, S11 plat) : c'est ce creux qui est amené sur la cible.

**La retouche ne suit aucune loi écrite par motif : elle mesure.** Elle a deux cibles — la fréquence du creux et la résistance qu'il présente (50 Ω) — et deux réglages : la longueur (la cote du réaccord) et la *cote d'adaptation* du motif (l'écart d'alimentation d'un F inversé droit, la hauteur d'un F à méandres — ou la longueur de son court-circuit couché —, la place du port d'une fente, le décalage de la sonde d'un patch ; un motif sans cote d'adaptation n'a que sa longueur). Chaque simulation complète d'un finaliste laisse un point de mesure ; les écarts entre ces points donnent les sensibilités de la fréquence et de la résistance à chacune des deux cotes, et le pas qui annule les deux écarts s'en déduit, borné à × 1,6 sur chaque cote (au-delà, les sensibilités ne valent plus). Le déroulé courant : la longueur d'abord si le creux est hors de la bande ; puis, si la résistance reste à plus de 15 % de 50 Ω, un *essai de sensibilité* de la cote d'adaptation (× 1,3) ; puis un ou deux pas calculés. Un essai de sensibilité n'a pas à faire mieux — il mesure — et n'est lancé que s'il reste une retouche pour s'en servir ; une cote d'adaptation essayée sans effet est écartée. Les sensibilités mesurées sur la carte équivalente servent encore sur la carte réelle. Limites : deux cibles seulement (la largeur de bande n'en est pas une), une cote d'adaptation par motif.

**C'est la bande qu'on centre, pas le creux.** Une retouche de longueur déplace toute la réponse sans guère la déformer : le pire S11 dans la bande d'une réponse glissée se lit donc sur la courbe déjà simulée. Quand le creux est dans la bande, la retouche vise le glissement (± 10 %) qui donne le meilleur pire S11, s'il gagne au moins 0,3 dB.

**La tenue aux tolérances de fabrication** se lit de la même façon : le pire S11 dans la bande si la réponse glisse de ± 2 %. Un finaliste conforme qui ne tient plus le S11 demandé sur cette courbe glissée est dit fragile : il passe derrière ceux qui tiennent, et il est retouché comme un non conforme tant que le temps maxi laisse une simulation. Le rapport donne ce pire S11. C'est un glissement de fréquence seul, lu sur la courbe : rien n'est resimulé avec un substrat ou des cotes décalés. Le chiffre a été calé une fois par simulation, sur un F inversé à 2,4 GHz (FR-4 de 0,8 mm) : une permittivité à + 5 % et à − 5 % déplace le creux de 3,5 % en tout (f ∝ εr^−0,35), donc ± 2 % couvrent une permittivité à ± 6 % près ; et la courbe resimulée à 1,7 % du centre tenait −16,1 dB, pour −16,0 dB lus sur la courbe glissée. Les tolérances de gravure n'y sont pas, et ce calage ne vaut que pour ce substrat.

Une antenne qui ne tient toujours pas le S11, imprimée, en fil (hélice, brin) ou autre, est alors jugée derrière un réseau d'adaptation de deux composants, dont le rapport donne les valeurs.
Si votre carte porte déjà les emplacements d'un réseau sur la ligne (R, L, C ou Z à deux broches), les valeurs sont calculées **à ces emplacements-là**,
pertes et selfs parasites comprises, et le mode client dit quoi monter : « R1 = 2,7 nH, C1 = …, C2 : ne rien monter ».
Un monopôle plus large que la ligne garde sa largeur sur 1,5 mm de pied, pour ne pas toucher la masse du dessus au bord de la zone. Une antenne conforme seule est aussi rejugée avec une vraie 0 Ω (jusqu'à 0,5 nH) à l'emplacement en série ; si elle ne tient plus, le réseau la remplace. De même si elle ne tient pas ± 2 % en fréquence et que le réseau y rapporte au moins 1 dB.

**La carte trop petite pour la bande.** Sous environ une demi-onde, la masse de la carte est la moitié de l'antenne : la bande tenable suit le cube de la taille de la carte en longueurs d'onde, quels que soient l'antenne et le réseau. L'outil le dit dès la bande choisie (étape 5 du mode client), dans le devis, puis au résultat et dans le rapport si le S11 manque : ce que la carte tient, la taille qu'il faudrait, la bande qu'elle tiendrait. **La carte juste**, elle, tient la bande mais pas l'écart de fabrication de ± 2 % : moins de 0,7 fois la largeur qu'il faudrait, toutes les antennes simulées étaient fragiles. L'outil prévient aux mêmes endroits, et donne dans les deux cas une taille de carte qui devrait laisser cette marge. Calculé à 866 MHz : en 60 × 105 mm, l'antenne est conforme à −15,0 dB, mais encore fragile (−9,0 dB à ± 2 %), et 60 × 120 ne fait pas mieux. Le calcul n'y fixe la fréquence qu'à 2 ou 3 % près : elle se règle sur un prototype mesuré. Calé sur dix cartes simulées (`rechTropPetite`) : 60 × 40 mm à 915 MHz tiennent environ 15 MHz. C'est une estimation : les pièces métalliques et le câble reliés à la masse n'y sont pas comptés.

**Le calcul fin.** L'antenne retenue est refaite deux fois sur la carte réelle, avec une maille × 0,7 puis × 0,5. Le S11 annoncé est le pire des trois calculs, et le réseau d'adaptation est choisi pour les tenir tous les trois. Mesuré le 01/01/2027 : un F inversé à 2,4 GHz annoncé à −12,0 dB n'en tenait que −8,2 en maille fine. Il faut 2 à 5 minutes de plus. Un calcul fin raté, ou estimé à plus de 10 minutes, est signalé et ne compte pas.

**Deux formes pour les pistes fines.** Quand la piste imposée est trop fine pour un monopôle large, un *cadre* (un contour en piste fine autour du brin) est essayé d'abord. Un F inversé est aussi essayé avec un *second brin* relié à la masse, à côté de son court-circuit, si la zone le loge. Simulé en piste de 0,25 mm, à ± 2 % en fréquence : −11 dB au lieu de −7 pour le cadre (3,3 à 3,8 GHz), −10 au lieu de −6,5 pour le second brin (1,6 GHz). Chaque forme n'a été simulée que sur une ou deux cartes.

Les essais rapides d'une recherche simulent 0,75 à 1,3 fois la bande visée, pour voir la résonance d'un motif mal dimensionné. Les simulations complètes, carte réelle comprise, couvrent 0,75 à 1,15 fois la bande : à 0,85, un F inversé sur six (2,4 GHz) résonnait en dessous, le bord passait pour sa résonance et la retouche visait à côté (+ 15 % de calcul, mesuré). Quand elle reste au-dessus (au port, une self qui monte plus vite que la fréquence), elle est estimée par extrapolation, dite dans le rapport, et le motif est allongé d'autant avant sa simulation complète. Les gabarits imprimés sans masse dessous tiennent compte de ce qu'un substrat mince devant l'onde charge moins (mesuré sur openEMS, FR-4 1,6 mm, de 868 MHz à 5,5 GHz) : à 868 MHz un monopôle ou un dipôle est 12 % plus long qu'avec la seule formule (εr + 1) / 2, un IFA 15 %. Le MIFA se dimensionne sur sa longueur électrique mesurée : la partie droite compte en entier, les dents serrées du méandre pour un quart. Hors de cette plage ou sur un autre substrat, la loi n'est pas vérifiée : la recherche du mode client mesure et retouche, un gabarit posé à la main se recale d'après sa simulation. Le script `scripts/verif_gabarits.py` simule les gabarits d'usine à 868 MHz et 2,45 GHz et dit ceux qui s'écartent.

Une piste en biais plus fine que la maille est dessinée en escalier par openEMS : le serveur resserre la grille à la moitié de sa largeur sur son étendue (300 lignes par axe au plus ; au-delà un avis le dit). En mode expert, un calcul dont le résultat montre un port en court-circuit ou du cuivre ignoré par openEMS est refait une fois avec une maille du diélectrique deux fois plus fine, comme le fait la recherche automatique.

   | technologie | ce qui est essayé |
   |---|---|
   | imprimée | monopôle, IFA, MIFA |
   | fil ou métal embouti | brin coudé (couché, incliné, vertical), hélice, et contre du métal ou un corps une tôle pliée (PIFA) |
   | CMS céramique | l'empreinte de la fiche du fabricant (corps, dégagement de masse, pastille) ; le dégagement varie, un réseau d'adaptation est calculé |
   | film collé au boîtier (FPC) | un ruban replié sous le boîtier, ou à la hauteur de la zone s'il est plus haut, sur contact vertical |
   | métallisation du boîtier (LDS) | le même ruban, sur la face intérieure du boîtier trouvée au-dessus de la zone |
   | fente dans la masse | fente quart d'onde ouverte sur le bord, droite ou coudée |

3. **Le temps maxi.** « Chiffrer » estime la durée sur le poste. Si elle dépasse le temps donné,
   l'outil réduit de lui-même les essais, puis les finalistes (jamais moins de 3 et 1), et l'écrit.
   Zéro : sans limite. **Les trois réglages se suivent** : changer les essais ou les finalistes donne
   le temps qu'il faut, changer le temps donne les essais et les finalistes qui y tiennent ; à
   l'ouverture de l'étape en mode client, un temps trop court pour les essais demandés est relevé. En mode
   client le premier chiffrage se fait seul ; en mode expert, il faut avoir cliqué « Chiffrer ». Le devis du serveur est un plafond : chaque calcul fini note la part qu'il
   en a réellement consommée (18 à 39 % mesurés ; 40 % supposés avant la première mesure), par phase — essais rapides, simulations
   complètes, carte réelle —, et le chiffrage suivant s'en sert. Les retouches n'y sont pas
   comptées : on ne sait pas d'avance quels finalistes en auront besoin. Le temps maxi passé, elles
   s'arrêtent dès qu'un finaliste est conforme.
4. **Lancer la recherche.** Les motifs passent en simulation rapide — arrêt
   à −25 dB, maillage à λ/12 —, notés sur leur pire S₁₁ dans la bande et, si une efficacité est demandée,
   sur celle que l'essai mesure : 10 points de moins par dB manquant, aucune retouche ne la rattrapant (produit
   tenu en main : 38 % pour un F inversé en rapide comme en complet, 64 % pour un brin). Un motif qui coupe une pièce
   (boîtier, pile) est écarté avant d'être essayé. Dans une zone
   entourée de masse des deux côtés, où une antenne imprimée tient rarement la bande, des fentes sont ajoutées d'office aux antennes imprimées, sans sortir de la zone. Les meilleurs sont réaccordés une fois (cote de
   résonance × f₀ mesurée / f visée) — déplacé de plus de 10 %, un motif est d'abord remesuré par un
   second essai rapide et réaccordé depuis là ; une MIFA dont les replis remplissent la profondeur s'élargit —
   puis resimulés aux réglages d'usine, champ lointain compris.
   Un finaliste au S₁₁ tenu à qui il ne manque que l'efficacité n'est pas retouché : si aucun autre n'est conforme,
   l'essai suivant qui promet l'efficacité est simulé à sa place (deux fois au plus).
   Le retenu est le mieux noté parmi ceux qui tiennent tous les critères ; à défaut, le moins
   éloigné, et il est dit non conforme.
5. **La vérification sur la carte réelle.** Quand la recherche est partie d'une carte importée, le
   motif retenu y est injecté — la zone vidée de son cuivre sur toutes les couches, l'antenne
   posée sous le net `ANTENNE_RECH` — et resimulé. S'il n'y tient pas le cahier des charges, il
   est retouché d'après ce que la carte réelle a mesuré, reposé et resimulé — deux
   retouches au plus, chacune gardée seulement si elle fait mieux. Même conforme, il est
   retouché quand recentrer sa bande promet 3 dB ou plus : c'est la carte qui sera fabriquée ; ces simulations ne sont pas
   comptées dans le temps maxi. **Le cuivre d'abord** : parmi les finalistes, une antenne conforme
   sans composant qui tient l'écart de fabrication passe devant une antenne derrière un réseau d'adaptation ; une antenne qui ne le tient
   que derrière un réseau passe devant une fragile, et entre deux fragiles, celle qui le tient le mieux. Sur la carte
   réelle, une antenne est jugée nue puis retouchée (sauf la puce CMS, faite pour son réseau), et le réseau n'est recalculé qu'à la
   fin, sur la courbe gardée, si le cuivre n'a pas suffi. C'est le résultat gardé qui fait le
   verdict du rapport, et le cuivre exporté est celui de ce résultat. La carte ainsi augmentée reste à l'écran en fin de recherche ; enregistrer
   le projet n'écrit alors que la recherche, et la carte d'origine du projet reste la sienne
   (« Exporter .json » garde la carte augmentée).
6. **Rapport** : un document HTML autonome et imprimable — verdict critère par critère, carte
   équivalente et carte réelle côte à côte, classement, réseau d'adaptation, courbe S₁₁, diagramme,
   dessin coté, cotes, empilage, pièces — avec ses exports `.s1p`, `.csv`, `.dxf` et `.json`.

Dans un projet ouvert, la recherche s'écrit dans `recherche.json` et son rapport dans
`rapport-recherche.html`, à chaque changement de phase. Rouvrir le projet la retrouve, arrêtée :
« Lancer » la reprend.

Ce qu'elle ne fait pas, et le rapport le redit :

* **La recherche elle-même tourne sur une carte équivalente** : un rectangle à l'emprise de la
  carte, son empilage, et hors de la zone le vrai contour de sa masse — les versements du net de
  masse sur le second cuivre, avec leurs fentes d'au moins 2 mm (les dégagements de via et le
  routage ne sont pas repris ; le substrat reste le rectangle). Une masse non désignée, ou trop
  détaillée (plus de 3000 sommets), est remplacée par un rectangle plein. Un candidat dont le
  port ou le court-circuit tombe là où cette masse n'existe pas est glissé le long du bord, au
  plus près de sa place, jusqu'à la trouver (0,4 mm de masse de part et d'autre) ; il n'est
  refusé que s'il n'y a nulle part où glisser, ou si la masse est en retrait en profondeur.
  Seul le retenu voit la carte réelle.
* **Le journal des simulations.** Chaque calcul fini d'une recherche — essai rapide, simulation
  complète, retouche gardée ou non, carte réelle — ajoute une ligne à `journal-simulations.jsonl`,
  à la racine du dossier des projets : le motif, ses cotes, ce que le port a mesuré, la courbe
  du S11 réduite à 41 points ; la carte équivalente y est écrite une fois par recherche, sous une
  empreinte que chaque ligne cite. Depuis le 21/12/2026 (`v: 2`), chaque ligne porte aussi le
  **S11 complexe** (`s` : amplitude et phase, 201 points), et relie un finaliste à son essai
  rapide (`recherche`, `id` : `c03r` vient de `c03`).
  Depuis le 23/12/2026 (`v: 3`), **aucun via n'est oublié en silence** : openEMS ignore un via qui
  passe entre les lignes du maillage, et un F inversé perd alors son court-circuit. Avant chaque
  calcul, la maille se resserre par pas de 10 % jusqu'à ce que chaque via soit vu (cartes de 40 vias
  au plus) ; s'il en reste, la ligne le dit (`vias_perdus`) et n'apprend rien. Pour les types à vias
  (F inversé, à méandres, fente), les lignes `v` 1 et 2 non contrôlées étaient ignorées.
  Depuis le 25/12/2026, `v` est **la version de la maille, écrite par le moteur** (`v: 7` depuis le 28/12, fentes de masse calées sur leurs bords ; `MAILLE`,
  modele/src/modele/maillage.rs) : seules les lignes de la maille actuelle apprennent, tous types
  confondus, sauf que la 7 ne périme que les fentes, seules à avoir changé de grille (les autres gardent la 6). Tout changement qui déplace les lignes d'une grille doit augmenter ce nombre.
  **L'outil lit deux journaux** : celui livré avec lui (`donnees/`, ce que la fabrique a simulé)
  et celui du poste. C'est ainsi que ce que la fabrique apprend sert en mode client, où qu'elle
  ait tourné ; les recherches du client, elles, ne s'écrivent que chez lui.
* **Le modèle appris** (`js/50-apprentissage.js`). À chaque recherche, l'outil relit ce journal et
  en tire, par motif, une loi qui prédit **de combien l'essai rapide se trompe** : un finaliste
  réaccordé d'après son essai rapide (maillage grossier) tombe, en simulation complète, à côté de
  sa visée — de 28 % sur une masse fendue (6089 MHz annoncés, 4748 mesurés). La loi prédit ce
  biais d'après les cotes du candidat et la carte (substrat, zone, carte, part de masse, place),
  et la recherche vise d'autant à côté pour que la simulation complète tombe au centre de la
  bande (`vise`, noté au journal). Un creux peu profond compte s'il est net (0,4 dB sous les deux
  côtés de la courbe) : une hélice courte n'atteint pas −3 dB, mais sa fréquence se lit. Un
  minimum au bord de la bande simulée n'est que le flanc d'un creux parti plus loin : la fabrique
  resimule cette antenne avec une bande plus large, une par carte, d'après le journal. Un
  finaliste que la recherche n'a pas réaccordé se compare à son propre essai rapide, pas à la
  bande demandée. Prédire la fréquence entière, sans partir de l'essai rapide,
  a été essayé : 33 % d'erreur sur une carte inconnue, contre 7,5 % pour l'essai rapide seul.
  Trois garde-fous :
  * **il ne sert que s'il a fait ses preuves** : par motif, au moins 60 finalistes simulés de
    20 cartes, et, en prédisant chaque carte *sans l'avoir vue*, un écart restant d'au moins
    20 % plus petit que le biais de l'essai rapide lui-même. Mesuré sur 300 tirages d'un biais que
    rien n'explique, « mieux que l'essai rapide » s'obtient par hasard une fois sur huit ; avec
    20 cartes et 20 % de marge, une fois sur 75. Sinon il reste inactif, et le panneau de
    recherche dit pourquoi ;
  * **il n'écarte aucun candidat et ne juge rien** : les essais rapides choisissent toujours les
    finalistes, la simulation complète reste le juge, et la retouche mesurée rattrape une visée
    fausse ; le biais prédit est borné à × 1,6. Une mauvaise prédiction coûte un calcul, pas un
    mauvais résultat ;
  * **tout reste sur le poste** : quelques dizaines de coefficients par motif, calculés dans la
    page ; aucun service extérieur.

  **Trois modèles, le même examen, le meilleur sert** (par type d'antenne) :
  * un **décalage fixe**, la médiane des biais : sur la fabrique du 27/12/2026, une hélice et un
    brin tombaient 2,6 % trop haut quelle que soit la carte. À son examen seul, un écart compte
    pour 15 % au plus : une hélice sur 79, partie sur une autre résonance, ne doit pas en décider ;
  * une **loi de puissance** : `ln(f0 / visée)` linéaire en ln des traits, sans interaction ;
  * un **processus gaussien** (« krigeage », l'outil habituel des modèles de substitution en
    conception d'antennes) : il ne suppose pas la forme de la loi et cherche lui-même le poids de
    chaque trait (un biais en U selon la seule longueur de la carte, que la loi ne suit pas :
    7,3 % ramenés à 0,8 % sur 20 cartes). Il sait aussi où il ne sait pas : sur une carte trop
    loin de celles déjà vues, son incertitude dépasse la dispersion de l'essai rapide, et la
    visée de l'essai rapide est gardée. Son examen se fait en cinq groupes de cartes, poids
    rechoisis sans le groupe examiné — choisis avec toutes les cartes, un biais que rien
    n'explique passait l'examen une fois sur quatre. Avec les trois en lice, un biais que rien
    n'explique en active un à tort environ une fois sur 100 (640 tirages de 22 cartes).

  Ils prédisent la fréquence, pas la résistance, la bande passante ni le rendement, et ne
  choisissent pas la famille d'antenne.
* **Le modèle de la courbe** (`js/53-poles.js`). L'ajustement en pôles (« vector fitting ») résume un
  S11 complexe par une à trois résonances, au millième près. Mais les pôles libres ne s'apprennent
  pas : sur des courbes simulées presque identiques, ils sautent d'une place à l'autre. Le modèle
  apprend donc la courbe sur trois pôles **fixes**, communs à toutes les antennes : quatre valeurs
  complexes redonnent tout le S11 de 0,9 à 1,1 fois la résonance, à 0,0004 près (médiane de 159
  simulations). Un processus gaussien à huit sorties prédit la correction de l'essai rapide à la
  simulation complète ; on en lit le pire S11 dans la bande avant de la payer, et la recherche
  envoie en finale les candidats qui **promettent** le mieux. Il lui faut le S11 complexe (`s`).
* **L'optimisation bayésienne** (`js/54-bayes.js`). Après deux essais types d'un motif, chaque essai
  rapide suivant est choisi parmi une quarantaine de variantes de forme (`rechVariantes`) : celle
  dont le gain espéré sur le meilleur essai est le plus grand, d'après un processus gaussien
  nourri du journal et des essais déjà faits sur cette carte. Le nombre d'essais ne change pas.
  Les retouches des finalistes, elles, gardent leurs sensibilités mesurées.

  Ces deux modèles suivent la règle des autres : par type, 60 exemples de 20 cartes, et 20 % de
  mieux que sans eux sur des cartes non vues — pour le choix des essais, savoir *sur une même
  carte* quelle forme vaut mieux ; pour la courbe, l'optimisme moyen de l'essai rapide étant ôté.
  Inactifs, la recherche fait comme avant. `APPR.sansModele` éteint les trois à la fois.
* **Les modèles et la demande du client.** Aucun ne peut proposer une forme hors de la demande :
  technologie, largeurs de piste, écart et via du fabricant, zone, hauteur et boîtier sont vérifiés
  sur le cuivre tracé de chaque variante. Et ce qui change la réponse de l'antenne — main, corps ou métal (sous l'antenne ou
  arrêté avant elle) et leur distance, sortie de la puce, boîtier, pièce métallique la plus proche (distance et taille), ligne d'excitation, en plus de la bande, de la zone et
  de l'empilage — est un trait des trois modèles (`apprTraitsDemande`), écrit au journal (`client`).
  **Un modèle se tait** devant une demande que moins de 4 cartes simulées contiennent : la recherche
  fait alors comme sans lui. Ce qu'ils visent est le S11 ; rendement, gain et directivité demandés
  restent jugés par la simulation complète. Pas encore appris : boîtier métallique, pièce métallique
  à moins de 3 mm de la zone, ligne d'excitation, puce CMS et antennes de boîtier (FPC, LDS).
* **La fabrique de données** (bouton « Fabriquer des données… » du panneau de recherche, ou
  lancement direct par l'adresse :
  `http://localhost:8733/?salve=fabrique&cartes=150&graine=1&types=ifa,mifa,monopole,fente,brin,helice`).
  Elle tire des cartes au hasard — deux couches FR-4, 868 MHz à 5,8 GHz, masse pleine, en retrait ou
  fendue, zone sur le bord du haut —, **chacune taillée pour un type d'antenne** : zone profonde
  pour un monopôle, haute de 6 à 20 mm pour un brin ou une hélice. Sur chaque carte, une recherche entière de ce seul
  type, sans limite de temps (6 essais rapides, dont une moitié de variantes de forme tirées au
  hasard — des formes toujours les mêmes n'apprendraient rien au choix des essais —, 3 finalistes, aucune retouche — le modèle n'apprend que du premier calcul
  d'un finaliste, et les retouches prenaient la moitié du temps : il faut des cartes différentes
  plus que des finalistes). Chaque carte porte aussi une **demande de client** tirée au hasard
  (`apprDemandeHasard`) : boîtier plastique une fois sur trois (une sur six à 5 GHz), usage (main, corps, métal, métal arrêté avant l'antenne) 55 %, puce
  hors 50 Ω une sur quatre, pile du catalogue ou blindage métallique à 3–18 mm de la zone (dessus ou
  dessous) trois sur dix, largeur de piste imposée une antenne imprimée sur trois. Les types — F inversé, F inversé à méandres, monopôle, fente, brin, hélice — sont
  servis **à tour de rôle**, ceux dont le modèle est actif sautant leur tour : une fabrique
  interrompue tôt laisse des données pour chacun. Un type qui ne s'active pas (ses cartes ne
  résonnent pas) cède son tour après 12 cartes d'avance ; quand tous sont actifs, elle continue
  d'enrichir le journal. Elle saute la vérification sur carte réelle : une carte tirée au hasard
  n'a rien de plus que sa carte équivalente.
  En fabrique, les simulations complètes ne calculent pas le rayonnement (le modèle n'en a pas
  besoin, et la boîte de champ lointain écrivait des centaines de Mo par calcul) : rendement et
  gain manquent à ces lignes du journal. **Suivi** : `http://localhost:<port>/suivi.html` relit le
  journal toutes les minutes — part des données récoltées (en tout, par type et par modèle), journal
  des événements, calculs en cours, dernières cartes, place libre. **Sous Windows**, `fabrique.cmd`
  fait tout d'un double-clic : l'outil, le suivi, la fabrique, pas de mise en veille. Il demande
  combien de simulations mener à la fois (1 à 4) ; en automatique, le banc de vitesse du démarrage
  mesure aussi le débit total de 2, 3 ou 4 calculs ensemble (`fils.ensemble` de `/api/openems`) et
  l'on prend le plus petit nombre à 10 % du meilleur. Une page de fabrique par simulation, chacune sa
  graine ; le journal s'écrit dans `donnees/` du dépôt, qui se
  pousse comme le reste (`donnees/LISEZMOI.md`, avec l'état de la fabrique au 27 décembre).
  Tous les paramètres de l'adresse sont optionnels : `cartes` (300 par défaut), `graine` (entier
  pour un tirage reproductible `mulberry32` — même graine, mêmes cartes —, sinon `Math.random`),
  `types` (tous ceux de `APPR_FABRIQUE` par défaut). Par l'adresse, la salve démarre sans boîte de
  confirmation et ouvre le panneau de recherche ; la ligne d'état indique la carte, le type en cours
  et le nombre de lignes journalisées depuis le début de la salve. Après chaque calcul terminé ou
  échoué, son dossier temporaire dans `openems_antenne/` est effacé (`POST /api/openems/effacer`) ;
  avant chaque carte, la page interroge la place libre (`disque_libre_octets` dans
  `GET /api/openems`) et arrête proprement la salve si elle passe sous **5 Go**. Une coupure du
  serveur de moins de 2 minutes est encaissée sans perdre la carte ; au-delà, la carte est sautée
  sans compter. « Arrêter » interrompt la salve et rend le cahier des charges de l'utilisateur.
  La puce CMS (son rayonnant est générique) et les antennes de boîtier (il leur faut le boîtier
  du produit) n'y sont pas ; l'hélice ne sort pas au-dessus de 3 GHz. Mesuré : 5 à 20 minutes par carte (essais rapides,
  simulations complètes et leurs retouches), une seule simulation à la fois — 40 à 100 cartes
  par nuit. Le brin et l'hélice ne résonnent presque jamais seuls en essai rapide (8 à 10 Ω au
  port : c'est le réseau d'adaptation qui les accorde) ; ils nourrissent donc leur modèle plus
  lentement que les antennes imprimées.
* **La salve de test** (`js/51-salve.js`, lancement par l'adresse :
  `http://localhost:8733/?salve=test&par_type=5&graine=900001`). Elle mesure, sur un lot séparé de
  cartes jamais vues (graine `900001` et `5` cartes par type par défaut ; paramètre `types`
  facultatif), si le modèle appris améliore réellement la recherche par rapport à l'outil sans
  modèle. Le modèle est chargé une seule fois au départ puis **figé** (`APPR.gele = true`) afin de
  ne jamais apprendre de ses propres cartes de test. Seuls les types dont le modèle est actif au
  départ sont testés ; les autres figurent au rapport avec leur raison. Chaque carte est simulée
  deux fois — **passe A** sans modèle (`APPR.sansModele = true`) puis **passe B** avec
  (`APPR.sansModele = false`) — sur la même carte, avec le même cahier des charges et le même
  nombre d'essais rapides ; chaque ligne ajoutée au journal porte `salve: {nom: "test", passe: "A"|"B",
  carte_test: <n>}`. Les mêmes garde-fous que la fabrique s'appliquent (effacement du dossier
  temporaire après chaque calcul, arrêt automatique sous 5 Go libres, reprise sur coupure courte,
  restitution du cahier des charges). En fin de salve (même arrêtée tôt), le serveur écrit dans le
  dossier des projets `rapport-salve-test-<date>.html` (autonome, graphiques SVG écrits à la main)
  et `rapport-salve-test-<date>.json` (`POST /api/projet/rapport-salve`) avec les cinq mesures par
  type et au total (erreur de départ `|ln(f₀/fc)|` moyenne et médiane, nombre de simulations
  complètes par finaliste, temps par carte, conformité S₁₁ sans réseau d'adaptation, médiane du
  S₁₁ au pire nu), l'état des modèles au départ, les cartes refusées, les simulations
  `sans_resonance: true` et une conclusion en une phrase par type — aucune différence n'étant
  annoncée sur moins de 5 cartes.
* **Les antennes de référence** (`?salve=reference`, `js/52-reference.js`, `test/banc-reference.js`).
  Le seul contrôle EXTÉRIEUR du calcul : deux antennes publiées et mesurées par Cypress
  (Infineon), note d'application AN91445, simulées à leurs cotes exactes — le MIFA sur quatre
  épaisseurs de carte (son tableau 3), l'IFA sur 1,6 mm. Rien n'est écrit au journal
  d'apprentissage ; le bilan reste à l'écran et dans `REF.resultats`. Simulé le 20/12/2026 :

  | Cas | Résonance | Écart à 2,44 GHz | Bande −10 dB (note) | Gain (note) |
  |---|---|---|---|---|
  | MIFA 0,4 mm | 2,269 GHz | −7,0 % | 121 MHz (230) | 1,6 dBi (1,6) |
  | MIFA 0,8 mm, toutes cotes écrites | 2,466 GHz | +1,1 % | 188 MHz (230) | 1,8 dBi (1,6) |
  | MIFA 1,2 mm | 2,347 GHz | −3,8 % | 155 MHz (230) | 1,5 dBi (1,6) |
  | MIFA 1,6 mm | 2,454 GHz | +0,6 % | 179 MHz (230) | 1,6 dBi (1,6) |
  | IFA 1,6 mm, toutes cotes écrites | 2,420 GHz | −0,8 % | 123 MHz (220) | 1,1 dBi (1,1) |

  **Refait le 25/12/2026 sur la maille calée sur les bords** (S11 seul) : MIFA 0,4 / 0,8 / 1,2 / 1,6 mm
  à 2,159 (−11,5 %), 2,355 (−3,5 %), 2,326 (−4,7 %) et 2,436 GHz (−0,2 %), IFA à 2,408 (−1,3 %). Le
  0,8 mm semblait meilleur avant, à +1,1 %, mais ce chiffre n'était pas convergé : l'ancienne maille
  donnait 2,485, 2,466 puis 2,440 GHz en s'affinant, la nouvelle 2,312, 2,355 et 2,313 (pas × 1,4,
  × 1 et × 0,7). Un port à plat le remonte de 0,6 % (et le 1,6 mm de 1,5 %), le cuivre en volume de
  0,3 %. Ces 2,44 GHz sont ceux d'une carte que la note ne décrit pas ; ses cartes nues, décrites, sont
  rejouées dans la validation fabricant plus bas.
  Le gain, cherché tout autour de la carte et non plus dans deux plans : MIFA 1,5 à 1,7, IFA 1,4 dBi
  (1,6 et 1,1 dans la note).

  Relevé du 20/12 : fréquence et gain tiennent ; l'écart qui ne suit pas l'épaisseur vient du tableau 3, que la
  note dit approché. La bande sort 18 à 47 % plus étroite que les 230 et 220 MHz annoncés ;
  mais les cartes nues de la même note (figure 25) n'en ont que 30 à 95. Ces essais ont trouvé
  deux défauts : une **découpe** du mode conception ôte le cuivre de toutes les surfaces de sa
  couche, quel que soit leur net (les gabarits n'y tombent pas : leurs alimentations sont des
  pistes) ; et **la recherche ne loge pas d'antenne dans une zone aussi compacte** que celles de
  Cypress (7,2 × 11,1 mm, 4 × 20,5 mm) — piste d'un vingtième de quart d'onde et deux largeurs
  entre brins, quand Cypress en met 0,5 mm et 1,25 largeur. La fabrique tire donc ses zones au-
  dessus (profondeur ≥ 0,06 λ), et ses cartes de 0,4 à 1,6 mm d'épaisseur, comme le tableau 3 —
  une sur deux en 4, 6 ou 8 couches (`APPR_EMPILAGES`, pris au catalogue du mode conception).
* **L'étude de maillage** (`?salve=maillage&cas=mifa-0,8|ifa-1,6`, même fichier). Le même cas à trois
  mailles, × 1,5, × 1 et × 0,75, et l'extrapolation de Richardson vers une maille infiniment fine —
  refusée quand les trois valeurs ne suivent pas de loi. Simulé le 21/12/2026 : l'IFA donne 2,494,
  2,420 puis 2,394 GHz (ordre 2), soit 2,362 GHz extrapolé, **notre maille lit 2,4 % trop haut** ;
  le MIFA 2,485, 2,466 puis 2,440 GHz, sans loi nette. La bande ne s'élargit pas en affinant
  (IFA 142, 123, 125 MHz ; MIFA 188, 188, 173) : la maille n'explique pas l'écart à la note. La
  maille d'usine n'a pas été changée.
* **Les cinq questions sur le produit** (bloc « Client expert : options du produit » du cahier des charges, étape
  « Les exigences » du mode client, où il est replié ; son titre dit combien d'options sont actives ; chacune a sa case **Ignorer**, cochée tant qu'on n'y répond
  pas, et la recherche fait alors comme avant). Ce que la simulation en fait :
  - **règles du fabricant** : les vias de l'antenne sont percés au diamètre minimal ; un motif dont
    deux cuivres sont plus proches que l'écart minimal est refusé (`rechEcartMin`) ; deux vias voisins du
    même net sont d'abord percés plus fin, ou réduits à un seul, pour tenir cet écart ;
  - **réseau d'adaptation** : la résistance de sortie de la puce est celle du port simulé (carte
    équivalente et carte réelle) ; sans place prévue, l'antenne est jugée nue ;
  - **usage** : la main (bloc de tissu sous la partie tenue), le corps (dalle de tissu) ou le métal
    (plaque) sont posés sous la carte à la distance donnée, sur la carte équivalente comme sur la
    carte réelle, et la tenue est jugée sur la courbe glissée de ± 5 % (± 3 % pour le métal) au lieu de ± 2 %. Le tissu
    (εr 40, σ 1,5 S/m) est maillé au pas de la carte : son effet est approché. À moins de 0,055 longueur
    d'onde du métal (7 mm à 2,4 GHz), l'antenne y tient rarement sa bande : l'estimation le dit, avec la distance
    qu'il faut. Une tôle pliée (PIFA) au-dessus de sa propre masse est alors essayée d'abord, si « Fil ou métal
    embouti » est coché. Une carte longue d'une demi-onde résonne elle-même contre le métal : c'est dit aussi. « L'antenne dépassant du métal » arrête la plaque au ras de la zone d'antenne ; la
    version vissée relie en plus la masse à la plaque par deux vis de 3 mm, aux deux bouts du bord de masse ;
  - **portée** : puissance, sensibilité, gain d'en face et marge donnent le gain réalisé minimal par
    Friis en espace libre, comparé au gain simulé ;
  - **antennes voisines** : dites au rapport, non simulées — il faudrait la géométrie de l'autre
    antenne et un second port.
  La fabrique de données ignore toutes ces réponses.
* **L'empilage d'une carte importée** (`rechPileDeCarte`). L'antenne est sur le cuivre du dessus ;
  sa masse est la première couche déclarée masse (ou dont le cuivre est du net de masse) sous
  elle : le port y descend, la masse de la carte équivalente y est posée. Les couches de signal
  entre les deux sont dégagées sous l'antenne, leurs diélectriques fusionnés. **Ce que le fichier
  ne dit pas est supposé et dit**, à l'ouverture, à l'étape « L'empilage » du mode client et au
  rapport : épaisseurs absentes → l'empilage FR-4 de 1,6 mm du catalogue pour ce nombre de
  couches ; permittivité absente → FR-4 (εr 4,3) ; aucune couche de masse → la couche 2.
* **La carte du cuivre autour de la zone.** Avec une carte importée, la ligne « carte » du
  journal porte aussi une grille de 24 × 24 cases couvrant la zone élargie de sa profondeur :
  dans chaque case, le nombre de couches où un versement de masse passe dessous. C'est la matière
  d'une seconde étape — apprendre l'écart entre carte équivalente et carte réelle — et **aucun
  modèle ne s'en sert encore**. Elle ne décrit que la masse, parce que la carte réelle ne simule
  que l'antenne et la masse : une piste d'un autre net ou un connecteur près de l'antenne ne
  sont pas simulés, donc rien d'appris de ces simulations ne pourrait en dire l'effet.
* **« Carte réelle » veut dire masse réelle** : l'antenne et le net de masse partent au solveur ;
  les alimentations, les autres nets et les composants restent affichés mais ne sont pas simulés.
  Une piste perd ses segments entiers dès qu'ils touchent la zone, et le cuivre existant cède
  0,3 mm autour du pied d'alimentation. La carte d'origine n'est tenue qu'en mémoire : après un
  rechargement de la page, la vérification réelle demande de relancer la recherche.
* **Le rayonnant CMS est générique** — un bloc céramique sur un brin court. Son empreinte est
  celle de la fiche, son réseau d'adaptation est idéal (composants sans pertes ni tolérance).
* **FPC et LDS** : métal parfait et sans épaisseur (rendement optimiste, surtout en LDS), film non
  maillé, ruban plan au point bas de la face du boîtier, contact sans inductance.
* **Les collisions se testent par points** (tous les 0,5 mm le long d'un fil, au millimètre sur un
  bloc) : une paroi plus mince peut passer entre deux points.
* Les longueurs de départ de la fente, du FPC et du LDS sont des formules d'usage, non
  recalées sur openEMS : c'est le réaccord qui rattrape l'écart.

## Claude, par le MCP de web_suite — un relecteur, et rien de plus

Sept étapes, une soixantaine de nombres, et deux d'entre eux suffisent à rendre
un résultat faux sans qu'aucun message ne le dise : une marge d'air trop
courte, un maillage qui ne met que deux cellules en travers d'une ligne.
L'assistant des étapes sait déjà **refuser** ce qui ne se calcule pas, et le
serveur sait déjà **chiffrer** ce que ça va coûter. Ni l'un ni l'autre ne sait
dire « votre encastrement est trois millimètres trop profond, et c'est pour ça
que votre patch ne s'adapte pas ».

Claude Code, par le serveur MCP de
[web_suite](https://github.com/pilou33620/web_suite) (`lanceur/docs/DETAILS.md`),
sait le dire. Il ne décide de rien : il lit la page (`antenna_lire`), il explique,
il agit dans la page par les mêmes gestes que vous, chacun en carte dans le panneau
« Claude » — et **aucune valeur ne s'écrit sans un clic**, sauf si l'on allume
l'interrupteur de l'onglet. Il remplace l'ancien assistant IA intégré, retiré.

On peut aussi lui écrire **depuis la page**, sur n'importe quel appareil : la zone
« Demander à Claude » du panneau passe la demande, par WEB·SUITE, à Claude Code du
poste des outils, avec ses pièces jointes éventuelles : images, captures, PDF, fichiers texte
(`lanceur/docs/SPEC-claude-pages.md` de web_suite). Le panneau choisit le modèle (Opus,
Sonnet, Haiku) et dit, à chaque ouverture, si Claude Code est prêt.

### L'audit des réglages, exécuté par l'outil

Il tourne dans la page (`js/31-cartes-antenna.js`, `controles`) : **zéro
requête, et aucune donnée ne sort du poste**. Le bouton **Contrôles** (`#bAudit`)
du panneau Assistant l'affiche ; Claude le lit par `antenna_lire` (audit) :

| Ce qui est vérifié | Ce qui est attrapé |
|---|---|
| la bande et la cible | une fréquence visée hors de la bande simulée ; une bande trop étroite pour qu'un creux y apparaisse ; une bande hors du vraisemblable, c'est-à-dire une faute d'unité |
| le cuivre, l'empilage | rien de désigné ; un intervalle sans épaisseur saisie ; une couche déclarée masse qui ne porte aucun cuivre — le dipôle imprimé dessiné en géométrie libre, dont la seconde couche reste « masse » d'usine |
| les ports | aucun port posé ; un port qui relie une couche à elle-même |
| l'arrêt | un garde-fou qui coupera avant que l'énergie soit descendue — ce qui rend une descente tronquée, et une transformée sur une descente tronquée n'est pas une mesure |
| le maillage | moins de trois cellules en travers de la ligne d'alimentation : le cas exact qui fait disparaître la résonance du patch de cet outil |
| le motif patch | un encastrement `y₀` laissé au calcul du gabarit sur un stratifié autre que les quatre mesurés : **il y est interpolé, pas mesuré** (voir « Limites connues ») |
| le dernier résultat | une résonance au bord de la bande ; un écart à la cible, avec le sens de la correction ; une désadaptation, en séparant ce qui vient de la réactance de ce qui vient de la partie réelle |
| un balayage terminé | le meilleur point — jugé par son S₁₁ **à la fréquence visée**, pas par son creux le plus profond où qu'il tombe —, chiffres à l'appui, et s'il est **au bord** de la plage, cote par cote — coin compris sur un croisement : un optimum de bord n'est que le meilleur des points essayés. La règle lit et n'écrit rien : prolonger une plage, ce sont des simulations de plus, et cela se décide au devis |

Chaque remarque porte sa correction (`antenna_lire` audit), que Claude ou vous
appliquez par les champs de l'assistant.

### La liste des réglages

`CHAMPS` (`js/31-cartes-antenna.js`) est la liste des réglages que `antenna_lire` montre à Claude,
avec leurs unités, bornes et choix, et les seuls que l'audit propose de corriger : des nombres
qu'un humain taperait dans un champ, jamais la sélection de cuivre, jamais l'empilage lu dans le
fichier. Claude les change par les champs de l'assistant, comme vous, une carte par geste.

### La géométrie libre — quand aucun motif ne trace l'antenne

Les six motifs du mode conception couvrent ce qui se calcule : patch, monopôle,
IFA, MIFA, dipôle, ligne étalon. Une fente, un anneau, un patch à coins coupés,
un motif qu'on a en tête — rien de tout cela n'a de gabarit, et une liste de
cotes à reporter à la main serait exactement le travail qu'on voulait confier.

Les outils de dessin du mode conception posent donc du cuivre : rectangle, disque, polygone,
piste, via, et une découpe, chaque forme sur une couche ; sans port, rien ne se simule.
**Du cuivre hors substrat flotte dans l'air du volume de calcul, il rayonne, et rien sur la
courbe ne dira d'où vient ce qu'on lit** : à garder dans la carte.

**Un motif reste préférable dès qu'il en existe un**, et le savoir métier de
Claude le dit dans ces termes : un motif calcule ses cotes, tient une fiche, se repose et se
balaye. Une géométrie libre ne sait rien d'elle-même — c'est un tas de formes,
et l'outil ne peut en dire que ce qu'il mesure.

### Ce que Claude sait de cet outil

Le skill `web-suite` de web_suite (fiche `antenne.md`, lisible aussi par l'outil
MCP `savoir_lire`) porte ce que les mesures de ce dépôt ont tranché, et qu'on ne lit
nulle part ailleurs : que le modèle de cavité surestime la longueur du patch et
sa résistance de bord, que le gabarit corrige (0,17 fois la conductance de fente
sur FR-4, 0,72 sur RO4350B) ; que
resserrer les encoches gagne 8 dB ; que λ/20 dans le diélectrique ne suffit pas
face à une ligne étroite ; qu'allonger une ligne d'alimentation **n'adapte
pas**, elle fait tourner Γ sans changer son module. Un modèle générique
proposerait le contraire de chacune de ces quatre choses.

## La vue 2D et la surimpression — fluidité à 60 fps et saisie fidèle

La vue 2D combine la CAO de la carte et la surimpression de la simulation (le cuivre
retenu, les ports, la boîte d'air et la grille FDTD Yee) :

* **Accélération vectorielle par `Path2D` en cache** : sur une carte multicouche
  complexe ou un maillage fin comprenant des milliers de lignes de coordonnées et des
  centaines d'îlots de cuivre, redécrire la géométrie au contexte Canvas à chaque
  trame faisait chuter le rafraîchissement lors des zooms et déplacements continus.
  Désormais, le cuivre retenu (`antRetenuChemins`), la grille de maillage FDTD
  (`antMaillageChemin`) et le quadrillage du mode conception (`conGrilleChemin`)
  sont matérialisés dans des objets `Path2D` mis en cache. L'affichage s'exécute
  à 60 images par seconde sans aucune saccade.
* **Fidélité stricte des champs contre les fantômes du navigateur** : au
  rechargement de la page ou lors d'une restauration de session, Chrome et Firefox
  remettent parfois dans les champs textuels et menus déroulants les valeurs de la
  session précédente sans émettre d'événement `change` (ce qui laissait par exemple
  afficher un port à d'anciennes coordonnées alors que l'état interne était vierge).
  La fonction `antChampsFideles` réimpose systématiquement ce que l'état mémorise
  et désactive `autocomplete="off"` pour garantir que l'écran reflète fidèlement
  la réalité du modèle envoyé au solveur.

## L'aperçu 3D

**Naviguer : les gestes de WEB_3D.** La vue reprend la navigation de la
visionneuse [WEB_3D](../WEB_3D), son préréglage par défaut :

| geste | effet |
| :--- | :--- |
| clic droit glissé (ou gauche) | tourner, Z restant en haut |
| bouton du milieu, Ctrl + droit, Maj + gauche | déplacer, le long des axes de l'écran |
| Maj + clic droit glissé | zoomer |
| molette | zoomer **vers le curseur** |
| double-clic | le point visé devient le centre de rotation (dans le vide : recadrer) |
| un doigt · deux doigts | tourner · déplacer et pincer |

Un clic gauche sans glisser reste un clic : il choisit une pièce. Le
déplacement suit enfin l'écran — il poussait avant le centre le long du
regard, et l'on s'enfonçait dans la scène en croyant glisser de côté —, et le
clic droit n'ouvre plus le menu du navigateur.


Trois des fautes qui gâchent une simulation d'antenne ne se voient **pas**
en 2D, parce qu'elles portent sur la hauteur :

* un port posé entre les mauvaises couches (il relie la piste au plan
  d'alimentation et non à la masse : rien ne le distingue vu de dessus) ;
* une boîte d'air trop plate (la marge est bonne en X et Y, dérisoire en Z — et
  c'est par le dessus qu'une antenne rayonne) ;
* un via dont la portée a été supposée traversante alors qu'il est enterré.

Les trois sautent aux yeux dès qu'on regarde la pile par le côté. Ce qui est
dessiné est le **modèle normalisé**, celui que le serveur a rendu — pas la
carte. Si un polygone manque là, il manquera dans la simulation. Les ports en
charge y sont plus pâles que celui qui excite : le S₁₁ est celui du vif.

## L'exécution, et pourquoi en sous-processus

Le serveur écrit le fichier XML du solveur, puis lance `openEMS` dessus dans un **processus séparé**.

1. **Ce qui tourne est ce qu'on exporte.**
2. **Un solveur qui plante n'emporte pas le serveur.** openEMS est du C++ :
   une géométrie dégénérée peut le faire tomber par une faute de segmentation,
   qui ne tue que lui — ni le serveur, ni la page, ni le travail en
   cours.
3. **On peut l'arrêter.** Un calcul de trois heures lancé par erreur se tue par
   son PID.

Le suivi se fait par **sondage** et non par flux : la page dit combien de
lignes elle a déjà, le serveur envoie la suite. Fermer l'onglet n'interrompt
pas le calcul, et une veille de l'ordinateur portable ne le perd pas.

## Ce que les résultats disent, et ce qu'ils ne disent pas

Le S₁₁ mesure l'**adaptation**, pas le rayonnement. Une antenne peut afficher
−25 dB et ne rien rayonner : parfaitement adaptée, elle dissipe tout dans le
cuivre et le diélectrique — une charge de 50 ohms très coûteuse. C'est pourquoi
le **rendement**, quand la boîte de champ lointain a tourné, est affiché à côté
du S₁₁ et non dans un onglet où personne n'irait le chercher.

La résonance affichée est le creux sous −10 dB **le plus proche de la fréquence
visée**, pas forcément le plus profond ; sans creux sous −10 dB, c'est le point
le plus bas de la courbe.

La bande à −10 dB porte trois mentions qui la rendent honnête : elle peut être
**coupée** par le bord de la bande simulée, elle peut être en **plusieurs
morceaux** (deux résonances : la largeur est alors celle du morceau où tombe la
résonance), et elle peut **ne pas exister**.

Le **couplage** est affiché à côté du S₁₁ dès qu'il y a deux ports, avec sa
valeur à la résonance et sa pire valeur sur la bande. Sur un balayage, un
tableau donne une ligne par point — résonance, écart à la cible, S₁₁ au creux,
impédance, bande — et cliquer une ligne montre les courbes de ce point-là :
l'impédance et le diagramme d'une cote valent autant que son S₁₁.

**Un panneau vide dit pourquoi il est vide.** Une simulation dont toutes les
grandeurs ressortent indéfinies ne tue plus la suite d'un balayage depuis
longtemps ; elle ne disait pas encore ce qui avait raté, et la seule façon de
l'apprendre était de relire quatre mille lignes de journal. La courbe d'énergie
est pourtant suivie pas à pas — c'est elle qui annonce le temps restant —, et
elle distingue trois cas qui ne se corrigent pas de la même façon :

* l'énergie **montait encore** à la fin : le calcul diverge, et une divergence
  FDTD vient du maillage — une cellule beaucoup plus petite que les autres,
  souvent fabriquée par une géométrie dégénérée. Les décibels du journal ne le
  montrent pas : openEMS les compte sur le maximum atteint, si bien qu'un
  calcul qui explose affiche 0,00 dB d'un bout à l'autre, exactement comme un
  calcul dont l'impulsion entre encore. C'est le nombre devant qui tranche ;
* l'énergie **descendait sans atteindre le seuil** : c'est le garde-fou du
  nombre de pas qui a coupé, et la transformée porte alors sur une descente
  tronquée — ce n'est pas une mesure ;
* l'énergie **est bien descendue** : la convergence n'y est pour rien, et ce
  qui reste est du côté de la mesure — un port qui n'excite rien, une sonde
  hors du cuivre.

Le cas est nommé dans le journal et en tête du panneau de résultats ; sur un
balayage, il est dans l'infobulle de la ligne qui n'a que des tirets.

Exports : `.csv`, `.s1p` (Touchstone) et le fichier XML d'openEMS.

Le **tableau S complet** (bouton « Lancer les N simulations », étape « Le
calcul ») enchaîne une simulation par port, l'excitation déplacée de l'un à
l'autre, et range les colonnes ensemble. Il n'invente rien : chaque colonne
est une simulation ordinaire, vérifiée par le même chemin que les autres, et
la durée est **multipliée par le nombre de ports** — l'annonce le dit avant le
clic. Le tableau ouvre alors un onglet de résultats et l'export `.sNp`.

**Une colonne est une simulation complète, et se clique comme une ligne de
balayage.** Le S₁₁ et les couplages de toutes les colonnes tiennent dans le
tableau ; l'impédance d'entrée, les courbes détaillées et surtout le
**diagramme de rayonnement** appartiennent, eux, à *une* simulation — celle où
tel port émettait. Deux antennes couplées ne rayonnent pas de la même façon
selon celle qu'on alimente : l'autre devient une charge posée à côté, et c'est
même toute la question quand on en pose deux. Cliquer une colonne montre donc
la sienne dans les autres onglets. Les N diagrammes sont calculés de toute
façon — n'en montrer qu'un revenait à jeter les autres.

Deux choses le rendent honnête. D'abord une colonne qui n'a pas abouti laisse
ses cases **vides** et le `.sNp` n'est pas écrit : un lecteur Touchstone lit
une case absente comme un zéro, c'est-à-dire comme une isolation parfaite.
Ensuite l'écart de **réciprocité** est calculé et affiché : une structure
passive vérifie S(i,j) = S(j,i) exactement, les deux moitiés du tableau
sortent de deux simulations indépendantes, et leur écart ne mesure pas
l'antenne mais ce que le calcul a perdu en route. Sur une ligne 50 Ω
traversante de ce dépôt, il vaut 0,04 % — et S₂₂ retombe sur S₁₁ au centième
de décibel près.

Sans tableau complet, le couplage part dans le `.csv` et non dans un `.s2p` :
un fichier à deux ports déclare les **quatre** paramètres, une simulation n'en
rend que deux, et remplir les deux autres de zéros produirait un fichier que
tous les outils liraient sans broncher et dont la moitié serait inventée.

## Banc d'essai

```bash
cargo test
```

Tous les bancs Python d'origine sont devenus des tests Rust, sans solveur :

| Où | Ce qui y est éprouvé |
|---|---|
| `modele/src/essais.rs` | le modèle, contre les **sorties figées du Python d'origine** (`modele/essais/` : 230 documents des bancs, comparés à l'octet), le lecteur de champs `.vtr`, le débit et les fils, les pièces importées |
| `solveur/tests/xml.rs`, `references.rs` | le XML d'openEMS (ce que le banc vérifiait du script généré), la structure et le dépouillement contre les références numpy figées (`solveur/essais/LISEZ-MOI.md`), le lecteur HDF5 |
| `solveur/tests/lancement.rs` | lancement, suivi, arrêt, balayage, tableau S, banc de vitesse, archivage — sur un **faux openEMS** (`solveur/src/bin/faux_openems.rs`) |
| `src/projet/essais.rs` | les projets : les refus d'un nom, absent ≠ nul, le réglage du poste sous verrou, ranger et importer un calcul |
| `tests/banc_serveur.rs`, `banc_github_relai.rs` | le serveur en boîte noire (l'exécutable lancé, puis HTTP) |
| `tests/carte_antenne.rs` | la carte d'essai `test/patch-2450.xml` |

Ce que ces bancs couvraient, section par section : cotes en z, sens des
polygones, maillage, refus attendus, conversion pouces/millimètres, fichier
généré, les deux modèles de pertes, les quatre primitives, les pièces
importées (recollage, corps ouvert refusé, lignes sur les parois, rotation), la conductivité
déclarée d'un conducteur, le poids des enregistrements, les ports multiples et
leurs refus, les points d'un balayage —
croisement compris, où le garde-fou porte sur le produit —, l'assemblage des
colonnes d'un tableau S et le résultat complet que chacune garde, la calibration
de la durée sur le débit du poste, la facture du maillage et la plus petite
cellule (« pincée »), le calcul qui ne rend rien et son diagnostic d'énergie,
le désembedage d'une ligne d'alimentation, le port court-circuité par le cuivre
lui-même, et les refus d'un nom de projet — le seul endroit de l'outil où une chaîne
venue du réseau touche le système de fichiers.

Quatre de ces sections méritent d'être signalées parce qu'elles n'éprouvent pas
du code de ce dépôt au sens ordinaire :

1. **La facture du maillage et la plus petite cellule** (section 17) : vérifie
   que la plus petite cellule annonce le rang de ses deux bords (`obligatoire`,
   `affinage`, `remplissage`), que la pincée correspond au plancher de l'axe, que
   le substrat divisé en trois n'est pas confondu avec une cellule minuscule,
   que le budget en cellules-pas chiffre exactement ce qui partira au solveur, et
   qu'un calcul de plusieurs heures est annoncé en clair avec l'avis préventif
   adéquat.
2. **Le calcul qui ne rend rien** (section 18) : fabrique des journaux d'openEMS
   ligne à ligne — avec son signe détaché, « (- 7.32dB) », qui avait déjà fait
   manquer une lecture — et vérifie que les trois cas se distinguent : une
   divergence numérique (énergie croissante), une descente tronquée par le
   garde-fou $n_\text{max}$, et une descente propre.
3. **Le désembedage d'une ligne** (section 19) : le calcul analytique, qui était
   un bloc de texte du script généré, est aujourd'hui une fonction du dépouillement
   (`solveur/src/depouillement.rs`). Le banc éprouve l'aller-retour sur la ligne, la demi-onde guidée
   qui ramène l'impédance sur elle-même, et vérifie qu'on n'a pas confondu l'εᵣ
   effectif de la ligne avec celui du patch.
4. **Le port court-circuité par le cuivre** (section 20) : simule une pastille
   du net d'antenne recopiée sur le plan de masse sous le port (le cas vu sur
   `P01x274PCB-C.xml`) et vérifie qu'un avis grave bloque le calcul, tout en
   laissant passer une sonde normale ou une pastille fondue dans la masse.

Le **serveur** a son propre banc (`cargo test --test banc_serveur`,
quelques secondes, l'exécutable en boîte noire) : il ne sert que `index.html`, `css/` et `js/` —
ni `.git/`, ni les sources, ni un chemin Windows comme
`/C:%5cWindows%5cwin.ini` — et refuse un en-tête `Host` qui n'est ni une IP, ni
`localhost`, ni le nom du poste (DNS rebinding). Les trois routes qui désignent un
chemin du disque (racine des projets, import d'un calcul, ouverture de
l'explorateur) ne répondent qu'à ce poste.

Le relai **« Enregistrer + GitHub »** a le sien
(`cargo test --test banc_github_relai`) : un faux lanceur note ce qu'il
reçoit, rien n'est poussé, et un autre appareil ne passe qu'avec le jeton du
lanceur. L'appairage et le canal de pilotage sont éprouvés dans la caisse commune
(`cargo test` du dépôt web_suite). La CI (`.github/workflows/ci.yml`) compile,
lance `cargo test` puis les deux bancs JavaScript, sans openEMS.

Le **lecteur de champs** n'a besoin ni
d'openEMS ni d'un dossier de calcul : ses essais relisent des `.vtr` fabriqués, compressés
et non compressés, avec des grilles de tailles volontairement quelconques — c'est
quand la longueur de l'en-tête n'est pas un multiple de trois octets que le
décodage base 64 se décale, et une grille 4 × 4 ne le montrerait jamais. Ils
vérifient ensuite que la tranche extraite d'un volume est bien la bonne dans
les trois directions, que la tranche proposée par défaut est celle qui
**porte le champ** et non celle du milieu (qui, dans une boîte, est de
l'air), que l'inventaire préfère le couple amplitude/phase aux instantanés,
et qu'une clé inventée est refusée plutôt que résolue en chemin.

Les deux derniers blocs sont en JavaScript et tournent sous **node** : le découpage des découpes
(`node test/banc-polygones.js`, cas dégénérés compris) et la logique
de la page (`node test/banc-interface.js`) :
- la classification des nets (GND, PWR, Signal), l'auto-détection, les filtres et les préréglages ;
- la **liste des réglages et l'audit** : un chemin hors liste est refusé, chaque contrôle se lève quand il le doit, et ses corrections restent dans la liste ;
- la mise en cache vectorielle `Path2D` du cuivre, de la grille Yee FDTD et du quadrillage ;
- la fidélité stricte des champs (`antChampsFideles`) neutralisant les valeurs fantômes du navigateur ;
- la génération du rapport Markdown enrichi avec la plus petite cellule ("pincée" bornée) et la charge globale $\text{cellules} \times n_\text{max}$ ;
- la liste des ports, la description d'un balayage, les conversions d'unité, les motifs d'antenne, les gestes du dessin avec leur historique ;
- l'**empilage du mode conception** — chaque modèle d'usine tombe-t-il sur l'épaisseur qu'il annonce, le dessin survit-il à un changement de nombre de couches, le masque arrive-t-il au solveur, un port devenu faux est-il vu — ;
- l'ordre des colonnes d'un fichier Touchstone, et le balayage d'une cote de **motif** — que le dessin revienne en place au bit près, que la carte et le port suivent la cote, qu'un second port survive au point, et que les cotes du motif disparaissent dès que le dessin n'en est plus la copie.

**Ce qui n'est pas rejoué ici : la vraie simulation.** Le banc Python avait une option
`--simuler` qui lançait de vraies simulations FDTD sur le patch d'essai et vérifiait
que la résonance tombe à quelques pour-cent de la formule. Elle demande openEMS, et n'a pas d'équivalent
automatique : le XML écrit par l'outil reste **à éprouver sur un vrai openEMS** (les endroits
sont marqués « à vérifier sur un vrai openEMS » dans `solveur/src/`). Dernier passage du banc
Python, pour mémoire :

```
sonde localisée   résonance 2,3750 GHz   S11 −6,72 dB   Z = 19,7 +12,0j Ω
directivité 6,88 dBi      gain 2,91 dBi      rendement 40,1 %
```

**C'est cette simulation-là qui a trouvé la faute qu'aucune relecture n'aurait
vue** : le dégagement du plan de masse était d'abord posé en cylindre de
hauteur nulle, qui ne perce pas une feuille conductrice. Le script était
lisible, la géométrie avait l'air juste, et le résultat disait
Z = 0,0 + 5,0j Ω — exactement l'impédance d'une ligne de 1,5 mm
court-circuitée à son bout. Le dégagement est depuis un polygone, comme les
découpes de versement l'ont toujours été.

### Les premières antennes de la recherche, toutes d'un coup

`python3 scripts/verif_gabarits.py --candidats` redessine, avec les formules du jour, la première antenne que la recherche propose
sur seize cartes de contrôle (coins, cartes minces ou petites, films souples, de 868 MHz à 5,5 GHz), les simule et dit de combien
chacune s'écarte de sa fréquence : OK sous 3 %, « à recaler » jusqu'à 10 %, « MAL DIMENSIONNÉ » au-delà. Une à deux heures.
**À relancer après tout changement d'une formule de longueur** : les bancs `test/` ne simulent rien et ne voient pas ces écarts.
Il faut Node et Playwright pour redessiner ; sans eux, le script simule les dessins du dépôt et le dit.

### La simulation contre votre propre carte

Une fois la carte fabriquée, mesurez son S11 à l'analyseur de réseau (un NanoVNA suffit jusqu'à sa fréquence maxi), étalonné au bout du
câble, de 0,75 à 1,25 fois la bande, et enregistrez un `.s1p`. À l'étape 8 du mode client, **📏 Comparer à ma mesure** (« Ma mesure… » en
mode expert) le relit et dit si la bande tient, l'écart au calcul, de combien raccourcir ou allonger l'antenne, et, si la longueur ne
suffit pas, le réseau d'adaptation à souder. La courbe mesurée s'ajoute au rapport. L'outil ne retouche pas le dessin lui-même.

### La simulation contre des cartes mesurées par leur fabricant

`python3 scripts/verif_gabarits.py --fabricants` simule cinq cartes de référence de Texas
Instruments et trois de Cypress (FR-4, cuivre tiré des Gerber, ou des cotes pour la DN023) et compare la bande sous
−10 dB à celle que la note d'application publie. Plusieurs heures ; un nom de cas n'en fait qu'un.
Relevé du 26/12/2026, chaque calcul mené à son terme, réglages d'usine, aucun réglage propre à une carte :

Objectifs : fréquence à ±2 % (±3 % au plus), bande à ±25 % (±40 % au plus).

| carte | mesuré, MHz | simulé, MHz | fréquence | bande |
|---|---|---|---|---|
| DN023, F inversé replié 868 MHz | 836–888 | 844–902 | +1,3 % | +9 % |
| DN023, brin raccourci de 8 mm | 884–938 | 866–922 | −1,9 % | +6 % |
| DN007, F inversé 2,4 GHz | 2351–2607 | 2343–2577 | −0,8 % | −9 % |
| AN043, F inversé replié 2,4 GHz | 2386–2479 | 2343–2451 | −1,5 % | +15 % |
| DN034, Yagi 2,4 GHz | 2133–2611 | 2138–2530 | −1,6 % | −18 % |
| DN024, monopôle replié, bande basse | 820–893 | 838–901 | +1,5 % | −13 % |
| DN024, 1,4 GHz (sans usage) | 1377–1427 | 1396–1465 | +2,0 % | +37 % |
| DN024, 1,74 GHz (sans usage) | 1670–1802 | 1724–1838 | +2,6 % | −13 % |
| DN024, bande haute | 2404–2720 | 2448–2684 | +0,2 % | −25 % |
| AN91445, MIFA, masse 43 × 32 mm | 2145–2238 | 2154–2283 | +1,2 % | +39 % |
| AN91445, masse 25 × 16 mm | 2308–2365 | creux à 2319 (−9,3 dB, −11,5 mesurés) | −0,7 % | **sous le seuil** |
| AN91445, masse 20 × 9,5 mm | 2440–2468 | 2298–2352 | **−5,2 %** | **+96 %** |

**Le vernis épargne** des trois cartes du kit DN031 (DN007, AN043, DN024) est simulé : 25 µm d'εᵣ 3,8 sur les
deux faces, valeurs courantes, le kit ne les donne pas ; ses Gerber n'ouvrent que les pastilles. Il manquait, et
c'est lui qui mettait les bandes intermédiaires de la DN024 3,5 % trop haut. Il n'est pas choisi pour arranger : il
abaissait la DN007 de 1,5 % et l'AN043 de 2 %, qui était à −4,1 %. **La maille v5 a corrigé l'essentiel** : AN043 à −1,5 %,
DN007 à −0,8 %, sans aucun réglage propre à ces cartes. Le condensateur de l'AN043 reste simulé au mauvais endroit (voir plus bas).

Les essais ci-dessous (câble, position du port, condensateur, pistes écartées) et les gains datent d'avant la maille v5 :
leurs écarts entre variantes restent bons, leurs valeurs absolues sont à 1 à 3 % près.

**Les cartes Cypress** sont celles de la figure 25 : antenne et épaisseur (1,6 mm) des Gerber de la note,
tailles des masses mesurées sur la photo, à 5 % près. Leur creux mesuré n'atteint que −11 à −15 dB : la
largeur à −10 dB y dépend de presque rien, la profondeur est le meilleur juge (−10,5, −9,2 et −15 dB
simulés pour −10,9, −11,5 et −15). La plus petite reste 5 % trop bas, sans cause trouvée : ni le câble
(2322 MHz avec ou sans ; soudé côté composants sur 3,5 à 5,5 mm, comme sur la photo, 2283 à 2301), ni la maille
(0,7 fois le pas : 2318), ni le cuivre en volume (2364), ni un substrat différent : une carte de 0,8 mm ou une εr de 3,9 la
rapprochent (+3,3 et −3,0 %), mais faussent la grande (+8,8 et +3,7 %). Le cuivre en volume aussi : −3,5 % au lieu de −5,3 sur la
petite, mais +3,1 % au lieu de +1,0 sur la grande (30/12/2026).

**Le câble de mesure rayonne avec la carte, et c'est lui qui fait la bande publiée.** Sans lui, la DN023
n'a que 13 Ω au creux et n'atteint que −4,7 dB (−31 mesurés), et la DN007 n'a que 131 MHz de bande au lieu
de 256 ; avec un câble de 3,6 mm soudé sous le connecteur et qui sort de la simulation, −21,7 dB et
241 MHz. Son orientation compte peu (perpendiculaire ou le long de la carte : −20,9 et −20,3 dB), sa longueur
beaucoup : coupé à 200 mm, il ne faisait presque rien (17 Ω). Étape « Autour », « + Câble de mesure ». **Un produit sur
pile n'a pas ce câble** : sa bande sera celle de la simulation sans câble, plus étroite que la note.

**Le composant d'adaptation a une longueur, et elle compte.** Sur la DN007 et la DN024, le boîtier 0402 est
dessiné en cuivre entre ses deux pastilles et le port est de l'autre côté, sur la ligne : 1,4 nH de plus que
le port posé à la pastille de l'antenne. C'est ce qui manquait à la DN024 (+3,5 % et −83 % de bande sans lui) ;
la DN007 passe de +2,9 à −0,2 % (sans vernis). Sur l'AN043, le condensateur parallèle est du côté de l'antenne, avant ce composant, et
l'outil ne sait pas le poser dans la simulation : le port reste à sa place. Ajouté à la main dans le fichier du
solveur, avec tout le reste dessiné, sans vernis, il donne +1,1 % mais −47 % de bande (creux à −10,4 dB, −26 mesurés) : retenir
±3 % d'incertitude due au réseau d'adaptation.

**Où l'on pose le port compte aussi** (chiffres sans câble, ici et plus bas). Les trois cartes du kit DN031 (DN007, AN043, DN024)
sont alimentées à plat, d'une pastille d'adaptation à la masse du dessus. Un port vertical, à travers 1,5 mm de FR-4, met son inductance entre l'antenne et ce composant :
il donnait −0,5, −3,8 et −1,0 / +4,0 %. Entre les deux ports, la fréquence bouge de 2 à 2,5 % à 2,4 GHz :
c'est l'incertitude à garder en tête quand la puce n'est pas dessinée.

**Le gain**, relevé le 26/12/2026 sur les cartes seules dont TI publie la mesure en chambre anéchoïque.
Objectif : ±1 dB (±2 dB au plus). Les cartes sont simulées **sans câble** : un câble qui sort de la simulation
traverse la surface où l'on relève le champ, et le gain devient faux. Désadaptation comprise des deux côtés.

| carte | gain mesuré | gain simulé | écart | puissance rayonnée |
|---|---|---|---|---|
| DN034, Yagi, 2400 MHz | 7,2 dBi | 7,6 dBi | +0,4 dB | 0,0 dB |
| DN034, 2440 MHz | 7,2 dBi | 7,7 dBi | +0,5 dB | +0,7 dB |
| DN034, 2480 MHz | 7,1 dBi | 7,9 dBi | +0,8 dB | +1,6 dB |
| DN024, 2440 MHz | 3,4 dBi | 3,7 dBi | +0,3 dB | −0,5 dB |
| DN007, 2400 MHz | 6,3 dBi | 3,7 dBi | **−2,6 dB** | −1,0 dB |
| DN007, 2440 MHz | 5,9 dBi | 3,8 dBi | **−2,1 dB** | −0,6 dB |
| DN007, 2480 MHz | 5,8 dBi | 3,8 dBi | −2,0 dB | 0,0 dB |
| DN024, 868 MHz | 4,9 dBi | 1,2 dBi | **−3,7 dB** | −0,6 dB |

La **puissance rayonnée** est l'écart de rendement total : ce que la carte rayonne dans toutes les directions,
sans dépendre de l'une d'elles. Sur la Yagi, les 24 × 13 directions de la mesure suivent la simulation (corrélation
0,97 à 0,99) : le champ lointain est bon. Son
rendement mesuré chute de 85 à 58 % entre 2400 et 2480 MHz pendant que sa directivité monte de 7,9 à 9,5 dBi, comme
une Yagi près de sa coupure haute ; la simulation fait de même 4 % plus haut (9,4 dBi à 2580 MHz) mais n'y perd que
quelques points (79 %). De là les 1,6 dB à 2480 MHz. Les écarts de la DN007 et de la DN024 à 868 MHz viennent
de la **directivité** mesurée, pas de la puissance. Sur la DN007 à 2400 MHz, TI relève même 100,4 % de rendement. À 868 MHz, TI relève 5,1 dBi sur une carte de 95 mm ; un dipôle demi-onde, de 170 mm, n'en fait
que 2,1, et une carte de cette taille ne dépasse pas 4,5 dBi sans superdirectivité (limite de Harrington) : le script marque désormais une telle mesure
« SUSPECTE ». Et dans une même direction (le pôle, où seul l'azimut du support tourne), ses relevés vont de 0,2 à 4,0 dBi :
le montage rayonne ou masque. Un câble de 300 mm dans l'axe, gardé tout entier dans la simulation, fait passer la directivité de
2,0 à 4,9 dBi ; mais le diagramme n'est pas celui de TI, dont le câblage n'est pas décrit : cause probable, pas
prouvée. Sur la DN007 un câble perpendiculaire ne rattrape rien (3,6 dBi). Mais là aussi les relevés d'une même direction se
contredisent, de −0,8 à 3,9 dBi à 2400 MHz, et TI donne 3,3 dBi au plus pour la même antenne sur une autre carte (SWRU120) :
la simulation dit 3,8. Le vernis n'y change rien (0,1 dB). Sur une si petite
carte, le montage de mesure compte autant que l'antenne.

`--fabricants` refait ces relevés, un calcul de plus par carte. **Un défaut corrigé au passage** : l'outil ne cherchait
le maximum que dans les deux plans affichés (φ = 0 et 90°). Un lobe entre les deux était manqué : 0,8 dB de moins sur la DN007,
1,5 dB sur une autre carte. Il le cherche désormais tout autour, tous les 15°.

### Autres fréquences, autres matériaux, objets proches : des antennes publiées

`--fabricants` rejoue aussi douze antennes d'articles en accès libre, mesurées par leurs auteurs et simulées par
eux sous HFSS ou CST. Mêmes règles : cotes de l'article, réglages d'usine. Relevé du 26/12/2026, creux du S₁₁ :

| antenne | cas | mesuré, MHz | HFSS ou CST | simulé ici | écart à la mesure |
|---|---|---|---|---|---|
| patch, Taconic RF-35 0,76 mm | `rf35` | 2528 | 2500 | 2506 | −0,9 % |
| le même sous une plaque de plastique (RF-301, 1,5 mm) | `rf35-plaque` | 2475 | 2444 | 2450 | −1,0 % |
| patch à résonateur fendu, RF-35 | `rf35-fente` | 2509 | 2500 | 2507 | −0,1 % |
| le même sous la plaque | `rf35-fente-plaque` | 2301 | 2294 | 2273 | −1,2 % |
| patch, céramique AlN (εᵣ 8,8) | `aln` | 2202 | | 2185 | −0,8 % |
| patch à fentes, FR-4 | `deux-bandes` | 2460 et 5835 | 2445 et 5810 | 2484 et 5859 | +1,0 et +0,4 % |
| le même posé sur la main | `deux-bandes-main` | 2490 et 5830 | 2455 et 5855 | 2495 et 5870 | +0,2 et +0,7 % |
| monopôle à méandres debout, 433 MHz | `lora-433` | 422 | 433 | 416 | −1,5 % |
| antenne souple 15 × 20 mm, RT5880 0,25 mm | `souple-15mm` | 2435 et 3510 | | 2362 et 3412 | −3,0 et −2,8 % |

Seule la fréquence est comparée : les deux patchs à résonateur fendu ne s'adaptent ici qu'à −5,4 et −5,9 dB, et l'antenne
sur la main à −11 dB à 2,5 GHz.

Sources : PMC6864795 (RF-35), PMC6190435 (AlN), PMC8659880 (deux bandes), PMC9657470 (433 MHz), PMC10609033 (souple),
PMC7249118 (souple coplanaire), PMC7085602 (ultra-large bande).

**Un second solveur dit la même chose que l'outil.** Quand l'écart à la mesure restait inexpliqué, le même dessin a été calculé par
éléments finis (EMerge, la famille de méthode de HFSS). Relevé du 26/12/2026 :

| antenne | mesuré | éléments finis | cet outil |
|---|---|---|---|
| Cypress, masse 20 × 9,5 mm | 2450 | 2355 | 2325 |
| Cypress, masse 43 × 32 mm | 2191 | 2243 | 2217 |
| 21 × 13,5 mm sur RT5880 (PMC10101467) | 2440 | 2332 | 2320 |
| souple 15 × 20 mm | 2435 et 3510 | 2384 et 3491 | 2362 et 3412 |
| souple coplanaire 32 × 52 mm, creux | 4450, 5350, 7250 | 5000, 6600, 7330 | 4196, 4833, 6484, 7121 |
| ultra-large bande 29 × 24 mm, creux | 3350, 6850, 9500, 10240, 11000 | 4050, 7600, 9420, 10950, 11500 | 3950, 6475, 7650, 9500, 10900, 11450 |

**Une très petite carte (moins de 25 mm) sort 3 à 5 % sous la mesure** dans les deux solveurs, à 1 ou 2 % l'un de l'autre : l'écart vient de ce que
l'article ne dit pas (cotes lues sur une photo, câble, connecteur), pas du calcul. À cette taille, le câble et le connecteur sont une
partie de l'antenne. La recherche a donc **deux méthodes** : une carte de 25 mm et plus garde le calcul tel quel ; en dessous, les fréquences
calculées sont relevées de 4 % (`rechPetiteK`, progressif de 25 à 21 mm), ce qui met les trois cartes mesurées à 1,3 % près. Le résultat et le
rapport le disent, et conseillent un prototype. Une simulation lancée à la main, hors de la recherche, n'est pas corrigée.

**L'ultra-large bande** (`uwb-29mm`, 2 à 12 GHz) : les deux solveurs suivent la même impédance, à 0,2 nH près et le S₁₁ à 5 dB près au plus profond. La
mesure, elle, reste sous −10 dB de 3,05 à 11,5 GHz là où les deux calculs remontent à −7 ou −8 dB vers 5 et 8,5 GHz. Le
connecteur, que l'article ne décrit pas, pèse très lourd : sans lui la courbe change du tout au tout. À retenir : le calcul est
juste, mais **dessinez le connecteur**, et gardez 2 à 3 dB de marge.

Une seconde antenne ultra-large bande (PMC8461357, non rejouée par `--fabricants`) sort moins bien : premier creux à 2284 MHz pour 2400 mesurés
(−5 %), puis sous −10 dB de 3,2 à 6,6 GHz et de 9,8 à 11,0 GHz pour 3,4 à 11,8 mesurés, l'article notant lui aussi une
remontée entre 7 et 8 GHz. **L'ultra-large bande n'est donc pas validée contre une mesure**, seulement contre un second calcul.

**L'antenne souple large bande** (`souple-cpw`) : mesurée sous −10 dB de 4,1 à 8,0 GHz, simulée de 3,9 à 5,3 puis de 6,1 à 8,0 GHz, avec
une remontée à −7 dB au milieu (−8 dB par éléments finis, −10 dB mesurés).

**Contre un corps, sans plan de masse : pas encore validé.** La même antenne posée sur la main (`souple-cpw-main`) reste large bande, comme la
mesure (simulée sous −10 dB de 3 à 7,4 GHz), mais ses creux ne tombent pas au même endroit : 3,8 et 5,3 GHz pour 4,4, 5,1
et 7,2 mesurés. L'épaisseur des tissus et la distance à la peau ne sont pas données. Le patch posé sur la main, lui, a un plan de
masse entre lui et la peau : c'est le cas facile. Aucune mesure publiée avec ses cotes n'a été trouvée pour une **batterie**.

Pistes écartées (AN043 sauf mention, port vertical) : la platine de 120 × 120 mm sous la carte, vue comme
un plan (−5,6 % ; +9,1 % sur la DN024), la tolérance du condensateur (12 MHz au plus), la maille
(0,7 fois le pas : −4,2 %), une εr 10 % plus basse (+1,1 % seulement). Le calcul des méandres n'est pas en
cause : dans l'air, un dipôle à méandres résonne à 2202 MHz et 2177 par NEC2 (méthode des moments,
±1 % selon le rayon équivalent), un dipôle droit à 2598 et 2629.

## Limites connues

* **Le port à via isolé et le port coplanaire n'ont pas encore été recoupés sur
  un vrai openEMS** : leur géométrie est vérifiée dans le fichier généré, pas
  leur S₁₁. L'impédance affichée d'une ligne coplanaire vient de formules quasi
  statiques, cuivre sans épaisseur. La source du via est toujours du côté +X.

* **Une pièce importée est vue en marches d'escalier.** La grille FDTD est
  cartésienne : une paroi plane alignée sur un axe tombe juste (elle porte ses
  lignes), un congé ou une paroi inclinée est rendu par les cellules qui
  l'approchent. Le métal y est un conducteur parfait, et un plastique ne
  remplace jamais la carte là où ils se recouvrent. Le budget est de 400 000
  triangles simulés : au-delà, marquez « ignoré » ce qui ne compte pas (vis
  loin de l'antenne, composants).

* **Une simulation rend une colonne du tableau S**, pas le tableau. Deux ports
  donnent S₁₁ et S₂₁ ; S₂₂ et S₁₂ demandent une seconde simulation,
  l'excitation déplacée. Ce n'est pas un manque de l'outil mais la définition
  d'un paramètre S — « ce qui sort de j quand SEUL i excite ». Le bouton
  « tableau S complet » enchaîne ces simulations et assemble les colonnes ;
  ce qui reste vrai, c'est le **prix** : la durée est multipliée par le nombre
  de ports.
* **Le balayage n'optimise pas.** Une liste de valeurs, une simulation par
  valeur, une famille de courbes. Il n'y a ni gradient, ni critère d'arrêt, ni
  recherche : c'est la lecture qui décide, et c'est voulu. Deux cotes se
  **croisent** quand elles ne se lisent pas l'une sans l'autre — la longueur
  d'un patch pose la résonance, son encastrement pose l'adaptation — et le
  résultat se lit en tableau à deux entrées. Le prix est alors un **produit** :
  six valeurs croisées avec six font trente-six simulations, et le garde-fou
  des quarante points porte sur ce produit.
* **Les polygones de cuivre se chevauchent.** Un trait coudé devient un
  rectangle par segment plus un octogone à chaque sommet. Calculer leur union
  exacte serait un travail considérable pour un gain nul : CSXCAD superpose des
  primitives de même matériau sans que cela change le maillage ni le champ.
* **Un via dont la portée n'est pas déclarée est modélisé traversant**, et
  l'assistant le compte et le dit. « Vide » ne veut pas dire « traversant ».
* **Les traits de largeur nulle sont ignorés** et comptés à part.
* **La durée annoncée reste un ordre de grandeur**, mais elle n'est plus
  supposée : openEMS écrit sa vitesse à chaque ligne d'avancement, et le
  serveur retient la **médiane des cinq derniers calculs** de ce poste — d'une
  session à l'autre, dans les réglages de l'utilisateur. Tant qu'aucun calcul
  n'a fini, l'annonce repart de 25 millions de cellules-pas par seconde et
  l'infobulle dit lequel des deux on lit. Elle reste un ordre de grandeur parce
  que le maillage suivant n'a pas la même empreinte mémoire : un petit modèle
  qui tient dans le cache va plus vite par cellule qu'un gros. Sur un balayage,
  elle est multipliée par le nombre de points — c'est là qu'elle compte le
  plus, parce que c'est là qu'on lance une nuit de calcul sans la voir venir.
* **Un polygone plus fin que la maille disparaît**, et openEMS ne le dit
  qu'une fois, au milieu de son démarrage. L'assistant les compte et le
  signale — si l'un d'eux est la pastille du port, le port n'excite plus rien.
* **Une antenne filaire est simulée sur les arêtes de la grille**, sans
  rayon : c'est une courbe (`Curve`), comme dans l'exemple d'hélice d'openEMS.
  Le rayon faisait pire que rien — la grille y ajoutait des ailettes autour de
  l'axe, et un brin de 24,5 mm résonnait à 2,46 GHz au lieu de 2,89. Le
  diamètre saisi ne règle donc que le maillage autour du fil ; un brin incliné
  ou une spire sont des marches d'escalier. Les longueurs des motifs sont
  **mesurées** (openEMS, 19/11/2026, FR-4 1,6 mm). Le brin à 0,98 quart
  d'onde tient ±4,4 % sur huit cas, de 433 MHz à 5,8 GHz, couché ou vertical.
  L'hélice suit pied + 6,8 mm + N·2,6·(D − 0,8 mm), la spire comptant 8 % de
  moins par octave sous 1,4 GHz, et 0,84 seulement quand il n'y en a qu'une :
  ±3,5 % sur dix-sept cas (D de 2 à 8 mm, 1,2 à 6 GHz). Au-delà de 4,7 GHz le
  diamètre par défaut descend sous 3 mm ; les valeurs par défaut tombent à
  2,1 % au plus de 433 MHz à 5,8 GHz. Elle s'adapte mal par nature (5 à 20 Ω au pied) : prévoir un
  circuit d'accord. Sans carte (plaque de 60 × 60 mm sur 3 mm d'air), brin
  −1,1 %, hélice +0,9 %. La masse compte : plafonnée à 80 mm à 433 MHz, tout
  sortait 15 % trop haut. Sur un autre stratifié, ou hors de ces bornes, ce
  sont des extrapolations. Un brin rabattu sur la masse (180°) ne s'adapte pas
  (−0,6 dB).
* **Une antenne 3D importée n'est vérifiée que si elle est déclarée.** Le
  garde-fou de contact ne vise que les corps nommés « ANTENNE … » — ce que
  fait l'export « pour WEB_ANTENNA » de WEB_3D. Une pièce métal d'une autre
  origine, posée à 1 mm au-dessus de sa pastille, part au calcul sans un mot
  et ne rend aucune résonance : renommez son corps dans l'outil de mécanique.
* **Les motifs d'antenne sont analytiques**, pas optimisés : 2 à 5 % d'écart
  sur la résonance, davantage sur substrat épais ou εᵣ élevé. C'est un point
  de départ que la simulation corrige, jamais un résultat — et c'est
  exactement ce que le balayage sert à rattraper.
* **L'encastrement du patch n'est vérifié que sur quatre stratifiés.** La résistance de bord
  est celle de la cavité avec ses trois pertes (diélectrique, cuivre, rayonnement :
  `patchRbord`, js/22-antennes.js), à 20 % près sur huit cas simulés le 26/12/2026 : FR-4 de
  433 MHz à 5,8 GHz, FR-4 haute fréquence, RO4003C 1,524 mm, RO4350B 0,762 mm. Le gabarit
  s'adapte à −14 dB à 433 MHz et à −18 dB ou mieux ailleurs, 1,5 % d'écart de fréquence au
  plus. Sur un autre stratifié, l'aide de la cote dit de balayer `y₀`.
* **Un méandre serré est dimensionné par une mesure, pas par une théorie** : ses
  dents comptent pour un cinquième à un quart de leur longueur, le bras d'après la place de
  l'alimentation (`conMifaElec`), et la charge du substrat suit une loi ajustée sur openEMS
  (`conMifaQuart`, js/22-antennes.js), du 433 MHz au 5,5 GHz sur du FR-4, vérifiée à 2,45 GHz sur Rogers et polyimide. Sur un autre stratifié, c'est une hypothèse : simulez,
  puis retouchez `kd`.
* **La résonance annoncée par une fiche de motif n'est pas une mesure** : elle
  sort de la même formule que les cotes, relue à l'envers. Elle dit dans quel
  sens une cote retouchée déplace l'antenne, pas où l'antenne résonne.
* **Un découpage de polygones peut échouer** sur une géométrie que la
  perturbation ne suffit pas à désambiguïser. La découpe est alors comptée et
  signalée, jamais approchée. Une découpe efface par ailleurs **tout** le métal
  de sa couche à cet endroit, y compris une piste qui passerait dessous.
* **Le mode conception dessine en millimètres**, quelle que soit l'unité
  d'affichage : mm, pouces et mils changent l'écriture des cotes, pas le
  document produit. Les fichiers en pouces, eux, restent en pouces.
* **Un projet s'enregistre à la main**, il ne s'enregistre pas tout seul. Le
  bouton dit quand la dernière écriture a eu lieu et signale les modifications
  qui ne le sont pas, et fermer l'onglet dessus fait apparaître le garde-fou
  du navigateur ; il n'y a pas d'enregistrement automatique, parce qu'écrire
  par-dessus le travail d'hier sans qu'on l'ait demandé est pire que de
  laisser choisir.
* **Un projet n'a pas d'historique** : le dernier enregistrement remplace le
  précédent. Pour garder une variante, enregistrez-la sous un autre nom — ce
  que le champ du panneau fait en une frappe.
* **Le cuivre désigné à la main est rangé par son rang dans le document de la
  carte**, et non par un identifiant : un fichier IPC-2581 n'en donne pas pour
  une piste. C'est fidèle parce que la carte est enregistrée *avec* le projet
  et rouverte telle quelle ; remplacer `carte.json` à la main par un autre
  fichier ferait désigner autre chose, en silence.
* **L'audit ne vérifie pas la physique**, il vérifie des **réglages**. Ses
  règles locales attrapent ce qui est incohérent — une cible hors bande, un
  garde-fou qui coupera trop tôt, trois cellules en travers d'une ligne — et
  elles se taisent sur une antenne parfaitement réglée qui ne rayonnera jamais
  dans la bonne direction. « Rien à redire » veut dire « rien ne m'alerte »,
  pas « c'est bon ».
* **Un modèle de langage se trompe, et il se trompe avec aplomb.** Ce qu'il
  fait passe par les champs bornés de l'assistant, au clic, mais
  aucune borne ne rattrape un raisonnement faux : la valeur sera dans les
  limites, et elle pourra être la mauvaise. Ce qu'il dit se relit, et se
  vérifie par une simulation — c'est-à-dire par l'outil, pas par lui.
* **Les calques hors simulation dans les exports IPC-2581** : les exports CAO
  industriels portent souvent des dizaines de calques documentaires (sérigraphie,
  masque de soudure, pâte, zones de composants, keepouts, cotations). Le parseur les
  filtre désormais automatiquement via `layerFunction` (`CONDUCTOR`, `SIGNAL`,
  `PLANE`, `POWER`, `GROUND`, `MIXED`, et les perçages `DRILL`) pour éviter qu'une
  zone de composant ou un contour mécanique ne se transforme en plan de cuivre.
  Un calque sans fonction déclarée reste conservé par précaution — un cuivre perdu
  coûtant plus cher qu'un calque de trop.
* **Retirer la masse cachée n'est pas sans perte.** Le cuivre de masse caché
  derrière le plan de référence est retiré par défaut (voir « Le nettoyage
  géométrique transparent et la masse cachée »). Les trous du plan — les
  dégagements des vias traversants — laissent pourtant fuir un peu de champ
  vers ce qui est retiré. L'écart est petit, pas nul : la case « Garder toute
  la masse » sert à le vérifier.
* **Un port court-circuité ne se voit que si la masse est connue.** Le contrôle
  (voir « Le port court-circuité par le cuivre lui-même ») lit le cuivre sous
  le milieu du port et distingue l'antenne de la masse par le net marqué
  masse. Sur un fichier sans connectivité, tout le cuivre est du même côté :
  la question n'a pas de réponse, et l'outil se tait.

## Installation d'openEMS

L'outil n'a besoin de rien d'autre que son exécutable (voir « Prérequis & Démarrage rapide »).
Les **simulations** demandent openEMS, c'est-à-dire **deux exécutables** : `openEMS` (le solveur
FDTD) et `nf2ff` (le champ lointain), avec leurs bibliothèques. Aucun Python : ni liaisons
`CSXCAD`/`openEMS`, ni numpy, ni h5py, ni environnement virtuel.

| Poste | L'outil | Les simulations |
|---|---|---|
| Raspberry Pi, Linux | `git clone https://github.com/pilou33620/WEB_ANTENNA.git`, puis `./demarrer_WEB_ANTENNA.sh` | installer openEMS de sorte que `openEMS` et `nf2ff` soient dans le `PATH` (paquet de la distribution, ou compilation d'[openEMS-project](https://github.com/thliebig/openEMS-project)), ou les poser dans `openEMS/` à la racine du dépôt. Sans eux, « Lancer » reste éteint et le reste marche |
| macOS | le même `git clone`, puis `./demarrer_WEB_ANTENNA.sh` | Apple Silicon : rien à faire, le script de démarrage installe openEMS. Mac Intel : le compiler, une fois (ci-dessous) |
| Windows | le même `git clone`, puis double-clic sur `demarrer_WEB_ANTENNA.cmd` | rien à faire, le script de démarrage installe openEMS. À la main : l'archive binaire dans `openEMS/` (ci-dessous), ou le bouton « Installer openEMS » de WEB·SUITE |

Par WEB·SUITE (`scripts/installer.sh`, `scripts\installer.cmd`), l'outil se télécharge avec les autres et écoute sur le port 8732.

### macOS

**Sur Apple Silicon, il n'y a rien à compiler** : `demarrer_WEB_ANTENNA.sh` télécharge l'openEMS
compilé par GitHub, moteur rapide compris, et le met dans `openEMS/` (voir « Le moteur rapide »
ci-dessous). Ni Homebrew ni outils d'Apple.

Compiler reste utile sur un Mac Intel, ou si l'openEMS publié ne démarre pas sur ce macOS. Il faut
alors les outils d'Apple (`xcode-select --install`) et [Homebrew](https://brew.sh), puis, depuis le
dossier de WEB_ANTENNA :

```bash
./scripts/openems_mac.sh installer      # 10 à 30 minutes
./scripts/openems_mac.sh nettoyer       # ensuite : retire ce qui n'a servi qu'à compiler
```

`installer` ajoute par Homebrew ce qui manque (`cmake`, `boost`, `hdf5`, et un `bash` récent — celui
de macOS, le 3.2, ne sait pas lancer le script de compilation d'openEMS), télécharge les sources dans
`~/openEMS-Project`, installe openEMS dans `~/opt/openEMS`, et pose deux raccourcis dans `openEMS/` à
la racine de l'outil. Ce dossier est celui que le serveur regarde en premier : openEMS est donc
trouvé même quand l'outil est lancé hors du Terminal (par WEB·SUITE), là où le `PATH` de Homebrew
n'est pas toujours connu.

`nettoyer` propose de supprimer les sources, le `bash` de Homebrew et les téléchargements, une
question par suppression. Il **garde** `~/opt/openEMS` et les bibliothèques dont openEMS a besoin
pour tourner (`boost`, `hdf5` et leurs dépendances), et les liste. `desinstaller` retire tout,
openEMS compris. Un paquet qui était déjà sur le poste avant `installer`, ou dont un autre paquet
se sert, n'est pas proposé à la suppression.

À la main, c'est la même chose :

```bash
brew install cmake boost hdf5 bash
git clone --recursive https://github.com/thliebig/openEMS-Project.git ~/openEMS-Project
cd ~/openEMS-Project
/opt/homebrew/bin/bash ./update_openEMS.sh ~/opt/openEMS --disable-GUI
mkdir -p <WEB_ANTENNA>/openEMS
ln -sf ~/opt/openEMS/bin/openEMS ~/opt/openEMS/bin/nf2ff <WEB_ANTENNA>/openEMS/
```

Essayé sur un Mac mini Apple Silicon en décembre 2026 (Boost 1.92, HDF5 2.3) pour la compilation ;
le script, lui, n'a tourné que sur un Homebrew simulé.

#### Publier la version Mac sans GitHub

GitHub n'a pas toujours de machine macOS libre : la version Mac de la publication « binaires » reste
alors à un commit plus ancien. Un Mac Apple Silicon avec `cargo` peut faire ce travail à sa place :

```bash
.github/publier_binaires_mac.sh            # compile, emballe, essaye ; n'envoie rien
.github/publier_binaires_mac.sh publier    # puis envoie (il faut gh, connecté au dépôt)
```

### Windows : l'archive binaire dans `openEMS/`, à la main

1. **Télécharger l'archive binaire openEMS pour Windows (64-bit)** :
   - sur le site officiel : [openems.de/download](https://www.openems.de/download/)
   - ou depuis les publications GitHub du projet : [openEMS-project Releases](https://github.com/thliebig/openEMS-project/releases) (ex. `openEMS_v0.0.36.zip`)
2. **Extraire l'archive** dans un dossier nommé `openEMS/` placé **directement à la racine du dépôt** (à côté de `index.html`).
3. **Vérifier l'arborescence** : le dossier `openEMS/` doit contenir directement :
   ```
   openEMS/
   ├── openEMS.exe
   ├── nf2ff.exe
   ├── openEMS.dll, CSXCAD.dll, …   les bibliothèques des deux exécutables
   └── ...
   ```
   L'outil d'extraction de Windows crée souvent un sous-dossier de même nom : il ne faut pas
   `openEMS/openEMS/...`. Le sous-dossier `python/` de l'archive (les roues) ne sert plus.

Aucune modification du `PATH` n'est nécessaire : le serveur lance ces exécutables avec leur
dossier en tête des chemins de recherche des bibliothèques.

### Le moteur rapide (expérimental)

Les versions de développement d'openEMS (après la 0.37.0) ont un moteur `--engine=cpu`, plusieurs fois
plus rapide. L'outil le reconnaît au démarrage : la case « Moteur rapide d'openEMS », sous les fils de
calcul, devient cochable. Elle est décochée par défaut et reste grisée avec un openEMS qui ne l'a pas.

**Sur Mac Apple Silicon, l'outil l'installe tout seul** à chaque démarrage par `demarrer_WEB_ANTENNA`.
**Sous Windows, c'est à la demande** : fermer l'outil et double-cliquer sur `scripts\openems_windows.cmd`
(sur un poste d'entreprise, avec l'accord du service informatique : sa sécurité peut prendre ce
téléchargement pour une attaque). Dans les deux cas, le script compare `openEMS/version.txt` à `scripts/openems_version.txt`, annonce la
mise à jour, télécharge l'openEMS compilé par GitHub (publication « openems »,
`.github/workflows/openems.yml`), vérifie qu'il démarre et le met dans `openEMS/`. Hors ligne ou en cas
d'échec, celui du poste reste en place. L'ancien est gardé dans `openEMS-ancien-1/` ; pour y revenir,
supprimer `openEMS/`, renommer l'ancien et y créer un fichier vide `garder.txt`.

**Précision** : à version égale, le moteur rapide rend les tensions et les courants de l'ancien à
10⁻⁷ près (GitHub le vérifie à chaque compilation). C'est changer de *version* d'openEMS qui déplace un
peu un S11, jusqu'à 1,1 dB sur une antenne de la fabrique : −12,6 dB avec la 0.0.36, −11,5 avec la
nouvelle. Au maillage deux fois plus fin les deux se rejoignent (−11,0 et −11,1) : sur ce cas, la
nouvelle est la plus proche.

### Vérifier

Au démarrage, le terminal doit dire :

```
  Solveur openEMS   pret
                    via …/openEMS/openEMS.exe
```

Sinon il dit pourquoi (« l'executable « openEMS » est introuvable », ou la fin de ce que
l'exécutable a répondu) et rappelle où le poser.

### Pièges rencontrés sur Windows (et contournés dans le code)

Deux pièges sur le réseau (voir « Le port » plus haut), et un sur le solveur :

* **Unités du champ lointain :** le centre de phase de `nf2ff` est en **mètres**, pas dans l'unité de dessin. Un centre donné en millimètres place le point de phase à des dizaines de mètres et la directivité ressort `nan`, sans la moindre erreur explicite.

## Origine

L'habillage — thème « dashboard nocturne », panneaux détachables — et la
lecture de carte IPC-2581 (`js/01` à `js/05`, et le lecteur devenu la caisse `ipc2581`) viennent
de **WEB_CAO** (<https://github.com/pilou33620/WEB_CAO>), sous licence MIT.
`js/06-ouverture.js` en est dérivé, réécrit pour ne plus dépendre des services
propres à ce dépôt-là (profils d'utilisateur, dossiers de projet, reprise de
session d'un outil à l'autre) : ici il n'y a qu'un outil.

La **liste des réglages et l'audit** (`js/31-cartes-antenna.js`) viennent de
l'ancien assistant IA, repris de WEB_CAO puis retiré quand Claude, par le MCP de
web_suite, l'a remplacé.
