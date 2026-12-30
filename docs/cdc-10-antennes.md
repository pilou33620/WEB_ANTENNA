# Cahier des charges — 10 cartes antennes sur un seul PCB

Ce document exprime le **besoin du client**. Il dit ce que chaque carte doit faire, dans quelle
place et avec quelles performances. Les cotes des antennes, la largeur des lignes et la valeur des
composants sont à la charge du concepteur.

## 1. Le besoin

Je veux un jeu de 10 petites cartes antennes, toutes différentes : type, fonction et fréquence.
Elles servent à équiper et à comparer des modules radio, branchés par un câble coaxial U.FL.

- Les 10 cartes sont fabriquées **ensemble, sur un seul PCB** (un panneau), puis séparées à la main.
- Une fois séparée, chaque carte fonctionne **seule** : antenne, ligne d'alimentation et connecteur
  U.FL sont tous sur la carte.
- Les cartes sont passives : pas de pile, pas d'alimentation continue, pas de circuit actif.

## 2. Les 10 cartes

| N° | Type d'antenne | Fonction | Bande à tenir | Taille maxi (mm) |
|---|---|---|---|---|
| C01 | Boucle NFC en spirale | Lecture de badges et de cartes sans contact | 13,56 MHz | 40 × 30 |
| C02 | Boucle magnétique accordée | Télécommande, capteur domotique | 433,05 – 434,79 MHz | 35 × 25 |
| C03 | Hélice imprimée (deux faces reliées par vias) | Capteur longue portée LoRa / Sigfox | 863 – 870 MHz | 60 × 25 |
| C04 | Patch à polarisation circulaire | Réception GPS L1 / Galileo E1 | 1573,4 – 1577,5 MHz | 60 × 60 |
| C05 | F inversé à méandres (MIFA) | Bluetooth LE, objet connecté | 2400 – 2483,5 MHz | 35 × 20 |
| C06 | Dipôle imprimé avec symétriseur | Modem LTE bande 7 | 2500 – 2690 MHz | 60 × 30 |
| C07 | Monopôle imprimé | Modem 5G bande n78 | 3300 – 3800 MHz | 40 × 30 |
| C08 | Fente dans le plan de masse | WiFi 5 GHz | 5150 – 5850 MHz | 30 × 30 |
| C09 | Patch rectangulaire | Liaison directive 5,8 GHz (vidéo, point à point) | 5725 – 5875 MHz | 35 × 30 |
| C10 | Disque large bande | Localisation UWB, bande basse | 3100 – 4800 MHz | 45 × 35 |

La taille maxi comprend tout : antenne, masse, ligne, connecteur et composants. Plus petit est
bienvenu si les performances sont tenues.

## 3. Le PCB commun

| Besoin | Valeur |
|---|---|
| Taille maxi du panneau, bords compris | 165 × 140 mm |
| Contenu | les 10 cartes, une fois chacune |
| Séparation | à la main, sans outil spécial (rainure en V ou languettes perforées) |
| Bords techniques | 5 mm, avec 3 mires et 4 trous d'outillage |
| Espace entre cartes | 2 mm minimum si languettes perforées |

- Aucune languette ni perforation au droit de la partie rayonnante d'une antenne.
- Aucun cuivre ne relie deux cartes entre elles.
- Les performances s'entendent **carte séparée du panneau**.

## 4. Empilage (stack-up) complet

Le même pour les 10 cartes : FR-4, 2 couches, 1,6 mm fini.

| Ordre | Couche | Matière | Épaisseur | εr | tan δ |
|---|---|---|---|---|---|
| 1 | Sérigraphie dessus | encre blanche | hors épaisseur | – | – |
| 2 | Vernis épargne dessus | vernis vert | 0,020 mm | 3,8 | 0,025 |
| 3 | **Cuivre dessus (L1)** : signal, antenne | cuivre 1 oz | 0,035 mm | – | – |
| 4 | **Isolant** | FR-4, Tg ≥ 150 °C | 1,490 mm | 4,3 | 0,020 |
| 5 | **Cuivre dessous (L2)** : masse, antenne | cuivre 1 oz | 0,035 mm | – | – |
| 6 | Vernis épargne dessous | vernis vert | 0,020 mm | 3,8 | 0,025 |
| 7 | Sérigraphie dessous | encre blanche | hors épaisseur | – | – |
| | **Total** | | **1,600 mm ± 10 %** | | |

- εr et tan δ sont des valeurs de départ : le concepteur les remplace par celles du fabricant retenu.
- Finition : ENIG (nickel-or), sans plomb. Les antennes restent sous vernis.
- Vias traversants uniquement : ni borgnes, ni enterrés.
- Fabrication standard : pistes et isolements ≥ 0,15 mm, perçages ≥ 0,3 mm.

