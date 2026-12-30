# Cahier des charges — 10 cartes antennes (révision C)

Ce document s'adresse à la personne ou à l'IA qui réalise le projet dans **WEB_CAO**. Il se suffit
à lui-même. Les cartes seront ensuite testées dans **WEB_ANTENNA, mode client**, dans une autre
conversation : c'est là que les antennes seront trouvées et dessinées.

## 1. Le besoin

Je veux 10 petites cartes, chacune prête à recevoir **une antenne**. Chaque carte a sa fonction, sa
bande de fréquence et son type d'antenne.

**À faire dans WEB_CAO** : le contour, une zone d'antenne **réservée** (sans antenne ni composant), une
ligne 50 Ω et un connecteur U.FL.

**À ne pas faire** : dessiner, calculer ou simuler une antenne.

**Trois familles d'antennes sont admises**, soit 7 types répartis sur les 10 cartes :

| Famille | Types | Cartes |
|---|---|---|
| Imprimée sur la carte | MIFA, IFA, monopôle | C02, C05, C07, C10 |
| Fil ou métal, soudé sur la carte | hélice, brin coudé, tôle pliée (PIFA) | C01, C03, C04, C08 |
| Fente dans la masse | fente | C06, C09 |

Sont exclus : puce céramique, film souple, antenne de boîtier et antenne externe.

## 2. Le principe, identique sur les 10 cartes

```
        largeur L
+--------------------------+
|                          |
|       ZONE ANTENNE       |  profondeur P : collée aux bords
|    (réservée, voir § 4)  |  haut, gauche et droit
|                          |
+-----------+--+-----------+  <- limite de la zone
|           |  |           |
|   masse   |50|   masse   |
|           |  |           |
|          [U.FL]          |
+--------------------------+
```

1. **Repère** : origine (0, 0) au coin bas gauche, en millimètres, X vers la droite, Y vers le haut.
2. **Zone d'antenne** : de X = 0 à X = L, et de Y = H − P à Y = H. Elle touche le bord haut.
3. **Ligne 50 Ω** : verticale, centrée sur X = L / 2. Elle part du U.FL en bas et son cuivre s'arrête
   **exactement à la limite de la zone**, sans y entrer.
4. **Masse** : tout le reste de la carte. Sur 6 cartes, elle continue aussi dans la zone (§ 4).

## 3. Les 10 cartes

| N° | Fonction | Bande à tenir (MHz) | Antenne visée | Carte L × H (mm) | Zone L × P (mm) | Hauteur libre (mm) |
|---|---|---|---|---|---|---|
| C01 | Capteur LoRa / Sigfox, Europe | 863 – 870 | Hélice (fil) | 60 × 40 | 60 × 16 | 15 |
| C02 | Capteur LoRa, Amériques | 902 – 928 | MIFA | 60 × 40 | 60 × 13 | 0 |
| C03 | Réception GPS, Galileo, GLONASS | 1559 – 1610 | Brin coudé (fil) | 55 × 35 | 55 × 16 | 10 |
| C04 | Capteur DECT fixé sur du métal | 1880 – 1900 | Tôle pliée (PIFA) | 45 × 35 | 45 × 16 | 8 |
| C05 | Objet connecté Bluetooth LE | 2400 – 2483,5 | MIFA | 30 × 30 | 30 × 10 | 0 |
| C06 | Modem LTE bande 7 | 2500 – 2690 | Fente | 40 × 30 | 40 × 12 | 0 |
| C07 | Modem 5G bande n78 | 3300 – 3800 | Monopôle | 35 × 35 | 35 × 17 | 0 |
| C08 | Modem 5G bande n79 | 4400 – 5000 | Brin coudé (fil) | 30 × 30 | 30 × 14 | 8 |
| C09 | WiFi 5 GHz | 5150 – 5850 | Fente | 30 × 25 | 30 × 11 | 0 |
| C10 | Liaison vidéo 5,8 GHz | 5725 – 5875 | IFA | 25 × 25 | 25 × 9 | 0 |

**Les types, en clair**
- **IFA** : F inversé gravé. **MIFA** : F inversé à méandres, plus compact. **Monopôle** : brin gravé.
- **Fente** : ouverture dans la masse.
- **Hélice** : fil enroulé en ressort. **Brin coudé** : fil simple. **PIFA** : petite tôle pliée au-dessus
  de la carte, faite pour fonctionner contre du métal.

**Les règles**
- La taille de la carte et celle de la zone sont **imposées**, à ± 0,2 mm.
- La **hauteur libre** est la place laissée au-dessus de la carte, dans la zone, pour le fil ou la tôle.
- L'antenne visée est une préférence. WEB_ANTENNA peut retenir un autre type de la **même famille**
  s'il tient mieux la bande.

## 4. La zone d'antenne

Deux cas, à ne pas confondre :

