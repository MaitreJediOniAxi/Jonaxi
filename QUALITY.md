# Protocole qualité JONAXI

Applicable à Onicron et Axicron.

- Version fonctionnelle V1.47 → V1.48 ; correctifs V1.471, V1.472… (au-delà de neuf, utiliser un suffixe .10 explicite pour éviter les ambiguïtés).
- Avant modification : lire la version et les derniers commits, identifier le périmètre validé et les risques, conserver le SHA de retour arrière.
- Avant publication : contrôler syntaxe Worker et script navigateur, tester les fonctions modifiées et les erreurs, vérifier sécurité Face ID/session, absence de secrets, coûts et non-régression des modules. Contrôler le rendu mobile et la lisibilité. Ne pas modifier le design validé sans accord.
- Publication : privilégier branche de test et contrôles automatisés avant fusion ; numéro visible cohérent, commit documenté, relire le contenu publié.
- Après publication : vérifier le déploiement Cloudflare et réaliser un test réel. Ne jamais confondre code relu, test exécuté et validation production. Si un contrôle indispensable est inaccessible, bloquer la qualification et signaler le contrôle manquant ; demander au Maître uniquement les tests nécessitant son accès.
- Bilan en trois lignes : version, contrôles réellement réussis, blocages/restes à tester. En cas de régression, retour arrière vers le dernier état validé, sans écraser les changements concurrents.
- Aucun service payant sans accord explicite. Aucun secret dans les journaux ou GitHub.

## Gouvernance des versions — validée le 12 décembre 2026

- V1.471 → V1.472 : correctifs immédiats ; V1.470 → V1.480 : fonctionnalités qualifiées ; V1.400 → V1.500 : consolidation mensuelle si justifiée ; V1.500 → V1.600 : évolution technologique significative après revue trimestrielle ; V2.000 : rupture majeure, validation explicite du Maître Jedi. Aucun incrément artificiel ni retour à un numéro inférieur.
- Veille hebdomadaire IA, API, automatisation, sécurité ; revue mensuelle performances et consolidation ; audit trimestriel architecture et innovations ; revue stratégique annuelle.
- Cycle : veille, analyse conjointe bénéfices/coûts/risques, développement isolé, qualification, publication et contrôle production.
- Qualification : 100 % des tests critiques réussis, aucune anomalie bloquante ni régression connue, mobile et confidentialité vérifiés, retour arrière opérationnel, aucun surcoût non autorisé.
- Onicron : architecture, développement, pilotage. Axicron : veille et contrôle indépendant. Maître Jedi : arbitrage majeur et financier. JONAXI : centralisation et suivi opérationnel.
- V2 : objectif orchestration des agents, dialogue naturel, mémoire partagée, autonomie et supervision. Ces capacités restent à développer et qualifier.
