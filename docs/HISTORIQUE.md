# Historique — le carnet de mesures et de travaux (jusqu'au 22/10/2026)

> Ce fichier était `A-FAIRE.md` jusqu'au 22/10/2026. Il a été séparé en deux :
> [A-FAIRE.md](A-FAIRE.md) (fonctionnalités et bugs encore ouverts) et
> [TESTS-A-FAIRE.md](TESTS-A-FAIRE.md) (essais et mesures à faire). Le carnet est gardé ici tel
> quel, numéros de section compris : c'est lui que visent les renvois « HISTORIQUE.md § 1 » du
> code (anciennement « A-FAIRE.md § 1 »). Ses points encore ouverts ont été repris dans les deux
> nouveaux fichiers.
>
> Le 22/10/2026, les essais à faire (`TESTS-A-FAIRE.md`) ont été retirés : on ne s'occupe pour
> l'instant que des fonctionnalités, les essais se feront plus tard et autrement. Ils restent
> dans l'historique git, au commit `368501d`.

État relevé le **21/10/2026**. Le banc passe (relevé du 21/10/2026) :
`python python/test/banc-openems.py` → **1053 vérifications, toutes passées**,
bancs JavaScript compris. `--simuler` (deux vraies simulations FDTD) passait
au relevé du 02/10/2026, et n'a pas été relancé. Aucun `TODO` ni `FIXME` dans le code.

Ce qui a été fait — et qui ne se redécouvre donc plus ici : le **balayage
d'une cote de motif** (c'est lui qui a rendu la mesure possible), le
**diagramme de rayonnement de chaque colonne** d'un tableau S, la **famille de
courbes d'un croisement** lisible sur deux codes, le **diagnostic d'un calcul
qui ne rend rien**, et le **désembedage d'une ligne d'alimentation**. Le README
les décrit ; ce fichier ne garde que ce qui reste ouvert.

Le premier chapitre est ce qui **manque**, vérifié dans le code. Le second
reprend les « Limites connues » du README au complet, triées par ce qu'on en
fait : celles déjà en travaux plus haut, celles qui tiennent à une brique en
dessous, et celles qui sont des choix et ne se rouvrent pas. Une limite écrite
sans cette mention se redécouvre à chaque relecture, et on la traite une fois
de trop.

---

## 1. Ce qui manque, et qui se voit à l'usage

### L'adaptation du patch — la mesure a tranché, et ce n'est pas ce qu'on croyait

La question restée ouverte du diagnostic précédent : même bien maillé, le patch
du gabarit s'adapte mal, et son impédance garde une forte partie réactive. Deux
suspects étaient nommés — les **fentes de l'encastrement** (`g`) et la
**profondeur d'encastrement** (`y₀`). Un croisement 3 × 3 les a séparés.

**Neuf simulations, sur le document que la page produit vraiment** — c'est le
balayage d'une cote de motif qui l'a permis, écrit pour l'occasion. 464 000 à
492 000 cellules par point, arrêt à −40 dB, deux heures de calcul. `g` et `y₀`
encadrent chacun la valeur du gabarit à ± 3 mm et ± 1 mm.

| S₁₁ min · résonance · Z au port | y₀ = 8,51 | y₀ = 11,51 *(gabarit)* | y₀ = 14,51 |
|---|---|---|---|
| **g = 1,49** | **−16,02 dB** · 2,3306 GHz · 68,4 − 3,5 j | −2,60 dB · 2,3012 GHz · 43,5 − 103,0 j | −0,91 dB · 2,2681 GHz · 6,8 − 63,5 j |
| **g = 2,49** *(gabarit)* | −13,19 dB · 2,3434 GHz · 75,3 − 10,9 j | −2,50 dB · 2,3159 GHz · 36,5 − 96,0 j | −0,61 dB · 2,2957 GHz · 4,5 − 62,0 j |
| **g = 3,49** | −8,08 dB · 2,3379 GHz · 100,3 − 34,1 j | −0,80 dB · 2,2901 GHz · 11,7 − 100,5 j | −2,18 dB · 2,2442 GHz · 16,0 − 61,1 j |

Quatre choses en sortent, et la première renverse le diagnostic précédent.

**1. C'est `y₀` qui fabrique la réactance, et le calcul de `y₀` est faux.**
Remonter l'encastrement de 11,51 à 8,51 mm — trois millimètres — fait passer le
S₁₁ de −2,5 à −13,2 dB *à `g` inchangé*, et la réactance de −96 à −11 Ω. La
bande à −10 dB, qui n'existait dans aucun point à `y₀` nominal, apparaît :
35 à 44 MHz. Le diagnostic précédent concluait que « la partie réelle est celle
que l'encastrement visait, le calcul de `y₀` tombe donc juste » — c'était lire
une coïncidence. La formule `y₀ = (L/π)·acos(√(50/R_bord))` part de la
résistance de bord du modèle de cavité, **477 Ω** ici. Pour que l'adaptation
tombe à 8,5 mm, il faudrait `R_bord ≈ 135 Ω` : le modèle la surestime d'un
facteur **trois et demi**.

**2. Les fentes comptent, dans le sens attendu, et au second rang.** À `y₀`
tenu, resserrer `g` de 3,49 à 1,49 mm gagne 8 dB (−8,08 → −16,02) et fait
tomber la réactance de −34 à −3,5 Ω. C'est bien une **capacité de fente**, et
elle s'ajoute à celle de l'encastrement. Le premier suspect du diagnostic
précédent était donc réel — simplement second.

**3. Le meilleur point est un COIN du tableau.** L'optimum est *hors* de la
plage balayée, vers des `g` et des `y₀` encore plus petits. C'est la première
chose à refaire, et elle est maintenant bon marché : le balayage sait varier
ces deux cotes-là.

**4. Le champ lointain suit exactement l'adaptation** — ce qui est la seule
façon de vérifier qu'on n'a pas seulement déplacé de l'énergie dans une perte :
1,89 dBi et 40 % de rendement au meilleur point, contre −7,67 dBi et **5 %** au
pire. Un patch désadapté ne rayonne pas, il chauffe.

*Ce que cela ferme.* La réserve du diagnostic précédent — « les valeurs
absolues viennent d'un document reconstruit à la main » — est **levée** : le
document réel donne 2,3159 GHz et −2,50 dB au point du gabarit, contre
2,315 GHz et −2,29 dB sur la reconstruction. La polyligne à bouts ronds ne
changeait rien.

*À faire*, dans cet ordre :

1. ~~**Prolonger le croisement vers le bas**~~ — **fait le 02/10/2026**, voir
   plus bas : l'optimum est maintenant dans la plage.
2. ~~**Puis croiser `L` × `y₀`.**~~ — **fait le 02/10/2026**, voir plus
   bas : le patch est à 2,450 GHz et à −40 dB. La résonance reste 4,5 % sous la cible dans
   tout le tableau : `L` doit raccourcir, et cela déplacera l'adaptation.
   Les deux cotes ne se lisent pas l'une sans l'autre — c'est le cas d'école
   du croisement.
3. ~~**Ne pas corriger la formule de `y₀` sur ce seul relevé.**~~ — trois
   autres cas ont été mesurés le 03/10/2026, et le gabarit est **corrigé**
   (voir « La correction du gabarit », plus bas).

Le croisement complet est dans `mesures/croisement-g-y0.json`.

**Le prolongement vers le bas (02/10/2026) a trouvé l'optimum — et il est
encadré.** Neuf points de plus, même document (FR-4 **1,6 mm** : depuis le
18/09 la page propose 1,53 mm d'âme pour 1,6 mm de carte, il a fallu le
remettre pour que les deux tableaux se lisent ensemble), mêmes réglages,
430 000 cellules par point, 56 minutes en tout. Données dans
`croisement-g-y0-bas.json`.

| S₁₁ min · résonance · Z au port | y₀ = 5 | y₀ = 7 | y₀ = 9 |
|---|---|---|---|
| **g = 0,5** | −9,72 dB · 2,3195 GHz · 31,2 − 19,8 j | −10,10 dB · 2,3214 GHz · 31,3 − 18,2 j | −10,32 dB · 2,3232 GHz · 31,0 − 16,6 j |
| **g = 1,25** | −14,90 dB · 2,3306 GHz · 36,2 − 7,2 j | **−33,87 dB** · 2,3306 GHz · **48,1 − 0,6 j** | −11,82 dB · 2,3214 GHz · 83,0 − 9,1 j |
| **g = 2** | −16,33 dB · 2,3361 GHz · 37,7 − 5,3 j | −30,50 dB · 2,3342 GHz · 53,1 + 0,3 j | −10,32 dB · 2,3232 GHz · 90,7 − 14,2 j |

