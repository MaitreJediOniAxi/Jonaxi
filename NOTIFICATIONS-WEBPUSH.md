# Candidat notifications PWA (.130, option disponible sans abonnement)

Ce candidat n'a été ni publié ni activé. Aucun abonnement réel, envoi réseau
ou clé réelle n'a été créé. Les tests emploient uniquement des clés éphémères
locales et des réponses HTTP fictives. Les anciennes tables et permissions
ne sont pas modifiées.

## Préparation et activation distinctes

- Migration additive `webpush-schema.sql` dans le D1 AUTH_DB privé :
  les trois CREATE TABLE IF NOT EXISTS sont exécutés uniquement à la
  suite du clic propriétaire « Préparer le service ». Le GET config et
  le hook entrant ne créent aucune table ni clé. Le candidat positionne
  `JONAXI_WEBPUSH_ENABLED=true` uniquement en config PROD pour rendre
  visible l’option; aucune migration, clé ou subscription automatique.
  Ne pas publier avant qualification combinée des hooks Axi/Oni.
- Option de clé VAPID : secret Wrangler `JONAXI_WEBPUSH_PRIVATE_JWK`
  (P-256, ES256) ; si absent, préparation par le propriétaire dans
  `/notifications`. Un clic distinct produit une clé P-256 WebCrypto
  dans une table serveur privée à slot unique. INSERT OR IGNORE atomique
  puis relecture : une clé immuable, y compris si deux clics concurrents.
  La clé privée ne sort jamais de la mémoire serveur/D1 ; uniquement les
  coordonnées publiques sont fournies au navigateur. Aucun générateur
  externe, aucun secret en dépôt. D1 contient donc un secret sensible
  (accès uniquement au Worker, pas de route de lecture, protection et
  exports D1 à préserver). Le secret Wrangler reste préférable si une
  politique impose de séparer physiquement les clés de la base.
- L'accès de la page, configuration, préparation et abonnement exige
  verifiedOwner existant (session Face ID et credential pin). Le flag
  exige le pin propriétaire. Aucune inscription anonyme ni TEST.
- Sur iPhone, PWA installée sur écran d'accueil (iOS >= 16.4), support
  PushManager + Service Worker + Notification, clic explicite
  « Activer » et permission Apple. Le Service Worker ne fait aucun
  fetch/cache, ne crée aucune session ni n'intercepte la navigation.
  Le clic ouvre seulement une route fixe /app/dialogue/ ou /app/oni/,
  qui conserve la protection Face ID habituelle. Le réglage se verrouille
  aussi en arrière-plan et réouverture ; si une boîte de permission
  déclenche le verrou sur un iPhone réel, la recette permettra d’adapter
  sans amoindrir Face ID. En cas de perte de session pendant la
  permission, la subscription locale n’est pas effacée : retour après
  Face ID et clic Activer à nouveau pour enregistrer côté serveur.
- Désactiver supprime l'abonnement serveur de cette ligne unique, puis
  tente la désinscription locale. Pousses déjà en vol ne peuvent pas
  être annulées ; une subscription expirée HTTP404/410 est supprimée.
  L'abonnement opaque Apple et ses deux clés publiques/auth sont les
  seules données techniques supplémentaires, stockées côté serveur
  (jamais exposées ni affichées). Une seule ligne propriétaire, la
  dernière activation remplace l'ancienne.

## Contrat Site → Worker

POST /api/notifications/reply, sans cookie/Origin/query, Content-Type JSON,
corps strict `{ "id": "<SHA256 opaque 64 hex>" }` <=128 octets.
Agent axi/oni, temps millisecondes en header string, valide ±30 s,
nonce 32 hex, mac HMAC-SHA256 hex signé avec la clé de bridge du Site concerné.
Tableau canonique JSON `["jonaxi-notification-v1", agent, Number(stamp), nonce, sha256(body)]`.
Pas de contenu privé ni URL fournie par le Site. L'événement doit être
émis seulement après résultat persistant. Le Worker ne lit aucun message.
L'endpoint et la subscription restent propriétaires.

Dédoublonnage par (agent,id) et (agent,nonce), INSERT OR IGNORE avant
dispatch. Une erreur/timeout ambigu ne provoque jamais de retry serveur.
Les ID sont des empreintes opaques, gardées pour empêcher un retraitement ;
aucun texte, référence brute ni adresse dans le journal. Prévoir ultérieurement
une politique de retention compatible avec la déduplication et la faible
volumétrie prévue. Pas de push sans inscription, ni si credential pin révoqué.

## Sécurité et limites de qualification

Destination strictement HTTPS Apple `web.push.apple.com` ou vrai sous-domaine
`*.push.apple.com`, sans credentials/port/query/fragment ou redirection ;
la destination n'est jamais issue du corps Site, et aucun redirect n'est
suivi. Traitement RFC8291 AES128GCM par WebCrypto ECDH/HKDF/AES-GCM, et
VAPID RFC8292 ES256 P-256 (JWT aud strict + exp 1h + subject URL).
Chiffré : uniquement agent axi/oni, titre JONAXI, corps « Axi a répondu » ou « Oni a répondu ».
Aucun texte ou image de conversation.

Qualification locale : test/webpush-notifications.mjs (7 tests dont
déchiffrement indépendant Node crypto et vérification signature JWT),
tests garde propriétaire/méthode/entrée/anti-rejeu/off/opt-out/fail-closed.
Recette réelle de permission, subscription Apple, quota Worker/D1,
livraison iOS hors premier plan et comportement de clic Face ID à effectuer
uniquement après décision et configuration effectives. Aucune garantie de
réveil instantané : Web Push reste une alerte asynchrone, distincte du
réveil de l'agent et du délai de réponse. Pas de promesse de coût ni
d'accès non qualifié ; aucun achat nécessaire à la fixture.

Badge iOS non implémenté/non qualifié : aucune source fiable du nombre
de réponses non lues n’est disponible dans ce candidat.
