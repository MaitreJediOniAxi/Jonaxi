# File de développement JONAXI
Source : ticket #1, QUALITY.md, PILOTAGE-TACHES-001.
Une tâche à la fois par branche ; preuve = SHA + test exécuté. Aucun déploiement sans qualification.
| Lot | Priorité | Critère de réception | État |
|---|---|---|---|
| T01 Dialogue | P0 | Original intact, reformulation distincte, accusé réel du destinataire | À faire |
| T02 Registre | P0 | Identifiant stable, responsable, statut, dates, résultat, aucune duplication | À faire |
| T03 Bouton Tâches | P0 | Design Actions conservé, compteur des tâches ouvertes réel | À faire |
| T04 Veilles | P1 | Rapport Axicron reçu dans Veilles, source et date | À faire |
| T05 Résumé | P1 | Changements utiles uniquement, tri et développement inclus, sans doublons | À faire |
| T06 Gemma | P1 | Réponse synthétique réelle en TEST, aucun coût | Bloqué : binding à confirmer |
| T07 Messagerie | P2 | Consultation et suivi sans action destructive | À faire |
| T08 Agenda | P2 | Échéances réelles, droits vérifiés | À faire |
| T09 Projets | P2 | Jalons et état vérifiés | À faire |
| T10 Synchronisation | P2 | Accusés réels, reprise idempotente | À faire |
Chaque passage : choisir le premier lot réalisable, écrire code/tests, relire SHA, exécuter contrôles, consigner résultat et poursuivre. Contrôle indépendant Axicron avant qualification. Actions reste réservé au Maître.

- 13/12 12h40 : base main V1.49.11 `867fb2f`, lot pièces jointes isolé `fix/mail-attachment-regression-14911`, test Worker complet `40df3fb`, raccord CI `e0034b8` relu. CI push pas encore visible ; aucun résultat de test revendiqué. Prochain lot : lire CI, vérifier association exacte (y compris noms dupliqués), fichier réel TEST et iPhone. Aucun déploiement. Veilles et Projets déjà publiés par Axi selon Conseil, ne pas rejouer.