| Cartes | Famille | Cuivre dessus (L1) dans la zone | Cuivre dessous (L2) dans la zone |
|---|---|---|---|
| C02, C05, C07, C10 | imprimée | aucun | **aucun** |
| C01, C03, C04, C08 | fil ou métal | aucun | **masse pleine**, jusqu'à 0,3 mm des bords |
| C06, C09 | fente | aucun | **masse pleine**, jusqu'à 0,3 mm des bords |

Quand la zone garde sa masse, c'est voulu : la pastille d'un fil et la tôle en ont besoin dessous, et
la fente s'y découpe. WEB_ANTENNA retire lui-même ce qui est en trop.

Sur les 10 cartes, la zone ne contient ni composant, ni via, ni piste, ni trou. Elle est repérée par
un cadre en sérigraphie avec le texte `ZONE ANT`, et protégée par une zone interdite aux composants
sur les deux faces.

## 5. Ligne 50 Ω, adaptation et connecteur

**Le schéma, identique sur les 10 cartes**

| Repère | Rôle | Valeur | Monté |
|---|---|---|---|
| J1 | Embase U.FL 50 Ω, type Hirose U.FL-R-SMT-1(10) ou équivalent, 0 – 6 GHz | – | oui |
| R1 | Liaison en série dans la ligne, 0402 | 0 Ω | oui |
| C1 | Vers la masse, côté J1, 0402 | à définir après test | non |
| C2 | Vers la masse, côté antenne, 0402 | à définir après test | non |

**Les nets** : `RF_IN` de J1 à R1, `ANT` de R1 à la limite de la zone, `GND` pour la masse.

**La ligne**
- Impédance 50 Ω ± 10 %, sur le cuivre dessus, avec la masse pleine dessous.
- Ligne coplanaire avec masse conseillée. En microruban simple, elle ferait environ 3 mm de large sur
  cet empilage.
- Largeur calculée avec l'empilage du § 6, constante, sans angle ni changement de couche.
- Masse de chaque côté, cousue par des vias le long de la ligne.

**Le connecteur**
- Centré sur la ligne, contre le bord bas, avec la place de clipser et de retirer la fiche.
- Empreinte prise dans la fiche du fabricant, masses reliées par des vias au plus près.

**Pas d'alimentation continue** : les cartes sont passives.

## 6. Empilage (stack-up) complet

Le même pour les 10 cartes : FR-4, 2 couches, 1,6 mm fini. À saisir en entier dans WEB_CAO, car
WEB_ANTENNA le relit dans le fichier.

| Ordre | Couche | Matière | Épaisseur | εr | tan δ |
|---|---|---|---|---|---|
| 1 | Sérigraphie dessus | encre blanche | hors épaisseur | – | – |
| 2 | Vernis épargne dessus | vernis vert | 0,020 mm | 3,8 | 0,025 |
| 3 | **L1, cuivre dessus** : signal | cuivre 1 oz | 0,035 mm | – | – |
| 4 | **Isolant** | FR-4, Tg ≥ 150 °C | 1,490 mm | 4,3 | 0,020 |
| 5 | **L2, cuivre dessous** : masse | cuivre 1 oz | 0,035 mm | – | – |
| 6 | Vernis épargne dessous | vernis vert | 0,020 mm | 3,8 | 0,025 |
| 7 | Sérigraphie dessous | encre blanche | hors épaisseur | – | – |
| | **Total** | | **1,600 mm ± 10 %** | | |

- **L2 est déclarée comme plan de masse**, avec le net `GND`.
- La masse est faite de **zones de cuivre remplies**, pas de pistes : WEB_ANTENNA ne lit que les zones.
- Finition ENIG, vias traversants uniquement, zone d'antenne sous vernis (sauf pastilles à souder).
- Pistes et isolements ≥ 0,15 mm, perçages ≥ 0,3 mm, cuivre à 0,3 mm du bord au moins.
- εr et tan δ sont des valeurs de départ, à remplacer par celles du fabricant retenu.

## 7. Performances demandées

Elles servent au test dans WEB_ANTENNA. Le projet WEB_CAO n'a pas à les démontrer.

| Critère | C01 et C02 | C03 à C10 |
|---|---|---|
| S11 sur toute la bande | ≤ −10 dB | ≤ −10 dB |
| Efficacité minimale | −6 dB (25 %) | −3 dB (50 %) |
| Directivité et gain | sans limite | sans limite |

- Conditions : carte seule, sans boîtier, loin du métal et du corps.
- **Exception, C04** : carte fixée sur une plaque de métal, à 5 mm sous la carte.
- Le S11 peut être tenu avec les composants d'adaptation R1, C1 et C2. L'hélice de C01 en aura
  probablement besoin.

## 8. Organisation dans WEB_CAO

