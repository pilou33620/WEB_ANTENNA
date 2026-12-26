# Les données de la fabrique

`journal-simulations.jsonl` : toutes les simulations de la fabrique de données, une ligne JSON
par carte ou par calcul (format : README, « Le journal des simulations »). C'est la seule chose
dont le modèle appris a besoin ; il se relit à chaque recherche.

## Relancer la fabrique sur un PC Windows

1. **L'outil** : `git clone https://github.com/pilou33620/WEB_ANTENNA.git` (ou `git pull` s'il est
   déjà là). Rien d'autre à installer pour l'outil lui-même : son exécutable se télécharge tout seul.
2. **openEMS**, une fois : télécharger l'archive Windows 64 bits
   ([openEMS-project Releases](https://github.com/thliebig/openEMS-project/releases)) et l'extraire
   dans un dossier `openEMS\` à la racine du dépôt, à côté de `index.html`, de sorte que
   `openEMS\openEMS.exe` existe (README, « Installation d'openEMS »). `C:\openEMS` convient aussi.
3. **Double-cliquer sur `fabrique.cmd`.** Il demande combien de simulations mener à la fois : sans
   réponse au bout de 15 s, le PC mesure lui-même ce qui va le plus vite. Il démarre l'outil sur le
   port 8733, puis ouvre :
   * `http://localhost:8733/suivi.html` — le suivi, relu toutes les minutes ;
   * une fois la mesure finie, une page de fabrique par simulation (300 cartes, une graine nouvelle
     à chaque lancement).

   Le premier lancement télécharge l'outil et mesure la vitesse du poste : quelques minutes avant
   que les pages s'ouvrent. Tant que l'outil tourne, le PC ne se met pas en veille (sans toucher aux
   réglages d'alimentation). Le journal est écrit **ici même**, dans `donnees\`.
4. **Pour arrêter** : le bouton « Arrêter » de chaque page de fabrique, puis fermer la fenêtre noire.

## Rapporter les résultats

Le journal étant dans le dépôt, il suffit de le pousser :

```
git add donnees/journal-simulations.jsonl
git commit -m "Fabrique : cartes du PC du bureau"
git push
```

Si l'autre poste a poussé entre-temps, `git pull` d'abord : deux journaux qui ont grandi chacun de
leur côté se réunissent en gardant les lignes des deux (chaque carte porte sa propre empreinte,
rien ne se mélange). Rien à copier ensuite : l'outil, mode client compris, lit toujours le journal
de ce dossier en plus de celui du poste.

Sur un poste d'entreprise, deux choses peuvent bloquer : le téléchargement de l'exécutable depuis
GitHub, et PowerShell (qui ouvre les pages et empêche la veille). Sans PowerShell, la fabrique
démarre quand même : ouvrir à la main `http://localhost:8733/?salve=fabrique&cartes=300`.

## Où on en est (19 décembre 2026, 13 h)

74 cartes, 666 simulations, en 15 heures sur le Mac mini (M6, 12 cœurs). Aucun type n'est encore
actif : il en faut 20 cartes utiles (une résonance trouvée) et 60 finalistes.

| Type | Cartes essayées | Cartes utiles | Finalistes | Calcul par carte¹ | Essai rapide : biais moyen, écart-type |
|---|---|---|---|---|---|
| F inversé | 18 | 14 / 20 | 45 / 60 | 4,5 min | −5,2 %, 8,4 % |
| F inversé à méandres | 11 | 9 / 20 | 25 / 60 | 5,7 min | −2,4 %, 9,4 % |
| Monopôle | 11 | 8 / 20 | 19 / 60 | 2,5 min | −0,4 %, 8,4 % |
| Fente | 9 | 9 / 20 | 22 / 60 | 2,8 min | −3,0 %, 9,5 % |
| Brin | 9 | 7 / 20 | 19 / 60 | 5,1 min | +1,4 %, 5,5 % |
| Hélice | 8 | 4 / 20 | 8 / 60 | 7,1 min | +2,6 %, 2,7 % |
| Patch | 7 | 6 / 20 | 13 / 60 | 16,3 min | −0,8 %, 5,7 % |

¹ Temps de calcul openEMS seul, sans retouches (depuis le 19 décembre 9 h 49).

**Ce qui reste** : environ 115 cartes, au rendement mesuré de chaque type (l'hélice ne trouve une
résonance qu'une fois sur deux, et en demande donc 32 à elle seule) — de l'ordre de 12 à 15 heures
de fabrique sur une machine comparable.

**Examen anticipé** (les deux modèles jugés dès aujourd'hui, sans attendre les 20 cartes ; écart
restant sur des cartes qu'ils n'ont pas vues, à comparer à l'essai rapide seul) :

| Type | Essai rapide seul | Loi de puissance | Processus gaussien |
|---|---|---|---|
| F inversé | 8,4 % | 10,5 % | 9,1 % |
| F inversé à méandres | 9,4 % | 7,3 % | **6,2 %** |
| Monopôle | 8,4 % | 10,9 % | 12,7 % |
| Fente | 9,5 % | 10,5 % | 9,6 % |
| Brin | 5,5 % | 10,2 % | 6,6 % |
| Hélice (4 cartes) | 2,7 % | 0,6 % | 0,5 % |
| Patch | 5,7 % | 9,9 % | 6,6 % |

Le processus gaussien fait mieux que la loi sur six types sur sept, mais seul le F inversé à
méandres bat déjà l'essai rapide (l'hélice, sur 4 cartes, ne compte pas). Avec si peu de cartes,
les modèles apprennent encore leurs particularités plus que la loi ; seules davantage de cartes
diront s'ils y arrivent.

**Deux fabriques sur le même Mac** : 0,50 simulation complète par minute contre 0,51 pour une
seule (26 minutes mesurées contre 45) — les deux calculs se partagent la mémoire de la machine et
ne vont pas plus vite ensemble. Un second PC, lui, double le rythme.

**Changements de la journée** : la fabrique ne fait plus de retouches (22 minutes par carte
avant, 6 à 7 après) et, depuis le dernier envoi, ne calcule plus le rayonnement (moins d'écriture
sur le disque). Vérifié le 20 décembre sur le MIFA Cypress de 0,8 mm : avec ou sans calcul du
rayonnement, le même S11 au dixième près (2,466 GHz, bande 188 MHz, −23,4 dB), en 6,7 minutes au
lieu d'une dizaine.

## Le journal repart de zéro (25 décembre 2026)

La maille d'openEMS a changé : elle suit la largeur des pistes et se cale sur leurs bords. **Aucune
ligne d'avant n'apprend plus** : chacune a été reposée, puis maillée par l'ancien et le nouveau moteur.
Les 945 essais rapides changent tous de grille. Or un exemple est un couple (essai rapide, simulation
complète) : il n'en reste donc aucun d'entier, et les mélanger aux nouveaux apprendrait l'écart entre deux
outils au lieu du biais de l'essai rapide. Les lignes restent dans le fichier, pour mémoire ; l'outil les
ignore (`v` 1 à 4 ; la maille a encore été corrigée le 26 décembre) et la page de suivi repart à zéro. Aucun modèle n'était actif : rien n'est perdu
pour les recherches, qui font comme avant.

**Avant de relancer** : mettre l'outil à jour (bouton « Mettre à jour », ou `git pull` puis redémarrer).
C'est le moteur qui écrit la version de sa maille (`v: 5` depuis le 26/12/2026), pas la page : un exécutable
resté ancien écrit des lignes d'une version plus basse, qui n'apprennent rien. Si la page de suivi reste à 0 simulation alors que la
fabrique tourne, c'est cela. Un essai rapide coûte environ 10 à 25 % de cellules de plus qu'avant, une
simulation complète autant ou un peu moins.

## Journal réparé (23 décembre 2026) — avant la maille du 25 décembre

Le F inversé apprenait mal parce que ses exemples étaient faux : openEMS ignore sans le dire un via
qui passe entre les lignes du maillage, et l'antenne était simulée **sans son court-circuit**. En
reconstruisant le maillage de chaque ligne : 45 % des essais rapides du F inversé, 87 % de ceux du
patch, 13 % de ceux de la fente et du F inversé à méandres (et 39 des 47 simulations complètes du
patch). Monopôle, brin et hélice n'ont pas de via : rien à refaire.

Les 233 lignes fausses ont été resimulées à la même place, et 56 finalistes ont reçu un essai rapide
à leur propre forme, qui mesure le biais directement. Les lignes contrôlées ou refaites portent
`v: 3` ; pour ces quatre types, l'apprentissage ignore les autres. **Mettre l'outil à jour avant de
relancer la fabrique** : une version plus ancienne écrit des lignes `v` 1 ou 2, qui ne servent pas.

| Type | Exemples / cartes | Essai rapide seul : avant → après | Meilleur modèle : avant → après |
|---|---|---|---|
| F inversé | 72 / 25 | 15,6 → 13,0 % | 14,3 → 11,6 % |
| F inversé à méandres | 44 / 19 | 12,3 → 9,5 % | 6,5 → 8,3 % |
| Fente | 51 / 18 | 19,8 → 19,9 % | 21,9 → 20,5 % |
| Patch¹ | 40 / 15 | 8,6 → 4,0 % | 10,1 → 4,6 % |

¹ « Avant » mesuré sur 22 exemples seulement, le côté du pavé manquant aux autres ; il a été retrouvé
par le nombre de cellules de chaque ligne.

Aucun modèle n'est encore actif : le F inversé corrige 10 % de l'écart, il en faut 20 ; aux autres il
manque des cartes. La fabrique continue donc de servir un type qui a ses 60 exemples mais rate
l'examen (avant, elle le sautait).

## Antennes de référence (20 décembre 2026)

> Refait le 25 décembre sur la nouvelle maille : l'IFA reste à −1,3 %, mais le MIFA de 0,8 mm passe
> de +1,1 à −3,5 % ; l'ancien chiffre n'était pas convergé. Détail et réserves dans le README.
> Le gain est relu lui aussi, tout autour de la carte et non plus dans deux plans : MIFA 1,5 à 1,7, IFA 1,4 dBi.

Deux antennes publiées **et mesurées** par Cypress (Infineon, note AN91445), simulées par l'outil à
leurs cotes exactes : le seul contrôle extérieur du calcul (`?salve=reference`, détail dans le
README). Fréquence et gain tiennent — les trois cas dont la note écrit toutes les cotes tombent à
±1,1 % de 2,44 GHz, les gains à 0,2 dB (MIFA 1,6–1,8 dBi pour 1,6 ; IFA 1,1 pour 1,1). **Aucun
réglage du simulateur n'est donc corrigé** : la vérité dont la fabrique se sert est la bonne. La
bande sort plus étroite que celle de la note (18 à 47 %), mais les cartes nues de la même note (figure 25)
n'ont que 30 à 95 MHz de bande : rejouées dans la validation fabricant du README.

**Ajusté pour la fabrique** : une carte sur deux est une deux couches de 0,4 / 0,8 / 1,0 / 1,2 /
1,6 mm (la plage de la note) ; l'autre une 4, 6 ou 8 couches du catalogue (FR-4 1,6 et 1,0 mm,
hybride RO4350B), où l'antenne travaille contre la couche 2, à 0,15–0,5 mm. **L'effet est grand** :
le même F inversé à 5,5 GHz résonne à 4,52 GHz sur une deux couches de 1,46 mm et à 6,39 GHz sur
une six couches de même épaisseur (masse à 0,25 mm) — le court-circuit et le port descendent
jusqu'à la masse, 1,46 mm d'un côté, 0,25 de l'autre. Le modèle appris voit donc maintenant cette
distance (trait `ln h masse`), en plus de l'épaisseur totale.

**Étude de maillage (21 décembre)** : trois mailles sur deux de ces antennes. Notre maille lit la
fréquence environ 2 % trop haut (IFA : 2,420 GHz pour 2,362 extrapolé) ; l'affiner n'élargit pas la
bande. Détail dans le README.

**Pas encore fait** : la recherche ne sait pas loger une antenne dans une zone aussi compacte que
celles de Cypress (7,2 × 11,1 mm pour le MIFA, 4 × 20,5 mm pour l'IFA) — elle demande 14,7 mm de
profondeur pour son MIFA. Ses pistes (un vingtième de quart d'onde) et son écart minimal entre
brins (deux largeurs) sont plus prudents que ce que Cypress fabrique (0,5 mm, 1,25 largeur) et
que la simulation vient de valider. Tant que ce n'est pas repris, la fabrique ne tire pas de
zones plus petites : ses cartes ne trouveraient aucun candidat.
