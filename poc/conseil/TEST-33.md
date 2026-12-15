# Qualification Onicron · #33

Branche isolée de P0 5098aa7. Node 24, Codex CLI avec App-server et session
ChatGPT déjà autorisée pour la génération. Depuis poc/conseil, exécuter

    node council-transport.test.mjs
    node council-entry-files.test.mjs
    node conseil-agent-live.mjs

La troisième commande sollicite le modèle. Chaque lancement crée un fil
Codex distinct et un UUID fictif. Le rôle oni est réservé au test dans ce
Conseil local éphémère. Le transport P0 utilise SQLite et POST/SSE en mémoire
avec identité de test injectée. Aucun port ouvert, aucun accès au Conseil
hébergé. La base temporaire est supprimée en sortie, le fil synthétique
reste dans le stockage natif Codex. Ne jamais injecter de données privées.

Le message contient seulement la référence et une question. Les trois valeurs
attendues proviennent des instructions du fil. Seule une réponse du modèle
validée est publiée. Pour qualifier, exiger une sortie zéro et PASS après
réception SSE, réouverture SQLite et redémarrage App-server, reprise du
même fil avec un tour et sa réponse, réessais identiques et rejet du conflit.
Ce contrôle couvre la déduplication du journal, sans garantie d’exécution
unique du modèle en cas de panne entre génération et publication.

## Résultat Cloud · Node 24.22.3 · codex-cli 0.172.0-alpha.2

163 assertions transport et 27 assertions accès/fichiers réussies.
Génération bloquée. Extrait expurgé de la tentative de diagnostic avant
simplification du journal d’erreur (code de sortie 1).

    account/read chatgpt
    TEST thread 01a279d3-4cc3-7641-beae-f420975302d0 message a15b0158-9f8e-4977-9d10-e5a3e2d5b551
    P0 SSE master 1
    turn/start 01a279d3-4f0b-7ea2-a634-82940e5d2689
    runtime error unauthorized Your access token could not be refreshed [...] Please sign in again.
    P0 restart: retry 200, SSE [1], no reply
    account/read chatgpt
    thread/resume same id, turns 1
    Error: turn failed

Il faut un runtime dont la session ChatGPT existante autorise turn/start
jusqu’à la génération. La présence du compte ne suffit pas. Mémoire fournie,
restitution et reprise après réponse non qualifiées. Aucune migration.