- **Un projet par carte**, 10 en tout, nommés `C01-LORA868`, `C02-LORA915`, `C03-GNSS`, `C04-DECT`,
  `C05-BLE`, `C06-LTE-B7`, `C07-5G-N78`, `C08-5G-N79`, `C09-WIFI5`, `C10-VIDEO58`.
- Chaque projet contient le schéma, le PCB, et l'export **IPC-2581** (`C05-BLE.xml` par exemple).
- Suivre les règles de conception de WEB_CAO (`docs/regles/`). Classe IPC 2.
- Marquage sur chaque carte, hors de la zone : numéro, fonction, bande, révision.
  Exemple : `C05 BLE 2,4 GHz rév. C`.

**Exceptions déjà acceptées** : pas de point de test sur `RF_IN` et `ANT` (il fausserait la ligne),
pas de mires sur les cartes (elles sont sur le panneau), et le net `ANT` finit en bout libre à la
limite de la zone.

**Ordre de travail** : faire **C05 en premier**, complète, et me la montrer. Après mon accord, faire
les neuf autres sur le même modèle.

## 9. Le PCB commun (dernière étape)

Le panneau se fait **après** les tests, quand les antennes sont dans les cartes. Ne pas le commencer avant.

| Besoin | Valeur |
|---|---|
| Contenu | les 10 cartes, une fois chacune |
| Taille maxi, bords compris | 165 × 125 mm |
| Bords techniques | 5 mm, avec 3 mires et 4 trous d'outillage |
| Espace entre cartes | 2 mm |
| Séparation | à la main, par languettes perforées, jamais au droit d'une zone d'antenne |

Une disposition qui rentre, de haut en bas :

| Rangée | Cartes | Largeur × hauteur (mm) |
|---|---|---|
| 1 | C01, C02, C05 | 154 × 40 |
| 2 | C03, C04, C06 | 144 × 35 |
| 3 | C07, C08, C09, C10 | 126 × 35 |

## 10. Fiche de test pour WEB_ANTENNA, mode client

Une carte à la fois, à partir de son fichier IPC-2581.

| Étape | À saisir |
|---|---|
| 1. La carte | le fichier `.xml` de la carte |
| 2. L'empilage | vérifier qu'il correspond au § 6 |
| 3. Le boîtier | « pas de boîtier » |
| 4. La zone | la zone et la hauteur libre du § 3 |
| 4 bis. La zone de la ligne | selon la carte, voir ci-dessous |
| 5. La bande | celle du § 3, en bande libre |
| 6. Les exigences | celles du § 7 |
| 6 bis. Les technologies | **une seule cochée**, selon la carte, voir ci-dessous |
| 7 et 8 | lancer, puis lire le verdict |

« Imprimée », « Fil ou métal » et « CMS céramique » sont cochées au départ : décocher celles qui ne
servent pas.

| Cartes | Technologie à laisser cochée | Zone de la ligne (4 mm de large, centrée sur L / 2) |
|---|---|---|
| C02, C05, C07, C10 | Antenne imprimée sur la carte | de Y = 3 mm à la limite de la zone |
| C01, C04, C08 | Fil ou métal embouti | de Y = 3 mm à 4 mm **au-dessus** de la limite de la zone |
| C03 | Fil ou métal embouti | ne pas la dessiner |
| C06, C09 | Fente dans le plan de masse | ne pas la dessiner |

**Deux réglages en plus**
- **C06 et C09** : cocher « Zone stricte ».
- **C04** : dans « Client expert : options du produit », à « L'usage du produit », décocher « Ignorer »,
  choisir « posé ou fixé sur du métal » et mettre 5 mm. Sans cela, la tôle pliée n'est pas essayée.

L'antenne retenue est ensuite renvoyée vers le projet WEB_CAO de la carte, puis raccordée au net `ANT`.
Pour C01, C03, C04 et C08, seuls les pastilles, les vias et les découpes de masse passent dans WEB_CAO. Le fil ou la tôle est
une pièce à part, à ajouter à la nomenclature avec les cotes trouvées, puis à souder à la main.

## 11. Conditions d'acceptation des cartes WEB_CAO

| Vérification | Accepté si |
|---|---|
| Nombre | 10 projets et 10 fichiers IPC-2581 |
| Contour et zone | conformes au § 3, la zone touche le bord haut |
| Contenu de la zone | conforme au § 4 : sans masse pour 4 cartes, avec masse pour 6 |
| Ligne | 50 Ω ± 10 % calculée, centrée, arrêtée à la limite de la zone |
| Composants | J1, R1, C1, C2, et rien d'autre |
| Empilage | conforme au § 6 dans le fichier exporté |
| Contrôles | ERC et DRC sans erreur, hors exceptions du § 8 |
| Relecture | chaque IPC-2581 s'ouvre dans la visionneuse et dans WEB_ANTENNA |

En cas de doute ou de conflit entre deux besoins, **poser la question avant de s'écarter du document**.