Ce qui en sort :

* **L'adaptation est réglée** : `g` ≈ 1,25 à 2 mm, `y₀` ≈ 7 mm, S₁₁ sous
  −30 dB et une impédance à 1 Ω de 50 Ω. Le point est entouré de moins bons
  sur les deux axes : ce n'est plus un coin. Bande à −10 dB : 57 MHz, 2,4 %.
* **`y₀` est la cote sensible**, `g` beaucoup moins : entre 1,25 et 2 mm le
  S₁₁ reste sous −30 dB, mais ± 2 mm sur `y₀` le ramènent vers −12 / −16 dB.
  C'est la cote à tenir. Des encoches trop fines (0,5 mm) plafonnent à
  −10 dB quel que soit `y₀` : la partie réelle reste à 31 Ω.
* **Le calcul de `y₀` se trompe de 40 %** : il propose 11,5 mm, l'optimum est
  à 7. La règle « ne pas corriger la formule sur un seul relevé » tient
  toujours ; l'aide de la cote le dit.
* **Le rendement ne bouge plus** : 39 à 40 % sur les neuf points, gain
  réalisé 1,8 dBi au meilleur. Ce qui limite maintenant, ce sont les pertes du
  FR-4 (tan δ 0,02), plus l'adaptation.
* **La résonance reste à 2,33 GHz, 4,9 % sous la cible** : c'est l'étape 2,
  `L` × `y₀`, autour de `g` = 1,5 mm et `y₀` = 7 mm.

**L'étape 2, `L` × `y₀` à `g` = 1,5 mm (02/10/2026), a fini le réglage.**
Même document, 420 000 cellules par point, 46 minutes. Données dans
`croisement-L-y0.json`.

| S₁₁ min · résonance · Z au port | y₀ = 6 | y₀ = 7 | y₀ = 8 |
|---|---|---|---|
| **L = 27,2** | −26,37 dB · 2,4757 GHz · 45,7 − 1,7 j | −23,29 dB · 2,4739 GHz · 57,3 − 0,4 j | −12,80 dB · 2,4684 GHz · 78,5 − 7,6 j |
| **L = 27,7** | −22,32 dB · 2,4408 GHz · 43,2 − 2,2 j | −26,68 dB · 2,4390 GHz · 54,8 − 0,7 j | −14,39 dB · 2,4353 GHz · 73,0 − 4,5 j |
| **L = 28,2** | −21,38 dB · 2,4004 GHz · 42,3 − 1,9 j | −33,94 dB · 2,3986 GHz · 52,0 + 0,3 j | −16,22 dB · 2,3949 GHz · 68,2 − 1,5 j |

* **`L` fait la fréquence, et presque seul** : −75 MHz par millimètre, à
  moins de 10 MHz près quel que soit `y₀`. **`y₀` fait l'adaptation** : la
  partie réelle traverse 50 Ω entre 6 et 7 mm sur chaque ligne. Les deux
  cotes sont presque indépendantes autour de l'optimum : ce que le
  croisement devait vérifier, et qui permet d'interpoler.
* **Le point interpolé, simulé seul** — `L` = 27,55 mm, `y₀` = 6,6 mm,
  `g` = 1,5 mm :

| | |
|---|---|
| résonance | **2,4500 GHz** (cible 2,45) |
| S₁₁ minimal | **−39,9 dB** |
| Z au port · au pied de l'antenne | 50,9 − 0,5 j Ω · 50,9 + 0,4 j Ω |
| bande à −10 dB | 2,4206 à 2,4794 GHz, **58,8 MHz** (2,4 %) |
| directivité · gain réalisé · rendement | 5,90 dBi · **2,26 dBi** · 43 % |

* **Ce que le gabarit propose, et ce qu'il faut** (FR-4 1,6 mm, 2,45 GHz) :
  `L` 29,14 → **27,55 mm** (−5,5 %), `y₀` 11,51 → **6,6 mm** (−43 %), `g`
  2,49 → **1,5 mm**. La bande à −10 dB ne couvre pas toute la bande ISM
  (2,400 à 2,4835 GHz) : c'est la limite d'un patch sur 1,6 mm de FR-4, pas
  d'un réglage — l'élargir demande un substrat plus épais ou moins tenu.
* **Le meilleur S₁₁ du tableau n'est pas la bonne antenne.** Le −33,9 dB de
  `L` = 28,2 résonne à 2,40 GHz. La relecture d'un balayage par l'assistant
  (`lireBalayage`, js/31-cartes-antenna.js) ~~classe les points par le seul S₁₁ minimal :
  sur un balayage de `L`, elle désignerait ce point-là.~~ **Corrigé le même
  jour** : avec les courbes, elle juge le S₁₁ **à** `fcible` ; sans elles, elle
  garde le S₁₁ minimal et dit de combien le point désigné résonne à côté.

**Une dixième simulation confirme le meilleur point, hors balayage** — gabarit
posé avec `g` = 1,49 et `y₀` = 8,51, maillage refait pour lui seul, ligne
d'alimentation déclarée :

| | |
|---|---|
| résonance | 2,3306 GHz |
| S₁₁ minimal | **−15,89 dB** (le balayage donnait −16,02) |
| bande à −10 dB | **44,1 MHz**, soit 1,89 % |
| Z au port | 68,7 − 3,6 j Ω |
| Z **au pied de l'antenne** | 57,9 + 15,5 j Ω |
| directivité · gain réalisé · rendement | 5,84 dBi · 1,86 dBi · 40,0 % |

Deux choses valent d'être notées. D'abord l'écart au point correspondant du
balayage est de **0,13 dB** : c'est le prix du maillage figé sur le point de
départ, et il est négligeable — la précaution qui rend la famille de courbes
comparable ne fausse pas les courbes. Ensuite l'impédance ramenée au pied du
patch, 57,9 + 15,5 j, est *plus proche de 50 Ω que celle du port* : rien
d'étonnant, la ligne fait tourner. C'est bien à ce plan-là que se lit ce qu'il
reste à corriger **sur l'antenne** — un reste inductif de 15 Ω, qu'un
encastrement un peu plus court compenserait.

### La correction du gabarit — quatre cas mesurés, une loi pour L, deux strates pour y₀

Le 02 et le 03/10/2026, le même réglage — croisement `L` × `y₀` à `g` = 0,48 ·
largeur de ligne, centré sur ce que le 2,45 GHz avait appris, prolongé quand
l'optimum sortait, puis **une simulation de confirmation** du point
interpolé — sur trois autres cas. Données dans `croisement-patch-2026-10.json`.

| cas | L calcul → réglé | y₀ calcul → réglé | confirmation |
|---|---|---|---|
| FR-4 1,6 mm, **868 MHz** | 83,09 → 80,54 mm | 32,82 → 15,0 mm | 0,8673 GHz · **−61,7 dB** · 49,9 Ω · bande 859,5–875,2 MHz (toute la bande 863–870) · gain réalisé −4,0 dBi, rendement 13 % |
| FR-4 1,6 mm, 2,45 GHz | 29,14 → 27,55 mm | 11,51 → 6,6 mm | 2,4500 GHz · −39,9 dB (étape 2, plus haut) |
| FR-4 1,6 mm, **5,8 GHz** | 11,88 → 10,92 mm | 4,69 → 2,34 mm | 5,7739 GHz · **−35,6 dB** · 51,6 Ω · bande 5,630–5,909 GHz (toute la bande 5,725–5,875) · 4,6 dBi, 66 % |
| **RO4350B 0,762 mm**, 2,45 GHz | 31,84 → 30,74 mm | 12,35 → 11,3 mm | balayage de `y₀` à `L` réglé : −34,3 dB à 11,4 mm, 2,448 GHz |

**La longueur suit une loi, et une seule.** Le raccourcissement que la mesure
ajoute au modèle de cavité vaut 0,463 · √(h/λ₀) à 868 MHz, 0,477 à 2,45 GHz,
0,481 à 5,8 GHz et 0,444 sur RO4350B : un coefficient de 0,466 tient les
quatre cas à **0,2 % de fréquence** près. Le gabarit pose donc
`L = L_cavité · (1 − 0,466·√(h/λ₀))` (`patchCorrLongueur`, 22-antennes.js).

