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

## Où on en est (27 décembre 2026) : on repart de zéro

Le journal a été vidé : ses 1 668 lignes (160 cartes, 1 508 simulations du 18 au 23 décembre) venaient d'anciennes
versions de la maille et de la source du port, et l'outil les ignorait déjà. Un modèle apprend de combien l'essai
rapide se trompe : les mélanger aux nouvelles lui apprendrait l'écart entre deux outils. Aucun modèle n'était actif,
rien n'est perdu pour les recherches. L'ancien contenu reste dans l'historique git (`d574485`).

**Ce qu'il faut** : par type d'antenne, 60 finalistes simulés de 20 cartes utiles (une résonance trouvée). Au
rendement de décembre, environ 230 cartes pour les sept types, l'hélice en demandant 60 à elle seule. À 6 ou 7 minutes par
carte sur le Mac mini (M6, 12 cœurs), et 10 à 25 % de cellules de plus depuis : de l'ordre de 25 à 30 heures, en une ou plusieurs
fois. Deux fabriques sur le même Mac ne vont pas plus vite qu'une ; un second PC, lui, double le rythme.

**Avant de lancer** : mettre l'outil à jour, puis le redémarrer. C'est le moteur qui écrit la version de sa
maille (`v: 6` depuis le 26/12/2026) : un exécutable resté ancien écrit des lignes qui n'apprennent rien. Si la page de
suivi reste à 0 simulation alors que la fabrique tourne, c'est cela.

**Le disque ne s'use pas** : la fabrique ne calcule pas le rayonnement, une simulation écrit moins de 1 Mo.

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