## 5. Ligne d'alimentation et connecteur U.FL

Ces besoins valent pour **chacune** des 10 cartes.

**Ligne d'alimentation (signal radio)**
- Impédance 50 Ω ± 10 %, du connecteur jusqu'à l'adaptation.
- La plus courte possible, sans angle vif, avec une masse continue sous la ligne ou de chaque côté.
- La ligne ne doit pas participer au rayonnement ni fausser la mesure.

**Adaptation**
- Emplacement pour 3 composants 0402 en « π » entre la ligne et l'antenne.
- Livré monté : une liaison 0 Ω si l'antenne est adaptée seule, sinon les valeurs nécessaires.
- C01 et C02 : les condensateurs d'accord et d'adaptation sont obligatoires et inclus.

**Connecteur**
- Un seul par carte : embase U.FL CMS 50 Ω, type Hirose U.FL-R-SMT-1(10) ou équivalent, donnée
  pour 0 – 6 GHz. Toutes les bandes demandées sont en dessous de 6 GHz.
- Près d'un bord, loin de la partie rayonnante, avec la place de clipser et de retirer la fiche.
- Pastilles de masse reliées au plus court à la masse de la carte. Pour C06, à celle du symétriseur.

## 6. Performances demandées

Mesurées à l'embase U.FL, carte seule, en espace libre, sur **toute** la bande du § 2.

| N° | S11 maxi | Gain réalisé mini (au maximum) | Rendement mini | Rayonnement et exigence propre |
|---|---|---|---|---|
| C01 | −10 dB à 13,56 MHz | sans objet | sans objet | Champ proche. Lecture d'un badge format carte à 20 mm au moins, facteur Q ≤ 30 |
| C02 | −6 dB | −15 dBi | sans objet | Peu sensible à la main. Accord réglable par un condensateur |
| C03 | −10 dB | −5 dBi | 25 % | Le plus omnidirectionnel possible |
| C04 | −10 dB | 0 dBic au zénith | 25 % | Circulaire **droite** (RHCP), rapport axial ≤ 3 dB au zénith |
| C05 | −10 dB | 0 dBi | 50 % | Omnidirectionnel, polarisation indifférente |
| C06 | −10 dB | 1 dBi | 60 % | Diagramme en huit, polarisation linéaire, câble sans influence visible |
| C07 | −10 dB | 1 dBi | 60 % | Omnidirectionnel autour du brin |
| C08 | −10 dB | 1 dBi | 50 % | Rayonne des deux côtés de la carte |
| C09 | −10 dB | 3 dBi | 40 % | Directif, rapport avant/arrière ≥ 10 dB |
| C10 | −10 dB | 0 dBi | 60 % | Omnidirectionnel, variation du temps de groupe ≤ 1 ns |

Le FR-4 est imposé pour le coût. Les valeurs de gain et de rendement en tiennent compte.

## 7. Usage et environnement

- Laboratoire et prototypes, en intérieur, de −20 à +70 °C.
- Puissance maxi appliquée : 1 W pour C01, 100 mW pour les autres. C04 : réception seule.
- Aucune pièce métallique à moins de 20 mm de l'antenne en usage normal.
- Matériaux conformes RoHS et REACH.

## 8. Marquage

Sur chaque carte, lisible à l'œil nu : le numéro (C01 à C10), le type d'antenne, la bande, la
révision. Exemple : `C05 – MIFA – 2,4 GHz – rév. A`. Pour C04, indiquer aussi la face à
tourner vers le ciel.

## 9. Ce que j'attends en retour

1. Les fichiers de fabrication du panneau complet (Gerber et perçage, ou IPC-2581).
2. La liste des composants et le fichier de placement.
3. Un tableau par carte : performance demandée, performance obtenue, tenue ou non.
4. La liste des écarts, avec une proposition pour chacun.

## 10. Conditions d'acceptation

| Vérification | Accepté si |
|---|---|
| Panneau | ≤ 165 × 140 mm, les 10 cartes présentes et séparables à la main |
| Taille des cartes | chacune dans sa taille maxi du § 2 |
| Empilage | conforme au § 4 |
| Chaque carte | une antenne, une ligne 50 Ω, un emplacement d'adaptation, un U.FL |
| S11 | mesuré sur les 10 cartes, conforme au § 6 |
| C01 | lecture réelle d'un badge à 20 mm |
| Gain, rendement, rapport axial | simulation acceptée. Mesure en chambre en option |

**En cas de conflit entre deux besoins**, l'ordre de priorité est : 1. la bande et le S11 ;
2. la taille maxi ; 3. le gain et le rendement. Le concepteur prévient avant de s'écarter d'un besoin.
