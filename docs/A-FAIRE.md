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
  durée contre le temps maxi, le réaccord (f₀ à λ/12 contre maillage complet), et les longueurs de
  départ de la fente, du patch, du FPC et du LDS, qui sont des formules d'usage non recalées.

- [ ] **Relancer la fabrique sur la maille du 25/12/2026** (`fabrique.cmd`) : le journal d'avant ne sert
  plus, aucun modèle n'a d'exemple. Il en faut 60 de 20 cartes par type ([donnees/LISEZMOI.md](../donnees/LISEZMOI.md)).

- [ ] **Validation fabricant, ce qui reste** : la plus petite carte Cypress (AN91445, masse de 20 × 9,5 mm) sort
  5 % trop bas. Ses cotes sont lues sur une photo : il faudrait la carte, ou une mesure à soi, pour trancher
  (câble, maille, cuivre, épaisseur et εr écartés le 26/12/2026).
  L'AN043 est à −1,5 % depuis la maille v5 ; poser un condensateur dans la simulation reste à faire.
  **Pas validés, faute de mesure publiée exploitable** : une batterie, une antenne sans plan de masse contre un
  corps, l'ultra-large bande. Une très petite carte (moins de 25 mm) sort 3 à 5 % trop bas.
  Le gain sort sous la mesure sur deux petites cartes TI (DN007 −2,0 à −2,6 dB, DN024 à 868 MHz −3,7 dB) alors que la
  puissance rayonnée tient à 1 dB : le montage de TI est suspecté, il faudrait une mesure au montage connu.

La campagne de mesures du 22/10/2026 (six plans, relevés dans `mesures/`, bilan dans
[HISTORIQUE.md](HISTORIQUE.md), « Campagne du 22/10/2026 ») a tranché quatre lignes. Les
décisions du 23/10/2026 : ruban maillé fin par défaut, une petite campagne pour recaler le
patch, pas de seconde campagne pour le MIFA ni pour les facteurs.

- [x] **Antennes filaires recalées sur openEMS** (19/11/2026) : brin à 0,98 quart d'onde
  (`CON_BRIN_K`), hélice par `conHeliceLeff` (`js/22-antennes.js`). Le fil part en `Curve`,
  sans rayon. Reste à mesurer : un autre stratifié, une hélice hors de D 3 à 8 mm.
- [x] **Antenne 3D importée** (19/11/2026) : export « pour WEB_ANTENNA » dans WEB_3D, corps
  « ANTENNE … » reconnus à l'import, posés sur le port, contact vérifié par le modèle.
- [ ] **Recaler l'encastrement du patch sur le maillage fin** : la longueur l'est depuis le 26/12/2026
  (433 MHz à 5,8 GHz, FR-4 et RO4350B, à 0,3 % après recalage). Reste `PATCH_RBORD` : campagne « Recalage du patch »
  (bouton **📋 Campagne**). La fréquence est juste, mais l'adaptation s'arrête à −8 dB à 5,8 GHz sur RO4350B et à −8,6 dB à 433 MHz sur FR-4.
- [ ] **Retirer la campagne de mesures** une fois ce recalage rendu : le bouton
  « 📋 Campagne » (`index.html`), `js/39-campagne.js`, son style (`css/antenne.css`), sa
  section du banc (`test/banc-interface.js`, « Campagne de mesures ») et du README.
- [ ] **MIFA, défaut de `kd`** : avec un repli, `kd` ≈ 137 % donne 2,45 GHz (mal adapté,
  −5 dB) ; avec deux ou trois, la résonance reste au-dessus de 2,82 GHz jusqu'à `kd` = 160 %.
  *Bloqué : il faudrait `kd` au-delà de 160 % et une bande jusqu'à 4 GHz, campagne non lancée
  (23/10/2026).*
- [x] **Facteurs du dipôle, du monopôle et de l'IFA** (26/12/2026) : recalés sur FR-4 1,53 mm de 433 MHz à
  5,8 GHz, à 2,4 % près ([HISTORIQUE.md](HISTORIQUE.md), « Campagne du 26/12/2026 »). Sur un autre stratifié, seul
  le patch est vérifié ; un monopôle sur FR-4 0,8 mm sort 3,1 % trop bas.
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
