# Réconciliation TEST / PROD — 13 décembre 2026

PROD : 4ef64ee01a3a2377a91b274b1132a5f8bafd0655. TEST avant fusion : 5900285bc82f6f6a628b0d42b54a14e628083d69. Ancêtre commun : 7b18f38a84b7a73bf692d18c321c08839bc4ea74.
Fusion de deux historiques, base de travail et comportement TEST conservés. Aucun reset. Aucun changement de main.

## Douze résolutions de conflit

| Chemin | Décision |
| --- | --- |
| `.github/workflows/qualification.yml` | Reprendre le contrôleur syntaxique PROD, qui s'applique aussi aux branches autorisées TEST. |
| `.github/workflows/release-functional.yml` | Conserver le déclenchement distinct de la recette de déploiement sur TEST ; la recette PROD reste inchangée sur main. |
| `worker.js` | Conserver les protections et la simulation TEST ; cockpit, Dialogue, dictée native et lecture des pièces sont déjà présents. Repère de preuve TEST. |
| `ACTIONS-BROUILLONS.md` | Garder les précisions TEST sur les rôles et les décisions. |
| `action-drafts.js` | Garder la simulation et les réponses TEST existantes. |
| `projects.js` | Préserver le stockage avec marquage TEST et le cloisonnement des reçus. |
| `test/actions-draft.mjs` | Conserver les assertions propres au parcours TEST, dont l’affectation du responsable. |
| `test/actions-recette-directe.mjs` | Conserver la validation locale simulée dans TEST. |
| `test/dialogue-aiguillage.mjs` | Conserver les frontières d’environnement du banc TEST. |
| `test/dialogue-intake.mjs` | Conserver le harnais de demande TEST et le refus hors mode requis. |
| `test/mail-followup.mjs` | Conserver les contrôles de suivi du cockpit TEST. |
| `test/veilles.mjs` | Conserver les assertions sur les marqueurs de présentation réellement servis en TEST. |

Les ajouts PROD sans conflit sont repris, hors `wrangler.jsonc` volontairement laissé strictement identique au TEST initial. `wrangler.test.jsonc` est également conservé. Un fichier de test ou de relais PROD présent dans le dépôt n’active rien : le Worker TEST ne l’importe pas et ne sert pas la route de relais PROD. Aucune valeur de configuration ou donnée n’est copiée entre les environnements.

Validation : contrôler les deux parents, l’absence de suppression de chemins TEST, les suites sur données fictives et la présentation mobile. Faire relire l’isolation avant de mettre à jour le pointeur TEST, sans force. Vérifier ensuite marqueur et protections sur les deux adresses. L’échec futur de la fusion automatique doit continuer à bloquer les conflits non revus.
