# Guide Utilisateur Terrain — GMAO Field Ledger

Ce guide opérationnel explique pas à pas l’utilisation de **chaque écran et fonctionnalité** de **GMAO Field Ledger** pour les techniciens de maintenance, chefs d’équipe et ingénieurs fiabilité.

---

## 1. Barre Supérieure & Centre d’Alertes (Cloche)

La barre supérieure reste accessible en permanence dans tous les écrans :

- **Indicateur Hors-Ligne / En Ligne** : Un point vert confirme la connectivité ; en zone blanche atelier, le mode **Hors-Ligne** continue d’enregistrer toutes vos actions localement dans IndexedDB sans aucune perte.
- **Cloche de Notifications (`Badge rouge`)** : Affiche en temps réel le nombre d’alertes non lues. Appuyez sur la cloche pour ouvrir le **Centre d’Alertes** en *Bottom Sheet* :
  - **Filtres rapides** : `Toutes`, `Critiques`, `Opérations` (PM, Stock, Attentes EN 13306), `Système` (Mises à jour PWA, Stockage, Journal).
  - **Actions directes** : Chaque carte d’alerte propose un bouton direct (*Calendrier PM*, *Magasin*, *Suivre / QC*, *Mettre à jour*).
  - **Gestion** : Appuyez sur une notification pour la marquer lue, utilisez *Tout marquer lu*, ou fermez les messages non critiques. Les alertes critiques actives (PM en retard, Rupture stock à 0, Attente QC) restent visibles tant que le problème terrain n’est pas résolu.
- **Bouton Langue (`FR / AR`)** : Bascule instantanément l’interface entre le Français (LTR) et l’Arabe (RTL).
- **Bouton Thème (`Clair / Sombre`)** : Bascule entre le mode **Clair** (lisibilité plein jour) et le mode **Sombre Obsidian Glassmorphism** (confort visuel en poste de nuit).

---

## 2. Poste Terrain (`Cockpit`) & Pulse Industriel

Écran d’accueil opérationnel conçu pour la prise de poste et la relève d’équipe :

1. **Bandeau Collant d’Action Rapide** (en haut) :
   - **PM Dues** : Nombre de gammes en retard ou prévues aujourd’hui (clic = défilement direct vers les tâches PM).
   - **Attentes** : Nombre d’ordres suspendus EN 13306 en cours (PR / BR / SORT-EXT).
   - **À surveiller** : Nombre de machines non nominales ou ayant une PM due.
   - **Accès Statistiques & Pareto** : Ouvre le tableau analytique MTTR / MTBF / Pareto.
2. **Carte « Pulse Industriel & Relève »** (Cognition Déterministe) :
   - **Indice Santé Parc (`0–100`)** + machine la plus fragile du parc (`Min : CODE (XX/100)`).
   - **Priorité N°1 du Poste** : Identifie automatiquement l’action la plus critique (Conflit PM ↔ Stock → PM en retard → Machine dégradée → Contrôle QC → Bad Actor) avec un bouton d’action directe en 1 clic.
   - **Alertes Proactives 14 jours** : Signale toute gamme PM prévue dans les 14 prochains jours dont la pièce détachée liée est en rupture ou stock bas, ainsi que les organes **Bad Actors** récurrents.
3. **Missions PM du Jour & En Retard** :
   - **Bouton vert `Fait ✓`** : Valide la gamme préventive en 1 tap, recalcule automatiquement la prochaine échéance (date ou compteur heures) et crée une fiche préventive archivée.
   - **Bouton `Rapport`** : Ouvre l’assistant 5 étapes pré-rempli avec les critères d’acceptation ISO 14224 si vous devez documenter des mesures détaillées.
4. **Interventions Suspendues (EN 13306)** : Liste les pièces en attente magasin (`PR`), atelier interne (`BR`) ou sous-traitance externe (`SORT-EXT`) avec accès direct au suivi / validation QC.
5. **Équipements à Surveiller & Dernières Fiches** : Indice de santé `XX/100`, cause principale de pénalité, accès dossier BOM, nouveau rapport et impression A4 rapide.

---

## 3. Bouton d’Action Rapide Flottant (`FAB +`)

Le bouton rond bleu en bas à droite ouvre une **Carte de Commande Flottante** accessible depuis n’importe quel écran :