**La résistance de bord dépend du stratifié, pas de la fréquence.** Ramenée de
l'encastrement réglé par cos²(π·y₀/L), elle vaut 0,151, 0,196 et 0,173 fois la
conductance de fente sur FR-4 aux trois fréquences — un même 0,17 à ±13 % —,
et **0,72** sur RO4350B. L'écart suit les pertes (tan δ 0,02 contre 0,0037),
dans le sens attendu : plus de pertes, moins de résistance au bord,
encastrement moins profond. Le gabarit interpole en tan δ entre ces deux
strates et s'y borne (`patchCorrRbord`) ; **c'est une hypothèse à deux
points**, et l'assistant le dit pour tout stratifié qui n'est ni l'un ni
l'autre, en proposant de balayer `y₀`. *À mesurer* : le FR-4 haute fréquence
(tan δ 0,012), qui dira si la droite tient — et un stratifié épais à faibles
pertes (RO4003C 1,524 mm), qui séparera les pertes de l'épaisseur.

**Les encoches** passent à 0,48 fois la largeur de ligne (1,25 à 2 mm pour une
ligne de 3,1 mm gardaient −30 dB). **L'exemple patch** ne reprend plus aucune
cote à la main : il pose le gabarit corrigé.

**Une limite du monde, pas de l'outil** : à 868 MHz, 1,6 mm de FR-4 ne fait
que 0,5 % de λ₀, et le patch n'y rayonne que 13 % de ce qu'il reçoit
(−4 dBi). Il s'adapte parfaitement — il chauffe. Un patch sub-GHz demande un
substrat épais à faibles pertes, ou une autre antenne.

### Le port microruban désembedé (`AddMSLPort`) — le prix, désormais chiffré

**L'essentiel de ce qu'on en attendait est fait autrement**, et sans lui : la
ligne d'alimentation se **déclare** au port (longueur, largeur), et l'outil
ramène l'impédance au pied de l'antenne par la formule de ligne, avec le Z₀ et
l'εᵣ effectif de Hammerstad. Les deux impédances s'affichent côte à côte, les
motifs déclarent leur ligne tout seuls, et les deux réserves voyagent avec le
nombre — rotation **sans perte**, Z₀ **analytique**. Voir le README, § « Les
ports ».

Ce qui reste à `MSLPort`, et lui seul :

* le **Z₀ réel de la ligne telle qu'elle est maillée** (`Z_ref`), que le
  solveur mesure au lieu de le calculer sur un ruban idéal ;
* une **absorption propre** de ce qui revient vers le connecteur, au lieu d'un
  port localisé qui réfléchit ;
* une excitation en **onde progressive** plutôt qu'une source localisée.

**Le prix est maintenant connu, et il est plus élevé qu'annoncé.** Lecture
faite de `openEMS/ports.py` (`class MSLPort`) et du tutoriel `MSL_NotchFilter`
livré avec le solveur :

1. le port n'est pas un point mais **un tronçon de ligne** : il dessine son
   propre ruban de `start` à `stop`, pose trois sondes de tension et deux de
   courant, et exige **au moins cinq lignes de maillage** dans la direction de
   propagation ;
2. ce tronçon doit **partir du mur du domaine** — le tutoriel excite à dix
   cellules du bord et mesure au tiers de la ligne. Or la ligne du gabarit fait
   6,4 mm et s'arrête au **bord de la carte**, à l'intérieur de la boîte d'air.
   L'outil devrait donc **prolonger le ruban, le substrat ET le plan de masse
   hors de la carte** jusqu'à la paroi — c'est-à-dire simuler une géométrie qui
   n'est pas celle qui est dessinée. Déclarée, mais ajoutée ;
3. la PML mange les huit premières cellules : avec le pas de 0,78 mm que la
   ligne impose, elle couvrirait 6,2 mm — soit toute la ligne du gabarit. Le
   prolongement n'est donc pas un détail de bord, c'est plusieurs centimètres ;
4. et il traverse tout : `openems_modele.py` (cotes, vérifications, lignes de
   maillage, emprise, boîte — le port a besoin de la boîte, que le modèle
   calcule *après* les ports), `openems_script.py`, le panneau des ports, la
   vue 3D qui doit montrer ce prolongement, et le banc.

*Fait le 03/10/2026, en expérimental*, et **sans** le prolongement hors carte
des points 2 à 4 : le port se pose sur le ruban dessiné, du point
d'alimentation au pied de l'antenne, avec sa résistance de source (`Feed_R`)
qui absorbe l'onde de retour. Il mesure le Z₀ (47,5 Ω sur la ligne du patch,
50,2 calculés) et ramène l'impédance au pied par sa propre propagation.
**Ce qui reste ouvert** : il déplace la résonance du patch de +1 % par rapport
au port localisé (2,476 contre 2,450 GHz). Le suspect est le maillage plus fin
qu'il impose le long du ruban — à vérifier en posant ces mêmes lignes de
maillage sous un port localisé. Tant que ce n'est pas tranché, il reste une
option, pas le défaut.

### Les cartes d'action et l'audit — ce qu'il leur manque

L'assistant IA intégré est **retiré** (19/10/2026) : Claude, par le MCP de
web_suite, fait son travail (`antenna_lire`, `antenna_proposer`). Restent, dans
`js/31-cartes-antenna.js`, la liste blanche, l'audit et les cartes d'action :
rien ne s'écrit sans un clic, et le banc en éprouve la barrière (section 9 de
`test/banc-interface.js`). Ce qui suit est ce qui reste ouvert.

Faits les 02 et 03/10/2026, décrits au README (audit, balayage) : la relecture d'un balayage terminé, la couche déclarée masse sans cuivre, les formes ajoutées qui ne retirent plus les cotes du motif ; et la lecture du balayage en tableau, point par point (`antenna_lire`, balayage).

**1. Les quatre autres motifs — mesurés le 03/10/2026, à 2,45 GHz sur FR-4
1,53 mm, un cas chacun.** Un croisement « cote de résonance × cote
d'adaptation » par motif, prolongé quand l'optimum sortait, puis une
confirmation. Ce qu'il en est sorti :

| motif | ce qui n'allait pas | ce qui est fait | confirmé |
|---|---|---|---|
| **dipôle** | bras trop courts : résonance à 2,85 GHz | bras × 1,165 | 2,461 GHz · −34,3 dB · 48 Ω |
| **monopôle** | brin et masse trop courts : au-dessus de 2,82 GHz ; Lm + 0,43·Lg ≈ cste | brin × 1,29 (masse à 0,8 × brin) | 2,435 GHz · −16,3 dB — réactance de +16j qui reste |
| **IFA** | **l'alimentation était en court-circuit** : le bout arrondi de la ligne mordait dans la masse du dessus, le décroché s'arrêtant 0,3 mm sous le port. Aucune résonance, 25 % de rendement | décroché descendu sous le bout de la ligne ; puis bras × 1,018 et écart court-circuit → alimentation × 1,8 | 2,48 GHz · bande −10 dB 2,405–2,575 GHz · 92 % de rendement — adaptation modeste (33 + 19j) |
| **MIFA** | **l'alimentation était en court-circuit** : le brin, synthétisé à 50 Ω (3,1 mm), recouvrait le via de court-circuit à 1,6 mm | brin à la largeur du bras, écart borné | rayonne de nouveau (98 %), mais **résonne au-dessus de 3,5 GHz** |

Les deux courts-circuits sont gardés par le banc (`banc-interface.js`, aux
trois fréquences). Les facteurs du dipôle, du monopôle et de l'IFA sont **des
cas uniques** : chacun le dit dans son code (`ponytail:`), et d'autres
fréquences ou substrats diront s'ils tiennent.

**L'exemple IFA, recalé le 22/12/2026.** Ses cotes à part (bras 24,35, écartement 3,80 mm) le
faisaient résonner à 1,99 GHz (−4,4 dB à 2,45), port à travers la carte ; 2,01 GHz avec un port à plat
dans l'encoche. openEMS 0.0.36 et 37022fc donnent la même courbe. Avec le bras et l'écartement du
gabarit (22,01 et 5,51 mm) sur la même carte de 50 × 50 mm : −20,2 dB à 2,45 GHz, Z = 45 + 8j, sous
−10 dB de 2,24 à 2,73 GHz.

