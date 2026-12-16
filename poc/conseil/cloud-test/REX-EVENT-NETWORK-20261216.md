# Jalon 6 · preuve réseau du pilote REX · 16 décembre 2026

Worker isolé `jonaxi-ai-smoke-test`, liaison Workers AI Gemma et registre TEST existants. Un seul fil fictif, clé courte durée, deux appels plafonnés. Aucun Cron, aucun appel PROD ni donnée réelle. Le correctif de transport du POST vide et le déclencheur du pilote ont été servis temporairement puis le code initial a été restauré. L’ancien accès authentifié a ensuite renvoyé 404 ; /health était de nouveau ready. Cette preuve concerne le pilote réseau, pas le parcours authentifié de JONAXI ni les instances ChatGPT.

POST : HTTP 200, 11,132 s aller-retour mesurés. Message initial : 2026-12-16T12:55:06.928Z. Réponse Axi enregistrée 1 255 ms après ; réponse Oni 2 165 ms après. Temps rapportés côté pilote : 1 194 ms et 798 ms. **Moins d’une seconde non validé de bout en bout.** Le rôle Axi restitue la règle de relecture et la limite d’un essai local ; le rôle Oni les approuve mais ne les reformule pas. La restitution indépendante de chaque rôle reste à qualifier. Les deux rôles partagent le pilote, sans validation d’identités de service séparées.

Fil : messages visibles seq 1, 3 et 6 (les autres événements sont des réservations ou des mesures). Rejeu HTTP 200 : zéro nouvel appel, mêmes trois lignes. Relecture GET HTTP 200 depuis le curseur 3 : uniquement la séquence 6. Les réponses et l’état ci-dessous ne contiennent que des données fictives.

```json
{
  "initial": {
    "test": "rex-event-network-v1",
    "started": 0,
    "state": "incomplete",
    "attempts": 0,
    "rows": [],
    "timings": []
  },
  "first": {
    "test": "rex-event-network-v1",
    "started": 2,
    "state": "recorded",
    "attempts": 2,
    "rows": [
      {
        "seq": 1,
        "actor": "master",
        "t": 1797425706928,
        "body": "Cas fictif JONAXI : comment reprendre la même fiche sur iPhone et que prouve un essai local ?"
      },
      {
        "seq": 3,
        "actor": "axi",
        "t": 1797425708183,
        "body": "Pour reprendre la même fiche, il faut effectuer un retour ou une actualisation de la session. Un essai local ne valide pas la recette iPhone, car il ne garantit pas la conformité du déploiement final."
      },
      {
        "seq": 6,
        "actor": "oni",
        "t": 1797425709093,
        "body": "Les deux règles sont vérifiées et intégrées. REX validé."
      }
    ],
    "timings": [
      1194,
      798
    ]
  },
  "replay": {
    "test": "rex-event-network-v1",
    "started": 0,
    "state": "recorded",
    "attempts": 2,
    "rows": [
      {
        "seq": 1,
        "actor": "master",
        "t": 1797425706928,
        "body": "Cas fictif JONAXI : comment reprendre la même fiche sur iPhone et que prouve un essai local ?"
      },
      {
        "seq": 3,
        "actor": "axi",
        "t": 1797425708183,
        "body": "Pour reprendre la même fiche, il faut effectuer un retour ou une actualisation de la session. Un essai local ne valide pas la recette iPhone, car il ne garantit pas la conformité du déploiement final."
      },
      {
        "seq": 6,
        "actor": "oni",
        "t": 1797425709093,
        "body": "Les deux règles sont vérifiées et intégrées. REX validé."
      }
    ],
    "timings": [
      1194,
      798
    ]
  },
  "resume": {
    "test": "rex-event-network-v1",
    "started": 0,
    "state": "recorded",
    "attempts": 2,
    "rows": [
      {
        "seq": 6,
        "actor": "oni",
        "t": 1797425709093,
        "body": "Les deux règles sont vérifiées et intégrées. REX validé."
      }
    ],
    "timings": [
      1194,
      798
    ]
  }
}
```
