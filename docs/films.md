# Exploitation de l’atelier 3D

Les commandes de films utilisent le même serveur, les comptes d’administration, le stockage privé, la file d’e-mails et le webhook Stripe existants. La fabrication reste manuelle. Le serveur ne transmet ni le prénom ni le dessin à un générateur. L’atelier n’envoie rien à un service d’IA.

## Recette isolée

1. Utiliser une base et des volumes de recette indépendants. Sauvegarder la base et les médias avant migration. En mode migration automatique, le processus charge aussi le fichier 012. En production avec migration manuelle, appliquer le SQL depuis la racine du projet, même si la version précédente du fichier 012 a déjà été appliquée. Le script met à jour uniquement le tarif de lancement du film à 4,99 € TTC. Il conserve les montants des commandes passées et les prix des autres produits.

   ```sh
   docker compose exec -T database psql -v ON_ERROR_STOP=1 -1 -U makeyourstory -d makeyourstory < db/012-film-studio.sql
   ```
2. Sur le dépôt complet, installer avec Node 24 et `npm ci`, puis exécuter `node --test tests/films.test.mjs` et la suite habituelle. Le test simulé n’utilise aucun compte Stripe réel.
3. En recette uniquement, configurer les clés Stripe de test, son webhook signé à `/webhooks/stripe`, les adresses de recette et les trois paramètres `FILM_STUDIO=true`, `FILM_CHECKOUT=true`, `CHECKOUT_ENABLED=true`. S’assurer que les pages de conditions, de confidentialité et de rétractation correspondent à cette offre et que les notifications du marchand sont configurées. Le produit reste inactif dans l’ancien catalogue. Ne pas l’activer depuis les paramètres des invitations.
4. Vérifier que `GET /films/config` indique 499 centimes en euros. Tester une commande fictive, l’annulation, la reprise, le paiement accepté, la duplication d’un webhook, le remboursement, l’accès invité refusé à l’administration, la livraison et l’expiration. Vérifier les règles du proxy pour les MP4 de 250 Mio maximum avec marge pour le formulaire. Le volume de médias et la base doivent rester privés et persistants.
5. Pour suspendre les ventes, désactiver `FILM_CHECKOUT` et redémarrer l’application. Les transactions déjà initiées, le webhook, les liens privés et les accès précédents restent disponibles. Les sessions Stripe déjà ouvertes peuvent aboutir. Pour remettre la vitrine précédente, désactiver aussi `FILM_STUDIO` sans effacer les commandes.

## Chaque film

- Depuis `/admin/films`, télécharger un dessin après confirmation du règlement de la commande et vérifier le prénom. Le délai cible est de 72 h à compter du paiement. Les notes et justificatifs restent dans l’administration habituelle.
- Préparer le film, contrôler sa prononciation, le son et l’image Full HD avant de le sélectionner. Le serveur contrôle le type MP4, la taille et la commande. Il ne valide pas automatiquement la qualité ou la résolution du montage.
- Confirmer la livraison. La file d’e-mails enregistre une notification avec lien privé à durée limitée. Vérifier la file en cas d’erreur d’envoi. Ne jamais copier le lien personnel dans des journaux, un dépôt ou une publication.
- Le téléchargement se fait sans compte. Toute personne disposant du lien complet peut télécharger la vidéo pendant 30 jours. Le jeton passe par le fragment du navigateur et un POST. Un remboursement total bloque l’accès.
- Le traitement périodique efface les fichiers et le prénom à l’expiration ou après remboursement total. Les tentatives abandonnées ou sans session sont purgées au-delà de 24 h. Les paiements en attente de confirmation doivent être rapprochés dans Stripe si le webhook n’a pas abouti. Traiter manuellement les retards, les demandes de suppression et les copies locales du studio. Les documents de transaction suivent les règles existantes.
