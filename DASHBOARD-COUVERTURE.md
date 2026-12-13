# Qualifier le périmètre avant le score global

La référence du 13 décembre 2026 contient 24 domaines et ne sert pas au calcul
des jalons. Le registre Projets accessible à 22 h 52 Paris contient 25 demandes
uniques, dont 13 rattachées à 6 clés de module et 12 sans clé de module. Cette
lecture ne constitue ni un dénominateur ni un inventaire exhaustif du travail.

## Prochaine tranche : catalogue versionné

- Identifier chaque lot livrable par une clé stable et ne l'attribuer qu'une
  fois. Un même projet peut avoir plusieurs lots, mais une dépendance n'est pas
  un second lot. Afficher le propriétaire seulement s'il est explicitement
  connu.
- Exiger une correspondance validée entre les domaines de la référence et les
  zones de Projets : `messagerie` ne devient pas automatiquement `icloud` et
  `veilles` n'est pas un portefeuille unique (moteur et veilles thématiques
  distincts). Ne pas forcer de rattachement pour les demandes sans module.
- Distinguer « non cadré » et « cadré, aucun jalon prouvé ». Seule la deuxième
  situation peut compter comme zéro par un barème déclaré. Une liste partielle
  doit afficher la couverture sans extrapolation. Chaque changement de liste
  ou de poids crée une nouvelle version ; aucun delta entre versions.
- Historiser d'abord les observations horodatées pour le lot pilote. Un échec
  ou une recette à revoir n'accorde pas les points de recette. Ne pas déduire
  de la version servie une validation du parcours sur un iPhone authentifié.

## Tests attendus avant raccordement

Deux lots avec une cible identique mais des dépendances différentes, identifiant
dupliqué entre domaines, domaine non cadré, lot cadré à zéro, preuve seulement
technique et changement de périmètre entre deux dates. Aucun score global quand
la couverture est incomplète. Aucun effet d'une phrase libre dans une fiche.