- **Interventions** : `Rapport Correctif`, `Rapport Préventif`, `Note / Astuce Terrain`.
- **Planification & Parc** : `Planifier PM`, `Monter Composant BOM`, `Ajouter Pièce SKU`, `+ Machine`, `Relever Compteur Heures`.

> Si vous êtes déjà dans le dossier d’une machine (ex. `ELV-06`), le bouton pré-sélectionne automatiquement cette machine.

---

## 4. Assistant d’Intervention 5 Étapes (`Wizard`) & Mémoire Terrain

L’assistant guide la rédaction sans oublier aucune exigence normative et sauvegarde automatiquement un **brouillon local anti-perte** en cas de fermeture accidentelle :

- **Étape 1 — Machine & Identification** :
  - Choix du type (`Correctif`, `Préventif`, `Note`), choix de la machine, date, référence auto-incrémentée (`GMAO-RPT-...`), statut, durée d’arrêt globale vs. durée d’intervention active (MTTR).
  - **Fiches Réflexes Rapides** : En mode Correctif, un clic sur un playbook pré-remplit les codes ISO 14224, les consignes LOTO et les étapes types.
- **Étape 2 — Diagnostic / RCA (ISO 14224) + Mémoire Terrain** :
  - **Mémoire Terrain** : Dès que la machine, l’organe BOM ou le mode de défaillance correspond à un incident passé de l’usine, une carte bleue affiche les **cas similaires passés**, leur cause racine, les travaux validés et le **stock réel en magasin** des pièces utilisées alors. Un clic sur **« Appliquer cause & travaux »** injecte instantanément la solution éprouvée.
  - **Matrice 4 Questions ISO 14224** : Sous-système → Organe BOM (`IEC 81346`) → Mode de défaillance → Cause racine → Action → Pièce SKU consommée.
  - Bouton **« Pré-remplir Travaux & Résumé depuis RCA »** pour éviter toute double saisie.
- **Étape 3 — Attentes & Sous-Ordres (EN 13306 / ISO 55000)** :
  - Permet de documenter un arrêt logistique (`HOLD-PDR` → `PR`), un usinage interne (`HOLD-INT-WS` → `BR`) ou un envoi prestataire externe (`HOLD-EXT-SUB` → `SORT-EXT` avec N° de série, fournisseur, date sortie/retour, coût et alerte **BER ≥ 60%**).
  - **Verrou Qualité ISO 55000** : Un ordre externe (`SORT-EXT`) ne peut pas passer en `Clôturé OK` tant que le contrôle qualité réception (essai à vide / isolement MΩ) n’est pas validé.
- **Étape 4 — Travaux, Sécurité LOTO & Mesures** :
  - Saisie des travaux réalisés, recommandations, consigne sécurité LOTO, champs métrologiques personnalisés (ex. courant absorbé, pression bar, température °C) et approbation éventuelle.
- **Étape 5 — Aperçu A4 & Enregistrement** :
  - Vérification visuelle du rapport formaté A4 avant de cliquer sur **Enregistrer** ou **Enregistrer & Générer PDF A4**.

---

## 5. Calendrier Préventif & Gammes PM (`Préventif`)

Trois sous-onglets dédiés à la maîtrise du préventif :

1. **Calendrier (42 jours)** : Vue mensuelle complète avec pastilles de statut (`Retard`, `Aujourd’hui`, `Planifiée`, `Validée ✓`, `Compteur h`). Sélectionnez un jour pour afficher ses gammes et les valider en 1 tap.
2. **Gammes & Procédures** : Référentiel des procédures standards réutilisables (checklists, critères d’acceptation, mode Arrêt/Marche) + bouton d’ajout de nouvelle procédure atelier.
3. **Assigner à une Machine** : Permet d’attacher une gamme calendaire (`JOURS`) ou compteur (`HEURES` / `CYCLES`) à un organe BOM précis et de lier une pièce détachée SKU pour activer l’anticipation stock 14 jours.

---

## 6. Archives & Correctif (`Archives`)

