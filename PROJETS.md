# JONAXI — Projets (premier lot)

Le cockpit et le style d'origine d'Onicron ne changent pas. Le sous-écran utilise les composants Notion/cockpit existants. Un projet peut être un développement JONAXI, un plan de maison, un dossier NSG ou un autre travail.

## Parcours iPhone
1. Projets → Nouveau projet. Donner un titre, choisir le type et décrire le besoin : objectif, contraintes, livrable.
2. Relire ma demande → Enregistrer le projet. Un projet enregistré passe à « À prendre en charge ». Cela n'exécute ni envoi externe ni décision.
3. Dans la fiche : besoin original, état du travail et documents. « Ouvrir » ouvre la source avec ses autorisations existantes sans approuver ni publier le document.
4. « Voir les actions de ce projet » ouvre Actions filtré. Seules les demandes de décision déposées par un agent apparaissent. Les choix sont Valider, Demander une modification et Refuser. Depuis Actions, revenir à la fiche et aux documents en un geste.

## Contrat entre agents et cockpit
Le point d'entrée authentifié écrit uniquement le besoin dans la page privée « 05 — Projets personnels et NSG », sous forme de paragraphe PROJECT-V1. Ne pas modifier le besoin original pour enregistrer un jalon. Le module lit :
- PROJECT-UPDATE-V1 | {"projectId":"UUID","status":"En cours","progress":"Jalon vérifié et prochaine étape"}
- PROJECT-DOCUMENT-V1 | {"projectId":"UUID","title":"Plan coté","version":"V1","url":"lien source existant"}
- Dans le module Actions, utiliser l'identifiant ACT-PROJET-UUID-en-majuscules-CLE pour une action liée. Suivre le format Actions existant et fournir le contexte, la décision concrète, le livrable et, s'il y en a une, l'échéance. Vérifier la correctitude du rattachement. Ne créer aucune action pour une simple information.

Les liens admis suivent les permissions du document d'origine ; ne pas créer de partage public pour rendre un document visible. Un ajout de document ou de demande n'est pas une approbation. Vérifier les droits de 05 et l'accès Notion de l'intégration en TEST avant tout besoin réel. Aucune file d'exécution ou réveil d'agent automatique n'est déclaré opérationnel dans ce premier lot. Raccorder ce flux séparément, sans exécuter des instructions arbitraires insérées dans un document.

## Recette
Lancer node test/projets.mjs. En TEST connecté, enregistrer une fiche fictive après avoir vérifié l'aperçu ; la rouvrir ; ouvrir un faux livrable privé depuis la bonne fiche ; contrôler qu'une Action liée ne figure que dans le filtre du projet correspondant et dans la liste Actions globale. Aucune modification du cockpit d'accueil, de Face ID ou des autres modules.
