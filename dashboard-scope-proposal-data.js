// Draft acceptance criteria, not accepted scope or delivery evidence.
export default {
  "revision": "jonaxi-cadrage-propose-20261214-02",
  "state": "proposition-non-approuvee",
  "domains": [
    {
      "domainId": "architecture",
      "lot": "Réconciliation après une livraison",
      "criterion": "TEST contient le dernier commit PROD, préserve ses propres ajouts et sert son marqueur dédié",
      "reserve": "Livraison en PROD et égalité stricte des branches",
      "origin": "axi-proposition"
    },
    {
      "domainId": "accueil",
      "lot": "Cockpit mobile avec accès et état visibles",
      "criterion": "Sur petit puis grand écran, ouvrir État des travaux. Simuler ensuite une lecture partielle : l’heure du dernier relevé complet reste correcte, l’état devient « Relevé incomplet » et aucune disponibilité n’est inventée.",
      "reserve": "L’apparence du cockpit est distincte du fonctionnement de chaque module.",
      "origin": "oni-proposition-relue"
    },
    {
      "domainId": "actions",
      "lot": "Prendre une décision sur un élément de projet",
      "criterion": "Une décision enregistrée retire uniquement l'action concernée et conserve son historique ; aucun envoi",
      "reserve": "Les autorisations d'envoi et le tri du mail",
      "origin": "axi-proposition"
    },
    {
      "domainId": "dialogue",
      "lot": "Déposer une demande et retrouver la trace de prise en charge",
      "criterion": "Saisie originale conservée ; fiche exacte accessible ; pas d'action externe ni de prise en charge annoncée sans preuve",
      "reserve": "Un succès en TEST comme validation d'un parcours PROD",
      "origin": "axi-proposition"
    },
    {
      "domainId": "resume",
      "lot": "Synthétiser une évolution utile en une entrée liée",
      "criterion": "Décision nécessaire, lien de preuve et absence de doublon après seconde lecture",
      "reserve": "Les détails ou l'historique des veilles",
      "origin": "axi-proposition"
    },
    {
      "domainId": "projets",
      "lot": "Rattacher une demande à un module ou à un projet autonome",
      "criterion": "Une seule fiche canonique ; responsable et preuve vérifiables ; suivi visible sans modifier son statut",
      "reserve": "Le nombre de fiches comme mesure d'avancement",
      "origin": "axi-proposition"
    },
    {
      "domainId": "taches",
      "lot": "Liste des travaux avec responsable, prochaine étape et estimation",
      "criterion": "Une tâche fictive conserve son responsable, son statut et son échéance propre. Faire dépasser son temps estimé : elle passe à « estimation à réévaluer », sans devenir terminée ni changer d’échéance.",
      "reserve": "Ne pas compter les demandes ouvertes comme des tâches livrées.",
      "origin": "oni-proposition-relue"
    },
    {
      "domainId": "routines",
      "lot": "Fiche distincte pour chaque routine suivie",
      "criterion": "Deux contrôles fictifs distinguent une exécution réelle (heure, résultat, prochaine exécution) d’un simple déclenchement planifié. Un résultat manquant ne s’affiche pas comme réussi.",
      "reserve": "À ranger dans le projet Routines indépendant, sans modifier la cadence de test.",
      "origin": "oni-proposition-relue"
    },
    {
      "domainId": "icloud",
      "lot": "Parcours de lecture et préparation d’un classement",
      "criterion": "Sur un classement simulé, vérifier le même Message-ID et l’état lu après transfert, l’absence à la source et une seule copie à destination. Recomptage de deux dossiers sans doublon ; cas ambigu laissé en réception. iCloud Drive reste un parcours distinct.",
      "reserve": "Aucune suppression, aucun envoi, aucun droit de partage implicite.",
      "origin": "oni-proposition-relue"
    },
    {
      "domainId": "agenda",
      "lot": "Distinguer proposition et événement confirmé",
      "criterion": "Proposition visible sans création ; test distinct de la création réelle après autorisation",
      "reserve": "Les rendez-vous d'autres systèmes ou une invitation non autorisée",
      "origin": "axi-proposition"
    },
    {
      "domainId": "documents",
      "lot": "Bibliothèque de livrables liés à une fiche",
      "criterion": "Depuis une fiche autorisée, ouvrir la dernière version d’un document test et retrouver la précédente avec sa date ; un lien périmé est signalé, pas remplacé par un lien public.",
      "reserve": "Le stockage iCloud général est un autre lot.",
      "origin": "axi-proposition"
    },
    {
      "domainId": "administration",
      "lot": "Registre des démarches avec suivi",
      "criterion": "Une démarche fictive conserve son échéance et sa pièce justificative lors d’un passage À préparer → En attente → Terminé ; rien n’est transmis en cochant une étape.",
      "reserve": "Pas de démarche externe ou d’accès administratif par défaut.",
      "origin": "axi-proposition"
    },
    {
      "domainId": "finances",
      "lot": "Tableau des échéances et pièces à vérifier",
      "criterion": "Une échéance de test affiche date, montant et source ; une donnée manquante reste « à vérifier », pas 0 €. La validation d’un tableau ne déclenche aucun paiement.",
      "reserve": "Ni opérations ni conseil financier personnalisé.",
      "origin": "axi-proposition"
    },
    {
      "domainId": "contacts",
      "lot": "Répertoire consultable et dédoublonné",
      "criterion": "Deux fiches fictives homonymes ne sont pas fusionnées par leur nom seul ; les sources identifient le contact choisi avant une action.",
      "reserve": "Aucun accès supplémentaire ni synchronisation en écriture.",
      "origin": "axi-proposition"
    },
    {
      "domainId": "moteur-veille",
      "lot": "Collecte horodatée et dédoublonnée pour une veille pilote",
      "criterion": "Lancer deux collectes fictives sur une source autorisée. Un résultat inchangé n’est pas republié ; un changement est enregistré une fois dans Veilles, avec source et date de vérification.",
      "reserve": "Le moteur est séparé des veilles Harley, véhicules et immobilier.",
      "origin": "oni-proposition-relue"
    },
    {
      "domainId": "harley",
      "lot": "Fiche de suivi des opportunités",
      "criterion": "Une annonce réapparue est reliée au même lot lorsqu’un identifiant fiable la confirme ; rapport avec budget, date et prochaine vérification.",
      "reserve": "Ni enchère, ni achat, ni attribution à une autre veille.",
      "origin": "axi-proposition"
    },
    {
      "domainId": "automobile",
      "lot": "Fiche de suivi des recherches véhicules",
      "criterion": "Une offre fictive distingue loyer lissé, kilométrage et restitution ; critères incomplets signalés, source et date visibles.",
      "reserve": "Aucun devis, essai ou contrat déclenché.",
      "origin": "axi-proposition"
    },
    {
      "domainId": "immobilier",
      "lot": "Fiche de suivi des études et documents",
      "criterion": "Le dernier document lié est repérable, la date et la source sont visibles et une pièce « à confirmer » ne devient pas un engagement ou un avis réglementaire.",
      "reserve": "Projets de construction et prestations ne sont pas commandés.",
      "origin": "axi-proposition"
    },
    {
      "domainId": "facebook",
      "lot": "Veille à partir d’une source autorisée ou d’une fixture",
      "criterion": "Une nouveauté fictive liée à une source est signalée une fois ; le résultat indique si l’accès direct manque, sans publication.",
      "reserve": "Aucun accès aux données privées en dehors de l’autorisation.",
      "origin": "axi-proposition"
    },
    {
      "domainId": "linkedin",
      "lot": "Veille ou brouillon lié à une notification",
      "criterion": "Une notification fictive est associée à un brouillon non envoyé ; un doublon de notification ne crée pas une seconde action.",
      "reserve": "Ni acceptation, ni contact, ni partage sans demande distincte.",
      "origin": "axi-proposition"
    },
    {
      "domainId": "coordination",
      "lot": "Passation avec responsable et preuve",
      "criterion": "Un agent attribue un lot fictif avec un identifiant unique. L’autre accuse réception de ce même identifiant puis signe séparément une contre-vérification. Sans cette dernière, le statut reste « déclaré », et rien ne remonte dans Actions.",
      "reserve": "Ne pas attribuer du travail à Oni à partir d’une simple hypothèse.",
      "origin": "oni-proposition-relue"
    },
    {
      "domainId": "autonomie",
      "lot": "Reprise et escalade d’une tâche autorisée",
      "criterion": "Une tâche fictive reprend sans duplication après pause ; un blocage est tracé avec la prochaine étape et aucune activité verte ne persiste après expiration de la preuve.",
      "reserve": "Autonomie n’équivaut pas à de nouvelles autorisations.",
      "origin": "axi-proposition"
    },
    {
      "domainId": "claude",
      "lot": "Qualification d’un futur agent, sans intégration réelle",
      "criterion": "Une fixture identifie responsable et limites ; une demande hors périmètre est bloquée, sans envoyer de donnée externe ni créer de clé.",
      "reserve": "Intégration future à valider séparément.",
      "origin": "axi-proposition"
    },
    {
      "domainId": "memoire",
      "lot": "Registre versionné des décisions utiles",
      "criterion": "Une consigne récente de test remplace l’ancienne sur le même sujet ; la source, la date et la portée restent lisibles, sans rendre public le contenu.",
      "reserve": "Les résumés et discussions historiques ne sont pas automatiquement des décisions.",
      "origin": "axi-proposition"
    }
  ]
};
