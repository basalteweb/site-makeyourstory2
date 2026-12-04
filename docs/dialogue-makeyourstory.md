# Dialogue MakeYourStory : recette privée

Le dialogue Joyeuses fêtes est indépendant du checkout et désactivé par défaut. Il travaille sur un brouillon autorisé, modifie des champs autorisés seulement, et conserve les deux emplacements photo. Il ne valide, ne publie et ne paie rien.

- Démo sans réseau ni clé : `MYS_DIALOGUE_TRANSCRIPTION=demo` avec `APP_MODE=test`. Le guide utilise alors une mécanique déterministe, annoncée dans l’interface.
- IA connectée en recette : fournir en privé côté serveur `MYS_DIALOGUE_TRANSCRIPTION=openai`, `MYS_DIALOGUE_OPENAI_KEY` et `MYS_DIALOGUE_MODEL`. Ne coller ni clé ni sortie sensible dans une conversation, un journal ou un dépôt. Une clé publiée doit être révoquée. Valider le modèle et une enveloppe de consommation avant exposition publique.
- La clé ne passe jamais dans le navigateur. Les photos, URL de médias, e-mails, QR et coordonnées de paiement ne sont pas transmis à l’IA. Le propriétaire voit un avertissement avant d’envoyer ses mots ; ne pas fournir d’informations sensibles. La réponse API est structurée, sans accès à des outils, avec `store:false` pour les réponses ; ce réglage ne signifie pas absence de tout traitement ou de toute rétention chez le prestataire.
- Activer l’IA sur la production exige en plus `MYS_DIALOGUE_PUBLIC_ENABLED=true`. Tester en privé avec une clé correctement provisionnée, puis vérifier consentement/information, modération appropriée, coûts et support avant d’ouvrir ce réglage.
- Recette fonctionnelle : raconter deux souvenirs, ajouter les deux photos, corriger seulement le deuxième en langage naturel, vérifier que les deux photos et le premier texte restent. Ouvrir tout l’aperçu avant paiement, puis refaire le même parcours sur mobile et desktop.