- **Bandeau Collant** : Barre de recherche plein texte (référence, machine, constat, SKU, code `SORT-EXT`, N° série), filtres rapides par type (`Tous`, `Correctif`, `Préventif`, `Note`), sélecteur de mois collant et bouton **Filtres** ouvrant le panneau avancé (Machine, Famille, Statut, Mois).
- **Actions sur chaque fiche** :
  - **Imprimer / PDF A4** : Ouvre la feuille technique A4 prête à imprimer ou sauvegarder en PDF.
  - **Approuver & Verrouiller** : Signe et verrouille le rapport en lecture seule. Toute modification ultérieure crée automatiquement une **Révision `Rev. N+1`** sans écraser l’historique.
  - **Modifier / Dupliquer / Supprimer**.

---

## 7. Parc Machines, Dossier BOM & Scanner QR (`Machines`)

- **Liste du Parc** : Recherche instantanée, filtres rapides (`Tous`, `PM Dues`, `Surveillance`, `Classe A`), filtres avancés (`Famille`, `Zone`) et bouton `+ Machine` ouvrant le formulaire en *Bottom Sheet*.
- **Badge Santé `XX/100`** : Visible sur chaque carte machine avec accès rapide `BOM`, `+ Rapport`, `Compteur Heures (Horamètre)`, `Modifier` et `Supprimer`.
- **Scanner QR Machine** : Appuyez sur l’icône QR pour scanner la plaque d’une machine (format `ELV-06`, `MACHINE:ELV-06` ou URL `?machine=ELV-06`) et ouvrir instantanément son dossier technique.
- **Dossier Technique Machine (`MachineDossierView`)** :
  - Affiche l’**Indice Santé `XX/100`** et toutes ses pénalités détaillées (`-14 pts`, `-12 pts`, etc.), les KPIs `MTBF` / `MTTR`, et la boucle de rétroaction ISO 14224.
  - **Arborescence BOM (IEC 81346)** : Organes classés par sous-système (`SYS-CTRL`, `SYS-PWR`, `SYS-MECH`) et criticité (`Classe A/B/C`).
  - **Bouton « + Monter Assemblage (Plug & Play) »** : Installe un ensemble standard (Moteur 3Ph, Chargeur 48V, Groupe Hydraulique, Vérin, Barrière Sécurité...) et génère automatiquement son tag IEC 81346 ainsi que ses gammes PM héritées.

---

## 8. Catalogues Techniques (`Menu Catalogues`)

Accessible depuis le 5e onglet de la barre inférieure (*Catalogues*) :

- **Composants BOM** : Vue transversale de tous les organes montés sur l’ensemble du parc avec montage rapide sur n’importe quelle machine.
- **Pièces de Rechange (`eCl@ss`)** : Référentiel magasin normalisé (`10-` Mécanique, `20-` Électrique, `30-` Hydraulique/Pneumatique), ajustement rapide du stock (`+1` / `-1`), emplacement magasin et création de nouveaux SKU conformes aux 4 couches eCl@ss.
- **Catalogue Correctif (`ISO 14224`)** : Référentiel des Modes de défaillance, Causes racines, Actions de maintenance et Fiches Réflexes (*Playbooks*) enrichissable par votre équipe.
- **Catalogue Préventif** : Accès direct aux gammes standards.

---

## 9. Statistiques, Pareto & Données Chiffrées

### Statistiques & Pareto (`StatsView`)
- **Séparation EN 13306** : Compare visuellement le **Temps Actif d’Intervention (`MTTR`)** face aux délais subis (**Attente Pièce MLD**, **Atelier Interne**, **Sous-Traitance Externe**).
- **Pareto ISO 14224** : Classe les modes de défaillance par impact d’arrêt cumulé pour cibler les 20% de causes générant 80% des pertes.
- **Ventilation Mensuelle & Activité par Machine** avec liens cliquables vers les archives filtrées.

### Données, Coffre-Fort Chiffré & PWA (`BackupView`)
- **Export JSON Standard** : Sauvegarde complète (machines, rapports, pièces SKU, journal d’audit).
- **Export Coffre-Fort Chiffré (`.gmao.enc.json`)** : Chiffrement local **AES-256-GCM + PBKDF2-SHA256** protégé par mot de passe (min. 8 caractères) — aucune donnée ne quitte votre téléphone.
- **Import & Fusion Sécurisée** : Mode *Fusionner* (préserve l’existant) ou *Remplacer*, avec validation stricte du schéma et déchiffrement automatique si le fichier est chiffré.
- **Protection Stockage Persistant & Notifications OS** : Permet de verrouiller IndexedDB contre le nettoyage automatique Android/iOS et d’autoriser les alertes natives du système.
