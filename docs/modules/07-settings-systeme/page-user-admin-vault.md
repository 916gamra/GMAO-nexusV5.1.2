---
id: page-user-settings-admin-vault
groupId: 07-settings-systeme
groupTitle: Paramètres Système, Sauvegardes & Registre d’Audit
docType: page
audience: user
tabId: settings_admin
title: Portail à Double Clé, Compte Administrateur & Coffre-Fort Sécurisé
subtitle: Authentification Double Clé (Clé 1 + Clé 2), adaptation Solo Expert / Équipe Complète, coffre-fort chiffré et réinitialisation protégée
summary: Guide complet pour l'administrateur et les utilisateurs d'atelier : comprendre le portail de connexion à double clé, gérer la Clé 1 dans son onglet dédié, utiliser le portail en mode Solo Expert ou Équipe Complète et sécuriser le coffre-fort ainsi que la réinitialisation usine.
relatedTabs:
  - settings
  - settings_admin
  - utilisateurs
---

# 🔐 Guide Utilisateur : Portail à Double Clé, Compte Admin & Coffre-Fort (`#settings_admin`)

> **Module :** Sécurité, Authentification & Paramètres Système  
> **Public cible :** Administrateurs Principaux, Ingénieurs Maintenance (`Solo Expert`), Responsables d'Atelier et Utilisateurs.

---

## 1. Pourquoi un Portail à Double Clé (`Clé 1` + `Clé 2`) ?

Pour garantir qu'un poste industriel reste protégé même en environnement partagé d'atelier, **CIOB GMAO Nexus** combine deux niveaux de protection complémentaires :

1. **Clé 1 — Code d'Activation Local (Verrou du Poste) :** Identifie et autorise le poste d'atelier ainsi que le coffre-fort chiffré local.
2. **Clé 2 — Mot de Passe Personnel du Compte :** Identifie précisément l'opérateur, le technicien ou l'administrateur connecté (`@admin`, `@magasinier`, techniciens nominatifs) et trace chaque action dans l'historique.

> **Règle d'or de sécurité :** Les deux clés sont toujours strictement distinctes. Le code du poste ne remplace jamais le mot de passe personnel, et inversement.

---

## 2. Un Portail Clair et Sans Distraction (`Connexion` & `Clé 1 & Poste`)

Pour rendre la connexion quotidienne rapide et fluide :

- **Onglet `Connexion` :** Affiche uniquement l'essentiel pour se connecter. Si la **Clé 1** est mémorisée sur le poste ou chargée par fichier `.lic`, sa barre se rétracte automatiquement en une seule ligne discrète (**« Clé 1 : Mémorisée / Prête »**) afin de ne pas encombrer l'écran. Vous pouvez la déplier ou la replier en un clic.
- **Onglet `Clé 1 & Poste` :** Centralise calmement les réglages du poste : empreinte d'activation (`LIC-FPR-...`), importation d'un fichier `.lic / .json`, modification de la Clé 1 et option de mémorisation sur terminal fixe.

---

## 3. Adaptation Intelligente aux Modes `Solo Expert` et `Équipe Complète`

Le portail s'adapte automatiquement à la façon dont votre atelier fonctionne :

- **En mode `Solo Expert` :** L'écran de connexion masque la grille des 6 rôles multi-utilisateurs et présente directement votre carte focalisée **`@admin — Mode Solo Expert`** pour un accès immédiat. Un lien discret **« Afficher les comptes Équipe »** reste disponible à tout moment si un collaborateur doit ouvrir une session.
- **En mode `Équipe Complète` :** L'ensemble des profils (Administrateur, Responsable Maintenance, Technicien, Magasin/RMG, Opérateur, Observateur) et leurs comptes actifs sont accessibles en un clic.
- **Choix du mode au démarrage (`@admin`) :** Lors de la première activation ou lors d'une connexion Administrateur, vous pouvez choisir directement d'ouvrir la session en **Solo Expert** ou en **Équipe Complète**. Ce changement ne s'applique qu'une fois vos deux clés validées avec succès.

---

## 4. Protection Anti-Intrusion & Coffre-Fort Numérique

- **Chiffrement Industriel AES-256-GCM :** Les comptes locaux et paramètres sensibles sont protégés dans un coffre-fort numérique local chiffré dont les clés cryptographiques sont isolées du stockage standard du navigateur.
- **Verrouillage Anti-Bruteforce Persistant :** Après **5 tentatives erronées consécutives**, l'accès est automatiquement verrouillé pendant **15 minutes**. Ce verrouillage reste actif même si l'onglet est fermé ou rafraîchi.
- **Protection du Coffre-Fort (`#settings_admin`) :** L'onglet *Compte Admin* permet à l'Administrateur de faire tourner la Clé 1 (avec vérification de l'ancienne Clé 1 + mot de passe `@admin`) sans jamais affecter les mots de passe des techniciens.

---

## 5. Réinitialisation Usine Protégée (Dépannage)

En bas du portail de connexion figure un lien discret **« Réinitialiser l'application (Dépannage) »**, conçu pour rester hors de portée des clics involontaires :

- **Sur un poste activé :** La fenêtre de confirmation exige obligatoirement la saisie conjointe de la **Clé 1** (Code d'Activation Local) **ET** de la **Clé 2** (Mot de passe `@admin`). Le bouton de formatage reste désactivé tant que les deux clés ne sont pas renseignées et vérifiées.
- **Nettoyage intégral garanti :** Une fois autorisée, la réinitialisation purge proprement toutes les couches locales (`localStorage`, `sessionStorage`, coffre-fort et bases `IndexedDB`) afin de repartir d'un poste parfaitement neuf.