**La masse de l'IFA est cousue sur ses quatre côtés, et chaque via compte (22/12/2026).** Cousus d'un
seul bord, les deux plans de l'exemple (50 × 50 mm) résonnaient entre eux : second creux de −15,3 dB à
2,61 GHz, arrêt au garde-fou. Le tour cousu l'efface : un seul creux, −21,4 dB à 2,45 GHz, sous −10 dB
de 2,23 à 2,70 GHz, −40 dB atteints en 44 763 pas au lieu de 59 133. Il a fallu corriger aussi un défaut
général : un via sans nœud de maillage dans son cercle était ignoré par openEMS sans un mot (9 sur 34
ici, d'où un creux parasite à 2,65 GHz) ; `rayon_vu` (modele/src/modele/maillage.rs) l'élargit jusqu'au nœud voisin,
dans la limite de deux rayons. Le gabarit seul (carte de 30 mm) ne bouge pas : −11,7 dB à 2,49 GHz contre
−11,9 dB à 2,50.

**L'exemple réseau est devenu un 4 × 4 de patchs, répartiteur gravé, un seul port (22/12/2026).** La
théorie seule (branches quart d'onde, 100 et 50 Ω, éléments à une longueur d'onde guidée) donnait déjà
−17,5 dB à 2,45 GHz et 17 dBi, mais un faisceau penché de 7° dans le plan xz : un patch traversé retarde
plus que la demi-onde du modèle. Huit simulations ont donné quatre facteurs (L × 1,008, ligne entre deux
patchs × 0,85, pas entre rangées × 1,037, quart d'onde × 1,062). Résultat, à −40 dB d'énergie
(70 305 pas, 3,4 M cellules) : −35 dB à 2,45 GHz, faisceau à 1,4° de l'axe, 16,7 dBi, rendement 31 %.
Agrandir aussi les patchs (× 1,02) adaptait encore mieux mais déséquilibrait les rangées : 15,2 dBi.
Le même cuivre à huit ports (répartiteur décoché) : 17,2 dBi, 38 % ; avec Δφy = 60°, le faisceau
part à −15,8° pour −16,1° calculés. **En exemple d'un clic (23/12/2026)**, huit simulations de 2,6 M
cellules, 17 minutes : 13,0 dBi réalisés dans l'axe, 11,8 dBi à 28° en visant 30°, −16° pour Δφy = 60°,
réciprocité à 1,9 %. Les rangées, symétriques sur le dessin, ne le sont pas dans la grille : leur creux
va de 2,42 à 2,49 GHz, et la réflexion active à 2,45 GHz de −8,8 à −16,7 dB. L'ancien réseau 3 × 3 de dipôles reste dans la liste des motifs.

**Le champ lointain se lit à la fréquence visée (22/12/2026)** dès que l'antenne y est adaptée (−10 dB),
et toujours quand plusieurs ports émettent. Il se lisait au creux le plus profond de la bande, qui sur un
réseau peut tomber loin de la cible (2,70 GHz ici), où le faisceau est tout autre.

**La résonance est le creux le plus proche de la cible (23/12/2026)**, parmi ceux sous −10 dB ; sans aucun,
le point le plus bas. Le port 1 du réseau à huit ports descend à −20,6 dB à 2,19 GHz et à −13,8 dB à
2,435 GHz : l'outil annonçait 2,19 GHz, bande et impédance comprises, pour une antenne visée à 2,45.

**La largeur de bande est celle de la résonance (22/12/2026).** Elle allait du premier au dernier point
sous −10 dB, creux étrangers compris : 419 MHz annoncés sur le réseau 4 × 4 pour 92 MHz utilisables
(2,41 à 2,50 GHz). Une bande d'un seul tenant (patch, IFA) ne change pas.

**Reste ouvert — le MIFA.** Son tracé garde le développé égal au quart d'onde
en raccourcissant les dents quand l'empreinte grandit ; allonger l'empreinte
le rapproche de 2,45 GHz (2,79 GHz à 14 mm, 2,415 GHz à 17 mm) mais **efface
le méandre** — c'est un IFA droit qu'on obtient, et le motif perd sa raison
d'être. La bonne mesure est l'autre : à empreinte fixe, allonger le DÉVELOPPÉ
visé (des dents plus hautes), et en tirer le facteur qui manque au couplage
entre dents. Le monopôle, lui, gagnerait un croisement de la largeur du brin
pour sa réactance.

### Plans de mesure — arrêtés le 21/10/2026

> Faits le 22/10/2026 par le bouton **📋 Campagne** : bilan plus bas, « Campagne du
> 22/10/2026 ».

Ce qui reste ouvert sur la physique des antennes se tranche au solveur. Les
plans sont arrêtés ; les calculs se lancent depuis la page (le balayage d'une
cote de motif, croisé au besoin), et chaque relevé s'enregistre dans `mesures/`
comme `croisement-*.json`. Sauf mention contraire : FR-4 1,53 mm, 2,45 GHz,
réglages du croisement du patch.

1. **MIFA — le couplage entre dents.** Le développé visé est devenu une cote,
   `kd` (en % du quart d'onde, 100 par défaut) : à empreinte `Lx` fixe, il
   allonge les dents et rien d'autre (vérifié par le banc). Croisement
   **`kd` = 100 / 120 / 140 / 160 × `n` = 1 / 2 / 3**, soit 12 points. `n` = 4
   est exclu : avec l'empreinte par défaut, l'écartement des brins devient
   négatif. On lit ensuite `kd` pour 2,45 GHz en fonction de
   l'écartement/largeur de bras, et le défaut de `kd` devient la loi qui en
   sort, au lieu de 100. → `croisement-mifa-kd-n.json`.
2. **Monopôle — la réactance de +16j.** Croisement **`wr` × 0,6 / 1 / 1,5 / 2
   (du défaut) × `Lm` − 3 % / 0 / + 3 %**, soit 12 points : élargir le brin
   abaisse aussi la résonance, d'où le croisement. On retient le `wr` où
   Im Z ≈ 0 à la résonance, et le défaut de `wr` passe à ce rapport.
   → `croisement-monopole-wr-Lm.json`.
3. **Dipôle, monopôle, IFA — les facteurs tiennent-ils ?** Deux confirmations
   par motif, aux cotes par défaut et sans croisement : **5,8 GHz sur FR-4
   1,53 mm** et **2,45 GHz sur RO4003C 0,813 mm**, soit 6 points. Un écart de
   résonance sous 2 % confirme le facteur ; au-delà, on mène le croisement de
   ce motif à cette fréquence. → `validation-facteurs.json`.
4. **Patch — les 15 Ω inductifs au pied.** Balayage fin de **`y₀` de − 1,5 à
   0 mm sous le défaut corrigé, par pas de 0,25 mm**, soit 7 points (FR-4
   1,6 mm, même document que `croisement-patch-2026-10.json`). Le point où
   Im Z s'annule donne le recul à reporter sur la strate de `patchCorrRbord`.
   → `balayage-patch-y0-fin.json`.
5. **`AddMSLPort` — l'écart de + 1 %.** Le menu du port a deux essais :
   « localisé + maillage du MSLPort » (`msl: "maillage"`, mêmes lignes que le
   MSLPort sous un port localisé, 9 contre 9) et « MSLPort sans affinage »
   (`msl: "grossier"`, 5 lignes au lieu de 9). Deux calculs sur le patch
   d'essai, à comparer à 2,450 GHz (localisé) et 2,476 GHz (MSLPort).
   * « maillage » vers 2,476 GHz **ou** « grossier » vers 2,450 GHz :
     l'écart vient du maillage. C'est le port localisé qui est sous-maillé, et
     le MSLPort peut devenir le défaut.
   * Aucun des deux ne bouge : l'écart vient du port lui-même. Il reste alors
     une option.

Faits le 21/10/2026 (commit 0decae2) : la graduation qui chevauchait « GHz »,
et le relevé du pilotage par Claude (MCP de web_suite) du 19/10/2026, tout coché.

---

### Campagne du 22/10/2026 — ce que les six plans ont tranché

Lancée par le bouton **📋 Campagne** sur le poste de simulation, 2 h 30 pour 13 h
annoncées (le débit supposé était pessimiste). Les six relevés sont dans `mesures/`.
Décisions du 23/10/2026 à la fin de chaque point.

1. **MIFA, `kd` × `n`** (`croisement-mifa-kd-n.json`). Avec un repli, la résonance
   suit `kd` : 2,67 GHz à 120 %, 2,41 à 140 %, 2,19 à 160 % — 2,45 GHz vers
   `kd` ≈ 137 %, mais mal adapté (−5 à −6 dB, Z ≈ 63 − 70j). Avec deux ou trois
   replis, rien ne résonne sous 2,82 GHz (le haut de la bande) jusqu'à 160 % : le
   couplage entre dents est plus fort que prévu. *Pas de seconde campagne (`kd`
   au-delà de 160 %, bande jusqu'à 4 GHz) : le défaut reste 100.*
2. **Monopôle, `wr` × `Lm`** (`croisement-monopole-wr-Lm.json`). La réactance à la
   résonance vaut +12,5j à `wr` × 0,6, +16j à × 1, +21j à × 1,5, +23j à × 2 : elle
   ne s'annule pour aucune largeur. Le S₁₁ va de −17,7 dB (× 0,6) à −12,4 dB (× 2),
   −16 dB au défaut. *Fermé : `wr` n'est pas le levier, le défaut ne bouge pas.*
3. **Facteurs hors de leur cas** (`validation-facteurs.json`). Écart de résonance :
   dipôle −8,3 % (5,8 GHz, FR-4) et +3,5 % (2,45 GHz, RO4003C 0,813 mm) ; monopôle
   −15 % ou plus à 5,8 GHz (au bord bas de la bande) et −0,3 % sur RO4003C ; IFA
   −10,5 % et +14 %. Cinq cas sur six dépassent 2 %. *Pas de seconde campagne : les
   facteurs restent ceux d'un cas, et l'assistant les donne pour ce qu'ils sont.*
4. **Patch, `y₀` fin** (`balayage-patch-y0-fin.json`). Les 15 Ω inductifs au pied
   ont disparu : au `y₀` du gabarit (5,97 mm), −23,5 dB à 2,4496 GHz, Z = 44 − 1,9j,
   et le S₁₁ s'améliore encore en allant vers lui. *Fermé.*
5. **Patch, deux strates** (`croisement-patch-strates.json`). Au `y₀` réglé (Re Z = 50 Ω
   au port) : FR-4 haute fréquence 7,6 mm au lieu de 9,4 calculés, k = 0,246 ;
   RO4003C 1,524 mm 8,7 mm au lieu de 11,1, k = 0,310, et L trop court de 1,2 % (30,77
   contre 30,39 mm). L'interpolation en tan δ prédisait 0,442 et 0,722 : à épaisseur
   égale, c'est 1/k qui suit les pertes en droite (à 8 % près), et le substrat mince
   double k. *Loi refaite : 1/k = a(h) + b·tan δ (`PATCH_RBORD`).*
6. **MSLPort, maillage ou port** (`mslport-ecart.json`). Localisé 2,4496 GHz, localisé
   sous les lignes du MSLPort 2,4678 (+0,74 %), MSLPort sans affinage 2,4739 : l'écart
   vient du maillage, le port localisé était sous-maillé. *Le ruban déclaré se maille
   fin par défaut ; le MSLPort reste une option, sans prolongement hors carte. Les deux
   lois du patch, calées sur l'ancien maillage, se recalent par la campagne « Recalage
   du patch » (L de 0 à +2 % × `y₀` ± 20 %, quatre strates à 2,45 GHz et le FR-4 à
   5,8 GHz).*

### Campagne du 25/12/2026 — la maille calée sur les arêtes, l'IFA et le MIFA recalés, cinq cartes mesurées

Creux du S₁₁ simulé, FR-4 1,53 mm sauf mention, phase complète (−40 dB) :

| gabarit | avant | après | écart |
|---|---|---|---|
| IFA 868 MHz | 819 | 869 | +0,1 % |
| IFA 868 MHz, piste 0,8 mm | — | 875 | +0,8 % |
| IFA 868 MHz, 0,73 mm | — | 842 | −3,0 % |
| IFA 1575 MHz | 1624 | 1589 | +0,9 % |
| IFA 2450 MHz | 2435 | 2451 | +0,1 % |
| IFA 2450 MHz, piste 0,4 mm | 2244 | 2398 | −2,1 % |
| IFA 2450 MHz, 0,73 mm | 2376 | 2409 | −1,7 % |
| IFA 5500 MHz | 5007 | 5388 | −2,0 % |
| MIFA 868 MHz | 811 | 858 | −1,2 % |
| MIFA 868 MHz, piste 0,8 mm | — | 878 | +1,1 % |
| MIFA 868 MHz, 0,73 mm | 791 | 859 | −1,0 % |
| MIFA 1575 MHz | 1540 | 1564 | −0,7 % |
| MIFA 1900 MHz, 1 mm (jamais ajusté) | — | 1902 | +0,1 % |
| MIFA 2450 MHz | 2460 | 2426 | −1,0 % |
| MIFA 2450 MHz, piste 0,4 mm | 2237 | 2435 | −0,6 % |
| MIFA 5500 MHz | 5643 | 5383 | −2,1 % |
| méandre couché 868 MHz | 895 | 882 | +1,7 % |
| méandre couché 2440 MHz | 2421 | 2391 | −2,1 % |

« Avant » : les longueurs d'avant le recalage, sur la nouvelle maille ; pour les pistes fines et les
méandres couchés, celles de la première passe. Un MIFA étalé (empreinte 1,6 fois celle du
gabarit, 2450 MHz) reste à 2575 (+5,1 %). Les cartes de Texas Instruments : tableau du README, « La
simulation contre des cartes mesurées par leur fabricant ».

### Campagne du 26/12/2026 — quatre fréquences, d'autres matériaux, la maille v5

Creux du S₁₁ simulé aux cotes d'usine, FR-4 1,53 mm sauf mention, phase complète (−40 dB), écart à la cible :

| gabarit | 433 MHz | 868 MHz | 2,45 GHz | 5,8 GHz |
|---|---|---|---|---|
| patch | −0,2 % ¹ ³ | +0,2 % | +0,7 % | −0,8 % (était +8 %) |
| patch, RO4350B 0,762 mm | | | +0,3 % ³ | +0,9 % (était +3,6 %) |
| monopôle | +1,4 % ³ | +0,5 % ⁴ | −1,1 % | −0,8 % (était −11 %) |
| dipôle | −2,5 % ⁴ | +1,6 % ⁴ | +2,3 % | +2,5 % |
| brin coudé (fil) | +0,7 % ³ | −0,2 % | +1,6 % | +0,5 % (était +4,1 %) |
| IFA | −2,2 % ³ | −0,2 % | +1,2 % | +0,7 % |
| MIFA | −1,8 % ³ | −0,8 % ⁴ | −0,4 % | +0,7 % |
| hélice | 0,0 % ³ | +1,5 % ³ | −1,1 % ⁴ | −1,5 % ² (était −11,5 %) |

³ mesuré avec l'ancienne source, sans largeur (0,6 % d'effet au plus sous 900 MHz, sur les cinq cas rejoués des deux façons).
⁴ mesuré avec la nouvelle source, juste avant le dernier recalage des cotes (0,5 % au plus).

¹ adapté à −14 dB (était −8,6), sans encastrement : les pertes du FR-4 ramènent le bord à 43 Ω. ² une spire de 2,2 mm
au lieu de 3 ; 3 Ω au pied, il faut un circuit d'accord. Monopôle sur FR-4 0,8 mm à 2,45 GHz : −3,1 %.

Adaptation du patch avec la nouvelle résistance de bord (`patchRbord`), creux du S₁₁ :

| stratifié | 433 MHz | 868 MHz | 2,45 GHz | 5,8 GHz |
|---|---|---|---|---|
| FR-4 1,53 mm | −13,8 dB (était −8,6) | −26,3 dB | −22,4 dB | −18,2 dB (était −14,7) |
| FR-4 haute fréquence (0,012) | | | −18,5 dB | |
| RO4003C 1,524 mm | | | −18,7 dB | −21,4 dB (fréquence −2,0 %) |
| RO4350B 0,762 mm | | | −25,7 dB | −31,2 dB (était −7,8) |

**Le réseau 4 × 4** prenait la longueur du patch seul, correction d'encoche comprise, alors que ses patchs n'en ont pas : creux à
2396 MHz et −8 dB à 2,45 GHz sur la maille v5. Sans elle : creux à 2433 MHz (−0,7 %), −16 dB à 2,45 GHz, 17,0 dBi de
directivité, 30 % de rendement, faisceau à 3,3° de l'axe (0,15 dB perdu dans l'axe), arrêt au compteur de pas et non à −40 dB. Les quatre facteurs du
22/12 sont gardés : l'adaptation (−35 dB alors) y perd. Les huit ports n'ont pas été rejoués.

**La source du port** était une seule arête, un fil sans largeur : 0,5 à 0,8 nH de trop en série sur 1,5 mm de FR-4, 20 Ω de
réactance à 5 GHz, presque rien à 868 MHz. Trouvé sur l'antenne ultra-large bande, en comparant l'impédance à un second solveur
(éléments finis) : même résistance, réactance décalée d'une inductance constante. Elle s'étale depuis sur la largeur de la piste, sur les lignes de maille déjà posées.

Les lois (`js/22-antennes.js`) : patch `1 − 3,0·h/λ₀ + 0,72·q²` (q : part de la largeur prise par la ligne et ses
encoches), monopôle `monoLongueur` (la largeur du brin compte pour 0,38 de longueur), dipôle 1,155 quart d'onde,
brin 0,99. Une piste essayée puis retirée : caler aussi le bord de la masse en face d'un ruban coplanaire ne
change rien (2340 au lieu de 2320 MHz là où une maille plus fine rend 2300).

### Campagne du 30/12/2026 — le MIFA étalé, et la plus petite carte

**Le MIFA étalé résonnait trop haut.** Aux cotes d'usine la fréquence était juste ; dès que l'empreinte s'allonge, ce que fait
la recherche pour remplir une zone, elle montait. Empreinte × 1,6 : +7 % ; × 2,0 : +12 % ; × 2,3 : +15 % (+18 % à 868 MHz).
Cause : l'alimentation est ramenée sur un montant de dent, donc elle recule quand les replis s'élargissent. La loi
`conMifaElec` (`js/22-antennes.js`) est calée sur 42 simulations, au pire à 2,4 %. Contrôlée ensuite sur des simulations neuves :

| MIFA, FR-4 1,53 mm | 433 MHz | 868 MHz | 2,45 GHz |
|---|---|---|---|
| cotes d'usine | 0,0 % (était −1,8 %) | −0,4 % (était −0,8 %) | +0,3 % (était −0,4 %) |
| étalé, 3 replis | | × 1,6, piste 1 mm : −0,6 % | × 2,2 : 0,0 % (était ≈ +7 %) |

Sur la carte d'exemple (70 × 70 mm, zone de 24,5 × 8,4 mm), le premier MIFA proposé tombe à +5,9 %, au lieu de 14 à 16 % : la
masse plus grande que celle du gabarit n'est pas dans la loi, et le réaccord de la recherche rattrape ce reste.
L'adaptation baisse quand on étale (15 à 20 Ω au creux) : le court-circuit couché, plus bas, la rend.

**Autres matériaux**, même loi, à 2,45 GHz (cotes d'usine, puis étalé) : FR-4 0,8 mm +0,5 et +1,2 % ; RO4350B 0,762 mm −0,6, −0,4 et
−0,6 % ; RO4003C 1,524 mm −1,3 et −1,1 % ; polyimide 0,2 mm −1,1, −2,2 et −3,5 %. Rien n'est changé.

**Le court-circuit couché en piste large.** Il était réservé aux pistes fines ; sur vingt MIFA étalés, creux du S₁₁ de −14 à −37 dB
à 0,15 quart d'onde (R 37 à 54 Ω), −13 à −18 dB à 0,23, −11 dB à 0,30. Sa longueur électrique suit une seule loi, pistes fines comprises (25 cas,
à 2,1 %). La recherche le propose en premier. Recherche complète par le mode client, MIFA seul, 2400–2483,5 MHz :

| carte | S₁₁ au pire dans la bande | efficacité | |
|---|---|---|---|
| exemple, 70 × 70 mm, zone de 24,5 × 8,4 mm | −14,9 dB, sans réseau | 91 % | conforme, 14 min |
| 20 × 20 mm, zone de 20 × 9 mm | −7,3 dB (creux −14,8 dB à 2438 MHz) | 60 % | non conforme : bande trop étroite pour une si petite masse |

Le premier jet tombait 6 à 11 % trop haut dans un coin de carte ; la première retouche le ramenait (2661 → 2407 MHz). Corrigé depuis,
ci-dessous. L'essai rapide n'y sert pas de référence : il lit 3 à 12 % trop bas ces deux antennes.

**Le MIFA dans un coin de carte.** Le bout libre se tourne vers le coin (court-circuit au coin : S₁₁ au pire de −7 dB dans la bande, contre
−14), et l'antenne s'allonge de l'épaisseur du substrat, ou de 18 % en un seul repli (5,5 GHz). FR-4 1,6 mm sauf mention :

| MIFA au coin, première proposition | avant | après |
|---|---|---|
| 868 MHz, carte de 50 mm | | −0,9 % |
| 1575 MHz | +4,3 % | −0,4 % |
| 2,45 GHz, zone de 24,5 mm (à droite) | +4,6 % | −2,0 % |
| 2,45 GHz, carte de 70 × 70 mm | +8,8 % | +1,0 % |
| 2,45 GHz, zone de 11,5 × 7,5 mm | +10 à +11,5 % | +3,4 % |
| 2,45 GHz, FR-4 0,8 mm | +2,8 % | −0,4 % |
| 5,5 GHz, zone de 14 × 6 mm | +11,1 % | −2,6 % |
| 5,5 GHz, FR-4 0,8 mm | +12,2 % (18 % non appliqués) | +4,1 % |

À 5,5 GHz, le bras **haut** (deuxième proposition) sortait à +13 % ; allongé de 33 % : 0,0 à +2,1 % sur 1,6 mm, +8,8 % sur 0,8 mm.

**L'IFA droit au coin.** Le court-circuit au coin donnait −17,5 % à 868 MHz, −6,0 % à 2,45 GHz et +11,3 % à 5,5 GHz ; le bout libre au coin,
+3,2, +7,7 et +16,7 %. Le motif se tourne donc toujours le bout au coin, et son bras s'allonge avec l'épaisseur de la carte devant l'onde :

| IFA au coin, après | écart | S₁₁ au creux |
|---|---|---|
| 868 MHz | −0,4 % | −9,1 dB |
| 2,45 GHz | −0,6 % | −15,1 dB |
| 2,45 GHz, FR-4 0,8 mm (−9,4 à +4,6 % avant) | −2,0 % | −31,1 dB |
| 5,5 GHz | −0,4 % | −14,1 dB |
| 5,5 GHz, bras haut | −3,3 % | −20,7 dB |

**Le film souple (FPC)** partait d'un développé de 0,95 quart d'onde, replié ou non, jamais simulé. Creux trouvés : +13 % en un brin, +26 % en deux,
+31 % en trois à 2,45 GHz, +38 % en deux à 868 MHz. Deux brins voisins s'annulent en partie : `rechbDeveloppe` leur ôte 0,62 de leur longueur.
Contrôles : −4 à +4 % (replié), −8 à +2 % (un brin, selon que le contact est au coin ou non). Replié, il ne présente que 17 à 28 Ω : un réseau l'adapte.

**Le monopôle** sur toute la largeur de la carte : +0,3 % à 2,45 GHz, +4,6 % à 868 MHz, −5,6 % sur 0,8 mm (−0,2 % raccourci de 6 %). À 5,5 GHz deux
résonances encadrent la bande et la carte les déplace : aucune longueur n'est juste partout. La deuxième proposition devient plus courte (× 0,65) : −12,9 dB au pire dans la bande sur 40 × 45 mm (−6 en
longueur classique), mais −5,6 dB sur 60 × 60 mm et −6,2 dB sur FR-4 0,8 mm. La recherche complète, limitée au monopôle (5,15 à 5,85 GHz),
rend les deux conformes sur la carte réelle : −29,3 dB au pire sur 60 × 60 mm, avec 1,3 pF en série et 1,5 nH en parallèle (−8,7 dB sans eux), et
−11,4 dB sans aucun composant sur 40 × 45 mm en 0,8 mm.

**Contrôle d'ensemble** (`verif_gabarits.py --candidats`, seize premières antennes, formules définitives) : onze à moins de 3 %, quatre de 4 à 7 %,
une hors tolérance.

| | écart |
|---|---|
| IFA au coin 868 / 2450 / 5500 MHz, 0,8 mm | −0,4 / −0,6 / −0,4 %, −2,0 % |
| MIFA au coin 868 / 2450 / 5500 MHz, carte de 20 × 25 mm | +0,3 / −2,0 / −2,9 %, 0,0 % |
| monopôle 2450 / 5500 MHz | +0,3 / **−15,2 %** |
| fente droite 1,6 / 0,8 mm, coudée | +3,9 / +4,1 %, −6,9 % |
| film souple droit, replié à 2450 / 868 MHz | +5,9 %, −0,6 / −0,4 % |

La fente coudée bouge de −7 à +6 % selon la zone qu'on lui laisse (même carte : −6,9 % en 1,6 mm, 0,0 % en 0,8 mm) : aucune formule n'est juste partout.

**Cinq recherches complètes en mode client**, carte de 70 × 70 mm, toutes conformes sur la carte réelle :

| recherche | retenue | S₁₁ au pire | efficacité | durée |
|---|---|---|---|---|
| WiFi 5 GHz, imprimée | MIFA | −11,0 dB | −0,3 dB | 14 min |
| LoRa 868 MHz, imprimée | MIFA | −19,8 dB | −0,8 dB | 10 min |
| 2,4 GHz, film souple | FPC | −14,3 dB | −0,1 dB | 10 min |
| 2,4 GHz, fil | hélice | −13,0 dB | 0,0 dB | 8 min |
| 2,4 GHz, LDS sous boîtier | LDS | −15,2 dB | −0,2 dB | 9 min |

**Le réseau d'adaptation** ne propose plus que des valeurs E24 (0,2 à 100 pF, 0,6 à 120 nH) : tous les réseaux à un ou deux composants sont essayés. Sur 39
antennes simulées, 26 tiennent −10 dB, autant qu'avec les valeurs idéales. Il n'est proposé que s'il rend conforme ou rapporte 1 dB.

**La fente.** Elle partait d'un quart d'onde nu, port à 15 % du fond : 10 à 30 % trop haut, S₁₁ de −6 à −7 dB. Longueur (`rechFenteK`) et place du port
(35 % pour une fente droite, 10 % pour une coudée) sont calées sur 22 simulations. Contrôle sur les fentes dessinées par la recherche :

| fente, première proposition | avant | après |
|---|---|---|
| droite, 2,45 GHz | +11,5 %, −6,7 dB | +3,9 %, −22 dB |
| droite, 5,5 GHz | +10,4 %, −6,6 dB | +3,4 %, −14,5 dB |
| coudée, 2,45 GHz | +30 %, −14,6 dB | +0,3 %, −28 dB |
| coudée, 3,5 GHz | +29 %, −10,7 dB | +0,5 %, −19 dB |
| droite, 2,45 GHz, carte de 70 × 70 mm | | +6,1 %, −15 dB |
| droite, 2,45 GHz, FR-4 0,8 mm | +15,6 %, −10,2 dB au pire dans la bande | +4,1 %, −18,8 dB au pire dans la bande |
| droite, 2,45 GHz, FR-4 0,4 mm | +24,4 %, −7,8 dB au pire | +7,5 %, −15,2 dB au pire |
| droite, 5,5 GHz, FR-4 0,8 mm | +14,2 %, −5,5 dB au pire | +5,9 %, −8,7 dB au pire |
| coudée, 2,45 GHz, FR-4 0,8 mm | | 0,0 % |
| 2,45 GHz, carte de 20 × 20 mm | | −4,2 %, −6 dB : la carte est trop petite |

**La bande des très petites cartes**, 2400–2483,5 MHz, S₁₁ au pire si le creux est bien centré. Jusqu'à 30 mm, la recherche propose d'abord une piste et une hauteur × 1,4 :

| carte | piste du gabarit | × 1,4 |
|---|---|---|
| 20 × 20 mm | −8,0 dB | −8,4 dB |
| 20 × 25 mm | −9,2 dB | −11,9 dB |
| 30 × 30 mm | | −14,7 dB |

En 20 × 20 mm, rien d'essayé ne tient −10 dB : piste repliée −4,5 dB, fente −6 dB, réseau à deux composants négligeable, antenne au plus grand −9,5 dB.
Cinq millimètres de carte de plus en profondeur suffisent.

**Recherches complètes refaites** avec ces départs, mode client, 2400–2483,5 MHz, jugées sur la carte réelle :

| recherche | S₁₁ au pire | efficacité | |
|---|---|---|---|
| MIFA, carte d'exemple | −13,7 dB, sans retouche | −0,4 dB | conforme, 15 min ; le deuxième finaliste aussi (−10,2 dB) |
| MIFA, 20 × 20 mm | −8,5 dB (−7,3 dB avant) | −1,4 dB | non conforme, 17 min |
| MIFA, 20 × 25 mm | −10,8 dB | −0,9 dB | conforme, 6 min |
| fente, carte d'exemple, zone de 30 × 22 mm | −19,3 dB au premier essai, −26,0 dB sur la carte réelle | −0,2 dB | conforme, 4 min |

**La carte Cypress de 20 × 9,5 mm** (creux mesuré à 2450 MHz), onze variantes :

| variante | creux simulé | écart |
|---|---|---|
| telle quelle | 2325 | −5,3 % |
| masse plus ou moins haute (−2 à +1 mm), ou sans câble | 2325 | −5,3 % |
| masse moins large de 1 mm, de 2 mm | 2340, 2361 | −4,5 %, −3,8 % |
| εᵣ 4,0 | 2367 | −3,5 % |
| épaisseur 1,6 mm | 2301 | −6,2 % |
| cuivre en volume | 2367 | −3,5 % |

Aucune ne suffit. Le cuivre en volume, appliqué à la carte de 43 × 32 mm, la fait passer de +1,0 à +3,1 % : pas de correctif
général. Décision : deux méthodes. Sous 25 mm, la recherche relève les fréquences de 4 % (`rechPetiteK`, `js/42-recherche.js`), réglé sur
les trois petites cartes mesurées : 2418 pour 2450 MHz, 2413 pour 2440, 2456 pour 2435. Au-dessus, le calcul reste tel quel.

---

## 2. Les limites connues, et ce qu'on en fait

La liste complète, telle que le README l'établit — mais triée ici par la seule
question qui intéresse une liste de travaux : **est-ce que ça se traite ?**
Trois réponses possibles, et deux d'entre elles ferment le sujet.

### Ce qui est déjà en travaux, plus haut

| limite | où |
|---|---|
| **Les motifs d'antenne sont analytiques**, pas optimisés : 2 à 5 % d'écart sur la résonance, davantage sur substrat épais ou εᵣ élevé. | La limite reste — c'est un point de départ que la simulation corrige, et c'est ce que le balayage rattrape. Le patch est désormais corrigé par mesure (quatre cas), le dipôle, le monopôle et l'IFA sur un cas chacun ; le MIFA reste à mesurer : § 1. |
| **La correction du patch n'est mesurée que sur deux stratifiés** (FR-4, RO4350B) ; ailleurs, `patchCorrRbord` interpole en tan δ ou se borne. | § 1, « La correction du gabarit » : FR-4 haute fréquence et RO4003C 1,524 mm à mesurer ; les 15 Ω inductifs au pied, « Plans de mesure », point 4. |
| **Un méandre serré sort du modèle** : le MIFA résonne au-dessus de 3,5 GHz pour 2,45 visés. La cote `kd` existe, à 100 par défaut. | § 1, « Plans de mesure », point 1 : le croisement `kd` × `n`, qui donnera le défaut de `kd`. |

### Ce qui est une limite du monde, pas de l'outil

Rien à faire ici tant que la brique en dessous ne bouge pas.

*(Le port coaxial a été retiré de l'outil le 22/12/2026 : il ne servait pas. Les deux
points qui suivent valent pour l'historique ; le code est dans git, avant cette date.)*

* **L'excitation du port coaxial est une croix de quatre bras**, pas un mode
  TEM continu sur toute la couronne — `AddCoaxialPort` n'existe pas dans les
  liaisons Python. La MESURE, elle, est rigoureuse : tension radiale, courant
  en boucle fermée autour de l'âme, plan de référence ramené à la carte. Ce
  que l'approximation coûte est borné par le premier mode supérieur du câble,
  qui coupe vers 25 GHz pour une SMA. *Se rouvre si les liaisons Python
  gagnent un port coaxial — pas avant.*
* **Le port coaxial ne fait pas de charge répartie exacte** : les quatre bras
  portent chacun 4·Z₀, et quatre en parallèle font Z₀. Correct à quelques
  pour-cent, pas un absorbeur parfait. Même condition que ci-dessus.
* **Un via dont la portée n'est pas déclarée est modélisé traversant**, et
  l'assistant le compte et le dit. « Vide » ne veut pas dire « traversant » :
  c'est le fichier qui est muet, et deviner à sa place serait pire.
* **Les traits de largeur nulle sont ignorés** et comptés à part.
* **Un polygone plus fin que la maille disparaît**, et openEMS ne le dit
  qu'une fois, au milieu de son démarrage. L'assistant les compte et le
  signale — si l'un d'eux est la pastille du port, le port n'excite plus rien.
* **Un découpage de polygones peut échouer** sur une géométrie que la
  perturbation de 10⁻⁷ mm ne suffit pas à désambiguïser. La découpe est alors
  comptée et signalée, **jamais approchée**. Une découpe efface par ailleurs
  tout le métal de sa couche à cet endroit, y compris une piste qui passerait
  dessous. *Se rouvre seulement si un cas réel échoue* — treize cas dégénérés
  passent aujourd'hui (`test/banc-polygones.js`).
* **Une pièce importée est vue en marches d'escalier.** La grille FDTD est
  cartésienne : une paroi alignée sur un axe tombe juste, un congé ou une
  paroi inclinée est rendu par les cellules qui l'approchent. Le métal y est
  un conducteur parfait. *Tient au solveur, ne se rouvre pas ici.*
* **Le cuivre désigné à la main est rangé par son rang dans le document de la
  carte**, et non par un identifiant : un fichier IPC-2581 n'en donne pas
  pour une piste. Fidèle tant que `carte.json` est celle du projet.
* **Un port court-circuité ne se voit que si la masse est connue.** Sur un
  fichier sans connectivité, tout le cuivre est du même côté, et le contrôle
  se tait plutôt que de crier au loup.
* **Un modèle de langage se trompe, et il se trompe avec aplomb.** La liste
  blanche borne ce qu'il propose, le clic décide ; aucune borne ne rattrape un
  raisonnement faux. Ce qu'il dit se vérifie par une simulation.

### Ce qui ne se rouvre pas

Des choix, pas des manques. Noté pour que la question ne revienne pas à
chaque relecture.

* **Une simulation rend une colonne du tableau S**, et c'est la définition d'un
  paramètre S, pas une limite. Ce qui manquait était l'enchaînement, et il est
  écrit ; le **diagramme de chaque colonne** aussi, depuis qu'une colonne se
  clique comme une ligne de balayage. Ce qui reste vrai est le **prix** : la
  durée est multipliée par le nombre de ports, et l'annonce le dit avant le
  clic.
* **Le balayage n'optimise pas.** Une liste de valeurs, une simulation par
  valeur, une famille de courbes : ni gradient, ni critère d'arrêt, ni
  recherche. C'est la lecture qui décide, et c'est voulu. Le croisement de deux
  cotes ne change rien à cela — il ajoute un axe, pas une recherche.
* **La durée annoncée reste un ordre de grandeur**, même mesurée : le maillage
  suivant n'a pas la même empreinte mémoire, et un petit modèle qui tient dans
  le cache va plus vite par cellule qu'un gros. Ce qui a changé, c'est qu'elle
  ne suppose plus le poste.
* **Les polygones de cuivre se chevauchent.** Un trait coudé devient un
  rectangle par segment plus un octogone à chaque sommet. Calculer leur union
  exacte serait un travail considérable pour un gain nul : CSXCAD superpose
  des primitives de même matériau sans que cela change le maillage ni le
  champ.
* **Un dossier de calcul importé est copié, jamais lu sur place.** Un chemin
  vers une clé USB ou un partage réseau désigne quelque chose qui peut
  disparaître : le projet garderait une référence vers rien. La copie coûte
  le temps d'une copie, une fois, et rend le projet complet. Seuls les
  fichiers d'un dossier de calcul sont pris — `.vtr`, script, journal — et un
  seul niveau de sous-dossier : ce n'est pas une commande « copie ce dossier
  chez moi », c'est un import de calcul.
* **La liste des calculs ne dit pas ce qu'ils valaient.** Elle donne la date,
  le poids et le nombre de fichiers de champ ; elle ne rend pas les courbes
  d'un calcul précédent — `resultats.json` n'en garde qu'un, le dernier.
  Retrouver un S₁₁ d'avant-hier passe toujours par un projet enregistré sous
  un autre nom, ce que le champ du panneau fait en une frappe.
* **La visionneuse de champs montre un PLAN, pas un volume.** Elle découpe
  une tranche de la grille et la colorie ; elle ne fait ni isosurface, ni
  coupe oblique, ni ligne de champ, ni rendu volumique. C'est délibéré : la
  question de tous les jours — « où passe le courant ? » — se répond sur un
  plan, et coder un moteur de rendu volumique dans une page pour le reste
  reviendrait à réécrire ParaView, qui est à côté et qui le fait bien. Ce
  qu'elle apporte, c'est l'immédiateté et le mouvement : deux secondes, aucune
  installation, et une animation qui distingue une onde stationnaire d'une
  onde qui se propage — ce qu'une image figée ne fait pas.
* **Une animation temporelle est une fenêtre.** openEMS écrit huit images par
  période, des centaines en tout ; le serveur en garde au plus quatre-vingt-dix,
  qui se suivent, autour de l'instant le plus fort (jusqu'au 22/12/2026 il en
  prenait soixante espacées sur tout le calcul : moins de deux par période,
  des taches qui sautent au lieu d'une onde), et réduit la finesse spatiale pour tenir dans un
  budget. Ce qui est montré est juste ; ce n'est pas tout ce qui a été écrit,
  et le pied du panneau l'annonce.
* **Le mode conception n'est pas un éditeur de CAO** — pas de contraintes,
  pas de DRC, pas de netlist, pas d'empreintes. Une carte dessinée ici se
  simule ; elle ne se fabrique pas.
* **Le mode conception dessine en millimètres**, quelle que soit l'unité
  d'affichage : mm, pouces et mils changent l'écriture des cotes, pas le
  document produit. Les fichiers en pouces, eux, restent en pouces. C'est
  cette séparation qui rend le changement d'unité sûr.
* **Un projet s'enregistre à la main, et n'a pas d'historique.** Le dernier
  enregistrement remplace le précédent ; une variante se garde sous un autre
  nom, ce que le champ du panneau fait en une frappe. L'annuler / refaire du
  mode conception ne change rien à cela : il vit le temps de la séance, il est
  remis à zéro à l'ouverture d'un projet, et il n'est pas enregistré. Écrire
  par-dessus le travail d'hier sans qu'on l'ait demandé serait pire que de
  laisser choisir, et un outil de calcul n'est pas un gestionnaire de versions
  — le dossier de projet, lui, se met où l'on veut, donc sous une sauvegarde
  ou un dépôt si l'on en a un.
* **« Enregistrer » déplace le dossier de calcul, et cela peut prendre du
  temps.** Un calcul lancé avant d'avoir nommé le projet a écrit ses champs
  dans le `TEMP` du système ; l'enregistrement les range dans `calculs/`. Sur
  le même disque, c'est instantané ; d'un disque à l'autre — un projet sur un
  lecteur réseau, un `TEMP` local —, c'est une vraie copie, et plusieurs
  centaines de méga-octets prennent le temps qu'ils prennent. Le panneau
  annonce ce qui sera écrit avant de le faire. Si le déplacement échoue, le
  projet est enregistré quand même et l'outil dit ce qui n'a pas pu suivre :
  perdre les courbes parce que les champs ont résisté serait pire.
* **Le mode conception ne crée pas un second chemin vers le solveur.** Il
  fabrique un document au format exact du parseur et le donne à la même
  fonction de chargement — donc tous les refus de l'assistant valent aussi
  sur une carte dessinée. Toute idée qui contournerait ce passage est à
  refuser d'emblée : ce sont ces refus qui font la valeur de l'outil. Le
  tableau S complet et le balayage croisé suivent la même règle : N documents
  ordinaires, normalisés un par un, refusés comme les autres.
* **Une géométrie entièrement libre ne sait rien d'elle-même** — décidé le
  21/10/2026. Pas de fiche, pas de résonance estimée. Ses formes se balayent
  (largeur d'un rectangle, rayon d'un disque…), mais pas « la longueur de
  l'antenne » : il faudrait savoir *laquelle* des coordonnées est une cote,
  c'est-à-dire reconstruire ce qu'un gabarit sait par construction. Partir
  d'un motif et lui ajouter des formes couvre le besoin : les ajouts ne
  retirent plus ses cotes du balayage.
* **La résonance annoncée par une fiche de motif n'est pas une mesure** : elle
  sort de la même formule que les cotes, relue à l'envers. Elle dit dans quel
  sens une cote retouchée déplace l'antenne. Où l'antenne résonne, c'est la
  simulation qui le dit.
* **L'audit ne vérifie pas la physique**, il vérifie des réglages. « Rien à
  redire » veut dire « rien ne m'alerte », pas « c'est bon ».
* **Un calque IPC-2581 sans fonction déclarée est gardé.** Le parseur filtre
  les calques documentaires par `layerFunction` ; un calque muet reste, parce
  qu'un cuivre perdu coûte plus cher qu'un calque de trop.
* **La masse cachée est retirée par défaut**, et ce n'est pas sans perte : les
  trous du plan laissent fuir un peu de champ. Le gain de maillage le vaut ;
  la case « Garder toute la masse » sert à le vérifier.
* **Le budget des pièces importées est de 400 000 triangles simulés.** Au-delà,
  on marque « ignoré » ce qui ne compte pas.
