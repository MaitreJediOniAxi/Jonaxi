# Conseil Jedi — pas de deuxième bus

Garder un seul historique et un seul curseur de reprise par client. Cloudflare TEST
porte le log SQLite et le flux SSE ; Notion reste la passation humaine et le journal
de preuves, jamais un deuxième transport. Les octets de fichiers restent en registre
distinct, en quarantaine sans dérogation. Ne pas attendre les quatre agents pour
recetter le client iPhone, mais ne pas confondre deux clients de test et deux agents réels.

Premier raccordement candidat, éteint par défaut : page et route même origine sur
jonaxi-test. Réutiliser le cookie de session existant du TEST et la vérification
serveur à chaque lecture. L'import de route ne touche ni au login ni à l'inscription
Face ID. Pour la configuration TEST uniquement, ajouter une référence privée à la
classe CouncilLedger du Worker jonaxi-council-p0-test : binding P0_TEST_LEDGER,
class_name CouncilLedger, script_name jonaxi-council-p0-test. Pas de nouvelle
migration sur le Worker qui consomme la liaison. Aucune liaison parallèle avec PROD.
Éviter de repointer la branche de TEST partagée : intégrer une modification
strictement additive lors du créneau isolé ou coordonné. Aucun avatar privé dans Git.

Client Safari : une connexion EventSource, reprend avec Last-Event-ID. Un clic
d'envoi porte un identifiant unique. Réessayer volontairement avec le même ID si
l'accusé est incertain. Seul l'événement confirmé est rendu ; aucun doublon optimiste.
Une page de prévisualisation hors ligne n'implique aucune recette iPhone.

Agents : un message explicitement destiné à un agent est livré à son adaptateur
officiel, qui signe le résultat et l'ajoute au même fil avec l'identifiant de
corrélation. Un seul traitement par (message, agent) ; une réponse ne relance pas
automatiquement tous les autres. Aucun appel de fournisseur sur données réelles,
aucun remboursement ou facturation, aucun droit supplémentaire avant cadrage.
L'accusé manuel Notion d'Oni ne vaut pas une invocation. Chronométrer séparément
ouverture TLS, livraison sur connexion ouverte et réponse de chaque agent.
