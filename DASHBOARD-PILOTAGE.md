# Tableau de bord d’avancement
Candidat isolé : calcul, vue et recette simulée. Aucun changement de route, de configuration ou de production.

La vue sera ouverte depuis État des travaux. Elle distingue une référence estimative conservée à poids égaux et un avancement calculé sur un périmètre versionné. Toute pondération de domaine et d’étape doit être explicite. À défaut d’étapes planifiées, un domaine reste visible à 0 % vérifié et « Étapes pas encore définies ». La recette reste nécessaire pour afficher 100 %. Proposition de barème par étape, à contre-vérifier avant mise en service : développement 35 points, TEST 25, PROD 25, recette 15.

Le modèle consomme seulement les jalons fournis par un vérificateur de confiance. Un texte, une estimation ou une URL syntaxiquement valide ne prouvent pas le travail. La prochaine intégration associera une source authentifiée et enregistrera le périmètre, les confirmations et révocations. Le calcul ignore une preuve hors périmètre, hors date ou précédant un prérequis, et refuse les doubles attributions. Les instantanés sont condensés par jour et semaine de Paris sans comparer directement des versions de périmètre différentes.

Contrôles :
- `node test/dashboard-progress.mjs` (aucun service nécessaire).
- Avec Playwright et Chromium installés : `node test/dashboard-mobile-smoke.mjs`. Des chemins installés séparément peuvent être définis avec PLAYWRIGHT_MODULE et CHROMIUM_EXECUTABLE. L’essai utilise des données fictives, ne lit pas Notion et ne déploie rien.
