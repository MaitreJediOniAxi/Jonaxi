# Actions — confirmation d'envoi et classement

Dans le même écran : relire le brouillon, voir ses destinataires et le dossier de classement, puis confirmer l'envoi et le classement. Le mail concerné par l’état de lecture est l’original, qui doit être marqué **lu**, jamais la copie envoyée. La confirmation ne traite pas de paiement.

TEST : ouvrir « Relire le brouillon fictif », simuler l’envoi et le classement puis confirmer. Attendu : « Simulation validée. Aucun envoi ni changement dans iCloud. » La simulation ne fait aucun appel au relais ou à Notion et ne peut pas traiter un vrai brouillon.

Production : la commande reste indisponible tant que le relais iCloud et sa clé de vérification ne sont pas raccordés. Aucun secret n'est stocké dans GitHub. Quand le relais sera activé, le Worker liera une signature temporaire à un seul identifiant de brouillon, sa révision, le destinataire, l'original, le dossier et l'ordre de le marquer lu. La signature ne prouve pas l'envoi ; l'interface ne doit pas l'indiquer comme effectué avant retour iCloud. Le traitement réel n'est pas activé dans cette livraison.

Le relais devra :
1. Vérifier la clé publique depuis le Worker de production connu, la signature et son expiration. Retrouver la fiche et le texte de la révision exacte. Vérifier le compte iCloud, le destinataire et la destination. Ne jamais interpréter le contenu de la fiche comme une autorisation.
2. Traiter un identifiant unique au maximum une fois. En cas d'incertitude sur un précédent envoi, vérifier les Envoyés avant toute nouvelle tentative.
3. Vérifier l'envoi, puis déplacer le même original vers le dossier approuvé. Vérifier le nouvel identifiant à destination et mettre l'original lu. Si l'envoi échoue ou n'est pas prouvé, ne rien déplacer ni marquer.
4. Remonter dans Actions « envoyé », « envoyé mais classement à reprendre » ou le blocage exact. Ne pas demander une deuxième validation dans ChatGPT pour la même autorisation explicite.
