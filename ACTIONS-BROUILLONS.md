# Actions — relire un e-mail avant de décider

TEST : ouvrir Actions puis « Relire le brouillon fictif ». La fiche montre De, À, Objet et tout le texte. Les trois décisions sont Valider le texte, Demander une modification et Refuser. Elles sont simulées, ne modifient pas Notion et ne déclenchent jamais un envoi ou un classement. Pour rejouer un test, rouvrir Actions.

En production, après qualification, le bloc d’action dans 02 ne contient que le titre neutre, l’état et la référence « Brouillon privé : UUID-du-bloc ». Le texte et les adresses restent dans la page privée 01 Messagerie. Le brouillon est un paragraphe MAIL-DRAFT-V1 suivi de son objet JSON actionKey/from/to/subject/body. Le serveur vérifie les deux parents Notion et le même identifiant ACT-DRAFT-* avant de le montrer. Ne pas publier de vrai brouillon en TEST ni élargir le partage Notion pour l’afficher.

L’état Approuvé signifie texte relu, pas message envoyé. Une nouvelle version doit être relue ; sa révision est comparée avant écriture. Une action d’envoi séparée, avec accord explicite sur ce texte et ces destinataires, reste nécessaire. Aucune automatisation d’envoi ne lit les décisions de ce lot.
