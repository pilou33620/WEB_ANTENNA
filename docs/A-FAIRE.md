# À faire — fonctionnalités et bugs

Ce qui reste à coder dans WEB_ANTENNA, au 22/10/2026 : nouvelles fonctionnalités et bugs, rien
d'autre (les essais et mesures sont repoussés à plus tard) ; le carnet de mesures et de travaux d'avant, avec les limites connues et ce qu'on en a décidé, dans
[HISTORIQUE.md](HISTORIQUE.md).

## Bugs

Aucun bug connu ouvert (banc du 21/10/2026 : `python python/test/banc-openems.py`, 1053
vérifications passées ; aucun `TODO` ni `FIXME` dans le code).

## Fonctionnalités

- [ ] **Recette de la recherche automatique sur un vrai openEMS** (15/12/2026) : tout le lot
  (`js/40` à `js/45`) n'a tourné qu'avec le faux solveur. À mesurer sur une vraie recherche : la
  durée contre le temps maxi, le réaccord (f₀ à λ/12 contre maillage complet), et la longueur de
  départ du LDS, qui suit celle du film souple moins 7 % et n'a été simulée que dans un seul boîtier
  (2,4 GHz, plastique de 2 mm : −15,2 dB au pire, 30/12/2026 ; fente et film souple : réglés le même jour).

- [ ] **Relancer la fabrique sur la maille du 25/12/2026** (`fabrique.cmd`) : le journal d'avant a été vidé,
  aucun modèle n'a d'exemple. Il en faut 60 de 20 cartes par type ([donnees/LISEZMOI.md](../donnees/LISEZMOI.md)).

- [ ] **Antennes NFC, pour plus tard** (demandé le 30/12/2026) : 13,56 MHz est refusé et l'outil n'a aucune bobine. Une fonction à
  part, sans openEMS : la zone et la puce (sa capacité interne) donnent le nombre de tours, la piste, l'écart, l'inductance et le
  condensateur d'accord ; la bobine se dessine et s'exporte comme les autres motifs. À demander d'abord : la puce, la zone, le métal
  ou la batterie derrière. L'accord final se mesure sur la vraie carte.

- [ ] **Validation fabricant, ce qui reste** : la plus petite carte Cypress (AN91445, masse de 20 × 9,5 mm) sort
  5 % trop bas, et 4 % dans un second solveur en éléments finis (26/12/2026). Onze variantes (30/12/2026) : aucune cause
  seule, et rien à corriger sans fausser les cartes plus grandes ([HISTORIQUE.md](HISTORIQUE.md), « Campagne du 30/12/2026 »).
  La recherche relève donc de 4 % les fréquences d'une carte de moins de 25 mm (`rechPetiteK`), réglé sur trois cartes
  seulement ; à refaire avec une mesure à soi (« Comparer à ma mesure » relit un `.s1p` depuis le 30/12/2026, essayé sur des courbes
  simulées seulement).
  L'AN043 est à −1,5 % depuis la maille v5 ; poser un condensateur dans la simulation reste à faire.
  **Pas validés, faute de mesure publiée exploitable** : une batterie, une antenne sans plan de masse contre un
  corps (large bande retrouvée, creux déplacés). L'ultra-large bande concorde avec les éléments finis, pas avec la mesure publiée :
  le connecteur n'y est pas décrit. Une très petite carte (moins de 25 mm) sort 3 à 5 % sous la mesure.
  Le gain sort sous la mesure sur deux petites cartes TI (DN007 −2,0 à −2,6 dB, DN024 à 868 MHz −3,7 dB) alors que la
  puissance rayonnée tient à 1 dB : le montage de TI est suspecté, il faudrait une mesure au montage connu.

La campagne de mesures du 22/10/2026 (six plans, relevés dans `mesures/`, bilan dans
[HISTORIQUE.md](HISTORIQUE.md), « Campagne du 22/10/2026 ») a tranché quatre lignes. Les
décisions du 23/10/2026 : ruban maillé fin par défaut, une petite campagne pour recaler le
patch, pas de seconde campagne pour le MIFA ni pour les facteurs.

- [x] **Antennes filaires recalées sur openEMS** (19/11/2026) : brin à 0,98 quart d'onde
  (`CON_BRIN_K`), hélice par `conHeliceLeff` (`js/22-antennes.js`). Le fil part en `Curve`,
  sans rayon. Reste à mesurer : un autre stratifié, une hélice hors de D 2 à 8 mm.
- [x] **Antenne 3D importée** (19/11/2026) : export « pour WEB_ANTENNA » dans WEB_3D, corps
  « ANTENNE … » reconnus à l'import, posés sur le port, contact vérifié par le modèle.
- [x] **Recaler l'encastrement du patch sur le maillage fin** (26/12/2026) : longueur et résistance de bord
  (`patchRbord`), quatre stratifiés, 433 MHz à 5,8 GHz : −14 dB à 433 MHz, −18 dB ou mieux ailleurs.
- [x] **MIFA, longueur de départ** (30/12/2026) : `conMifaElec`, calée sur 42 simulations, à 2,4 % près de 433 MHz à
  3,5 GHz ; un MIFA étalé résonnait 7 à 18 % trop haut. Vérifiée sur Rogers, FR-4 0,8 mm et polyimide (3,5 % au pire).
  L'adaptation vient du court-circuit couché, étendu aux pistes larges. Dans un coin de carte, à 4 % près (30/12/2026).
  L'IFA droit et le bras haut à 5,5 GHz aussi. Reste : le bras haut sur 0,8 mm (+9 %).
- [x] **Facteurs du dipôle, du monopôle et de l'IFA** (26/12/2026) : recalés sur FR-4 1,53 mm de 433 MHz à
  5,8 GHz, à 2,4 % près ([HISTORIQUE.md](HISTORIQUE.md), « Campagne du 26/12/2026 »). Sur un autre stratifié, seul
  le patch est vérifié ; un monopôle sur FR-4 0,8 mm sort 3,1 % trop bas (la recherche le raccourcit).
- [x] **Patch, deux strates de plus dans `patchCorrRbord`** (23/10/2026) : FR-4 haute
  fréquence k = 0,246, RO4003C 1,524 mm k = 0,310. La loi devient 1/k = a(h) + b·tan δ : c'est
  l'épaisseur, pas les pertes, qui sépare RO4003C et RO4350B. Provisoire jusqu'au recalage.
- [x] **Patch, les 15 Ω inductifs au pied** (23/10/2026) : disparus. Au `y₀` du gabarit,
  −23,5 dB à 2,4496 GHz ; rien à reporter.
- [x] **Monopôle, la réactance de +16j** (23/10/2026) : `wr` n'en est pas le levier (+12j à
  × 0,6, +23j à × 2) ; le S₁₁ est déjà de −16 dB. Point fermé, `wr` inchangé.
- [x] **`AddMSLPort`, défaut ou option** (23/10/2026) : l'écart venait du maillage (le port
  localisé maillé fin monte à 2,468 GHz). Le ruban déclaré se maille désormais fin sous le port
  localisé ; le MSLPort reste une option, et son prolongement hors carte n'est plus à faire.
