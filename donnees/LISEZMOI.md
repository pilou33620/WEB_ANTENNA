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
3. **Double-cliquer sur `fabrique.cmd`.** Il démarre l'outil sur le port 8733, puis ouvre :
   * `http://localhost:8733/suivi.html` — le suivi, relu toutes les minutes ;
   * la fabrique elle-même (300 cartes, une graine nouvelle à chaque lancement).

   Le premier lancement télécharge l'outil et mesure la vitesse du poste : quelques minutes avant
   que les pages s'ouvrent. Tant que l'outil tourne, le PC ne se met pas en veille (sans toucher aux
   réglages d'alimentation). Le journal est écrit **ici même**, dans `donnees\`.
4. **Pour arrêter** : le bouton « Arrêter » de la page, puis fermer la fenêtre noire.

## Rapporter les résultats

Le journal étant dans le dépôt, il suffit de le pousser :

```
git add donnees/journal-simulations.jsonl
git commit -m "Fabrique : cartes du PC du bureau"
git push
```

Si l'autre poste a poussé entre-temps, `git pull` d'abord : deux journaux qui ont grandi chacun de
leur côté se réunissent en gardant les lignes des deux (chaque carte porte sa propre empreinte,
rien ne se mélange). Sur le Mac, l'outil lit le journal dans `~/Documents/Antennes openEMS/` : y
copier celui-ci, ou lancer l'outil avec `--projets <ce dossier donnees>`.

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
sur le disque ; le S11 n'en dépend pas, d'après le code — pas encore comparé sur une vraie
simulation).
