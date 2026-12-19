# Conseil TEST : commande réelle de lecture
Le pilote lit uniquement le ticket GitHub public #33 de JONAXI. Le navigateur
affiche l'accusé durable et le résultat dans le même fil ; un nouvel appui, la
réouverture et un rafraîchissement ne déclenchent pas une deuxième lecture.
Aucun texte libre, jeton GitHub, droit d’écriture GitHub ou historique transmis.
Le pilote ne constitue pas un raccordement des instances ChatGPT Axicron/Oni.

## Contrôle
- `node council-github-pilot.test.mjs` : HTTP local, SQLite, faux fournisseur, refus d'accès et déduplication.
- `node council-github-pilot.test.mjs --live` : même parcours, vraie réponse de GitHub.
- Contrôle du 19 décembre : accusé 19 ms, résultat réel 4,461 s, une lecture et aucun doublon. Mesure cloud via HTTP local, pas depuis l’iPhone.

## Activation TEST seulement
Le drapeau est absent par défaut. Ne pas modifier le Worker de production.
Dans la base distincte `P0_COUNCIL_GRANTS` de TEST, appliquer
`p0-council-github-pilot.sql`. Établir un droit court pour la seule Action
`ACT-RECETTE-CONSEIL-GITHUB-33` et le seul appareil propriétaire déjà vérifié.
La connexion Face ID renouvelle le droit existant ; elle n'en crée pas.
Activer `P0_COUNCIL_GITHUB_READ=true` seulement sur TEST et vérifier que
l'accès anonyme est refusé. Après recette, révoquer le droit et désactiver le drapeau.

Chemin de recette : `/actions/council/github-pilot`. Se connecter avec Face ID,
puis toucher **Lire le ticket GitHub #33**. Attendre l'accusé et le résultat
GitHub dans le fil. Rouvrir la page : même résultat, aucun nouvel appel. Oni
vérifie indépendamment le reçu, le résultat et l’absence de doublon.
