import { EngineeringRecord, Machine } from './types';

export const SEED_MACHINES: Machine[] = [
  {
    id: 'm_elv06',
    code: 'ELV-06',
    name: 'Chariot élévateur électrique 48V',
    family: 'Chariot Élévateur',
    zone: 'Logistique & Magasin Central',
    createdAt: '2026-11-11T08:00:00.000Z',
    updatedAt: '2026-11-11T08:00:00.000Z',
  },
  {
    id: 'm_prm11',
    code: 'PRM-11',
    name: 'Presse / Riveteuse mécanique à volant d’inertie',
    family: 'Riveteuse',
    zone: 'Atelier Assemblage Mécanique',
    createdAt: '2026-11-14T08:30:00.000Z',
    updatedAt: '2026-11-14T08:30:00.000Z',
  },
  {
    id: 'm_poi04',
    code: 'POI-04',
    name: 'Poinçonneuse hydraulique à vérins opposés',
    family: 'Poinçonneuse',
    zone: 'Atelier Tôlerie & Perçage',
    createdAt: '2026-11-14T10:00:00.000Z',
    updatedAt: '2026-11-14T10:00:00.000Z',
  },
];

export const SEED_RECORDS: EngineeringRecord[] = [
  {
    id: 'r_init_elv06',
    refNumber: 'GMAO-RPT-2026-001',
    machineId: 'm_elv06',
    type: 'corrective',
    date: '2026-11-11',
    title: 'Court-circuit chargeur 48V, fusion fusibles (2x 30A DC + 1x 15A AC) et déséquilibre circuit BFS',
    status: 'Opérationnel',
    downtime: '2h 15min',
    interventionDuration: '1h 45min',
    revision: 1,
    isApproved: true,
    approvedAt: '2026-11-11T15:00:00.000Z',
    approvedBy: 'Youssef — Ingénieur Maintenance',
    lotoVerification: {
      required: true,
      energyIsolated: true,
      padlocked: true,
      vatZeroChecked: true,
      verifiedBy: 'Youssef — Ingénieur Maintenance',
      verifiedAt: '2026-11-11T15:00:00.000Z',
    },
    technician: 'Youssef — Ingénieur Maintenance',
    summary:
      "Arrêt complet du chargeur de batterie 48V suite à la fusion simultanée des trois fusibles de protection (2x 30A DC en sortie redresseur et 1x 15A AC au primaire transformateur). Le diagnostic terrain a mis en évidence un court-circuit franc au châssis métallique provoqué par le pincement et le cisaillement des câbles de puissance sous le capot de coffre batterie lors de la charge, combiné à un déséquilibre d'électrolyte lié à un bouchon flotteur BFS défectueux.",
    rca: [
      {
        id: 'rca_elv_1',
        comp: 'Câbles de puissance Batterie / Prise',
        constat:
          "Isolant élastomère cisaillé et âme cuivre à nu par écrasement répété sous le rebord tranchant du capot métallique du coffre batterie.",
        impact:
          'Court-circuit franc sur la masse du châssis et courant de retour massif vers le pont redresseur du chargeur 48V.',
        subSystem: 'SYS-PWR',
        bomNodeTag: 'ELV06-PWR-CHR01',
        failureModeCode: 'SHC',
        failureCauseCode: 'MCH',
        maintenanceActionCode: 'REP',
      },
      {
        id: 'rca_elv_2',
        comp: 'Circuit de protection Chargeur 48V',
        constat:
          'Fusion simultanée des 2 fusibles de sortie DC (2x 30A DC forme U) et du fusible primaire AC (1x 15A AC). Empoussièrement conducteur sur le PCB de régulation.',
        impact:
          'Ouverture complète de la chaîne de charge protégeant le pont de diodes et les enroulements du transformateur abaisseur.',
        subSystem: 'SYS-PWR',
        bomNodeTag: 'ELV06-PWR-CHR01',
        failureModeCode: 'FTS',
        failureCauseCode: 'CNT',
        maintenanceActionCode: 'RPL',
        sparePartSku: '20-04-0001',
        sparePartQty: 2,
      },
      {
        id: 'rca_elv_3',
        comp: 'Système de remplissage centralisé (BFS)',
        constat:
          "Bouchon à flotteur automatique cassé sur une cellule d'élément 2V, faussant la contre-pression hydraulique de la rampe d'eau déminéralisée.",
        impact:
          "Déséquilibre des niveaux d'électrolyte entre éléments : débordement localisé et début d'assèchement des plaques de plomb sur les cellules adjacentes.",
        subSystem: 'SYS-PWR',
        bomNodeTag: 'ELV06-PWR-CHR01',
        failureModeCode: 'ELP',
        failureCauseCode: 'WEA',
        maintenanceActionCode: 'RPL',
        sparePartSku: '30-05-0001',
        sparePartQty: 1,
      },
    ],
    actions:
      "• Consignation électrique (déconnexion prise Anderson 48V DC et alimentation secteur chargeur).\n• Réfection complète de l'isolation des câbles de puissance (+ et -) entre batterie et connecteur avec pose de gaine thermo-rétractable épaisse et protection mécanique anti-cisaillement.\n• Remplacement intégral et appairé du jeu de fusibles du chargeur : 2x 30A DC (sortie redresseur) + 1x 15A AC (entrée primaire) pour garantir l'homogénéité thermique.\n• Dépoussiérage complet à l'air sec régulé de la carte électronique de commande (PCB) et du bloc transformateur/redresseur.\n• Contrôle individuel des 24 cellules (2V) de la batterie de traction 48V et appoint manuel précis en eau déminéralisée cellule par cellule pour rééquilibrer l'immersion des plaques au-dessus des séparateurs.",
    recommendations:
      "1. Consigne d'exploitation obligatoire : Maintenir le capot de batterie ouvert ou sur cale de dégagement pendant toute la durée de charge (interdiction d'écraser les câbles sous le capot).\n2. Remplacer impérativement le bouchon flotteur BFS défectueux avant la prochaine utilisation de la rampe de remplissage automatique.\n3. Installer une gaine spiralée haute densité (HDPE) sur le tronçon de sortie du coffre batterie.\n4. Contrôler la densité d'électrolyte au pèse-acide (cible 1.27 - 1.29 kg/l en fin de charge) lors de la prochaine visite préventive.",
    safetyNote:
      "Ventilation obligatoire durant la phase de gazage (dégagement H2) en fin de charge. Port des EPI acide/électrique lors du nivellement manuel d'eau déminéralisée.",
    customFields: [
      { id: 'cf_elv_1', label: 'Tension nominale / à vide', value: '48V DC (49.6V mesuré à vide)' },
      { id: 'cf_elv_2', label: 'Fusibles sortie redresseur', value: '2x 30A DC (Forme U)' },
      { id: 'cf_elv_3', label: 'Fusible primaire secteur', value: '1x 15A AC' },
      { id: 'cf_elv_4', label: 'Système hydraulique batterie', value: 'BFS (Battery Filling System) 24 éléments 2V' },
      { id: 'cf_elv_5', label: 'Isolement câbles châssis post-réparation', value: '> 50 MΩ sous 500V DC' },
    ],
    createdAt: '2026-11-11T14:20:00.000Z',
    updatedAt: '2026-11-11T15:00:00.000Z',
  },
  {
    id: 'r_prm11_retrofit',
    refNumber: 'GMAO-RPT-2026-002',
    machineId: 'm_prm11',
    type: 'corrective',
    date: '2026-11-10',
    title: 'Sécurisation défaut d’isolement bâti (380V AC), sertissage cosses moteur et étude rétrofit électropneumatique',
    status: 'Sous surveillance',
    downtime: '3h 00min',
    interventionDuration: '2h 15min',
    revision: 1,
    isApproved: false,
    technician: 'Youssef — Ingénieur Maintenance',
    summary:
      "Suite au signalement de décharges électriques (électrisation) ressenties par l'opérateur sur le bâti de la machine PRM-11 lors de la rotation du moteur, une intervention curative immédiate a été exécutée. Le diagnostic a révélé un piquage sauvage non conforme (380V AC) directement sur la boîte à bornes du moteur alimentant un ancien circuit auxiliaire vétuste en défaut d'isolement, ainsi que des brins de cuivre enroulés à nu sans cosses.",
    rca: [
      {
        id: 'rca_prm_1',
        comp: 'Châssis / Masse Métallique',
        constat:
          'Présence d’une tension de contact dangereuse sur le bâti métallique uniquement lorsque le moteur électrique principal est sous tension.',
        impact:
          'Risque critique d’électrisation pour l’opérateur par courant de fuite direct vers la masse.',
        subSystem: 'SYS-MECH',
        bomNodeTag: 'PRM11-PWR-M01',
        failureModeCode: 'ISO',
        failureCauseCode: 'ISO_DEG',
        maintenanceActionCode: 'LOTO',
      },
      {
        id: 'rca_prm_2',
        comp: 'Boîte à Bornes Moteur (380V AC)',
        constat:
          '1. Conducteurs de puissance raccordés par simple enroulement des brins de cuivre nus sur les goujons (absence totale de cosses).\n2. Piquage sauvage de deux fils prélevant du 380V AC directement sur les bornes moteur.',
        impact:
          'Échauffement par mauvais contact, risque d’arc électrique sous vibrations et alimentation non protégée d’un circuit auxiliaire dégradé.',
        subSystem: 'SYS-PWR',
        bomNodeTag: 'PRM11-PWR-M01',
        failureModeCode: 'OVH',
        failureCauseCode: 'MNT',
        maintenanceActionCode: 'RPL',
        sparePartSku: '20-03-0001',
        sparePartQty: 3,
      },
      {
        id: 'rca_prm_3',
        comp: 'Ancien Circuit de Commande (380V / 220V AC)',
        constat:
          'Faisceau auxiliaire (transformateur, bobines, boutons) modifié de façon anarchique et laissé sous tension bien que la machine soit actionnée par pédale mécanique.',
        impact:
          'Défaut d’isolement franc injectant une tension de fuite sur la carcasse métallique.',
        subSystem: 'SYS-CTRL',
        bomNodeTag: 'PRM11-CTRL-SAF01',
        failureModeCode: 'ISO',
        failureCauseCode: 'MNT',
        maintenanceActionCode: 'LOTO',
      },
    ],
    actions:
      "• Consignation LOTO complète de l'alimentation triphasée 380V AC.\n• Dépose définitive du piquage sauvage 380V AC sur la boîte à bornes moteur et isolation/consignation totale de l'ancien transformateur 380V/220V.\n• Préparation des extrémités des conducteurs de puissance moteur et sertissage professionnel de cosses à œil adaptées au diamètre des goujons.\n• Dépoussiérage complet du moteur principal, contrôle d'isolement des enroulements (moteur sain) et vérification VAT/multimètre confirmant 0.0V de tension de fuite sur le châssis.",
    recommendations:
      "1. Rétrofit Électropneumatique : Remplacer la pédale mécanique par un vérin pneumatique piloté par distributeur 5/2 électropneumatique.\n2. Réhabiliter la commande bimanuelle (Two-Hand Control) existante (2 boutons-poussoirs en série) + pédale électrique capotée avec sélecteur à clé.\n3. Implémenter une logique Anti-Répétition (Single Pulse / Cycle Unique) associée au capteur de fin de course monté sur came/roue pour interdire tout second cycle tant que les boutons ne sont pas relâchés.\n4. Intégrer une barrière immatérielle (photo-cellules de sécurité) en façade de zone de travail.",
    safetyNote:
      'Commande auxiliaire consignée — Machine autorisée en exploitation mécanique sécurisée uniquement après validation 0V châssis.',
    customFields: [
      { id: 'cf_prm_1', label: 'Tension alimentation moteur', value: '380V AC Triphasé 50Hz' },
      { id: 'cf_prm_2', label: 'Tension parasite bâti après intervention', value: '0.0 V AC (Mesure VAT & Multimètre)' },
      { id: 'cf_prm_3', label: 'Terminaison conducteurs puissance', value: 'Cosses tubulaires à œil serties' },
      { id: 'cf_prm_4', label: 'Capteur fin de cycle existant', value: 'Fin de course mécanique/inductif sur roue à came' },
    ],
    createdAt: '2026-11-10T11:30:00.000Z',
    updatedAt: '2026-11-10T11:30:00.000Z',
  },
  {
    id: 'r_poi04_note',
    refNumber: 'GMAO-NOTE-2026-003',
    machineId: 'm_poi04',
    type: 'note',
    date: '2026-11-09',
    title: 'Architecture de rétrofit E-Stop à dégagement automatique (Auto-Retraction) et commande bimanuelle EN ISO 16092',
    status: 'Référence Technique',
    downtime: '0h (Machine à l’arrêt)',
    interventionDuration: '2h 00min (Étude)',
    revision: 1,
    isApproved: false,
    technician: 'Youssef — Ingénieur Maintenance',
    summary:
      "Note d'ingénierie sur le vice de conception classique des poinçonneuses hydrauliques à vérins opposés : un arrêt d'urgence câblé uniquement sur la coupure du contacteur de pompe immobilise les vérins sous pression dans leur position instantanée, empêchant le dégagement en cas de coincement dans la matrice.",
    rca: [],
    actions:
      "PRINCIPE & ASTUCE D'ARCHITECTURE ÉLECTROHYDRAULIQUE :\n1. Coupure immédiate de la phase de commande d'avance : Dès l'appui sur l'Arrêt d'Urgence (E-Stop), le relais de sécurité coupe instantanément la bobine d'avance du distributeur hydraulique.\n2. Séquence d'inversion et retrait forcé (Auto-Retraction) : Au lieu de couper immédiatement le moteur de pompe hydraulique, un canal temporisé/asservi du relais de sécurité pilote la bobine de recul du distributeur pendant 1.5s à 2.5s (ou jusqu'au capteur de fin de course arrière FDC_RET) pour extraire automatiquement les deux vérins opposés et ouvrir grand la matrice.\n3. Verrouillage général (Latching Lockout) : Dès que les deux vérins atteignent leur fin de course arrière sécurisée, le contacteur de pompe hydraulique tombe et l'ensemble de la machine est verrouillé hors énergie jusqu'au réarmement manuel volontaire (bouton Reset hors zone dangereuse).",
    recommendations:
      "• Associer systématiquement un bloc logique de commande bimanuelle synchrone Type III-C (simultanéité < 0.5s entre les deux mains) avec collerettes de protection.\n• Ajouter un carter fixe périphérique limitant l'ouverture au gabarit strict de l'ustensile à percer (Directive Machines / EN ISO 16092).",
    safetyNote:
      'Machine sous consignation LOTO stricte tant que la modification du circuit E-Stop Auto-Retraction et la commande bimanuelle ne sont pas réceptionnées.',
    customFields: [
      { id: 'cf_poi_1', label: 'Norme de référence', value: 'EN ISO 16092 / EN ISO 13851 (Bimanuelle)' },
      { id: 'cf_poi_2', label: 'Tolérance simultanéité bimanuelle', value: '≤ 500 ms (0.5 s)' },
      { id: 'cf_poi_3', label: 'Logique Arrêt d’Urgence', value: 'Inversion distributeur + Retrait vérins + Coupure pompe' },
    ],
    createdAt: '2026-11-09T16:00:00.000Z',
    updatedAt: '2026-11-09T16:00:00.000Z',
  },
  {
    id: 'r_elv06_prev',
    refNumber: 'GMAO-PRV-2026-004',
    machineId: 'm_elv06',
    type: 'preventive',
    date: '2026-11-08',
    title: 'Inspection préventive trimestrielle : Batterie traction 48V, connectique Anderson & chaîne cinématique de levage',
    status: 'Opérationnel',
    downtime: '1h 30min',
    interventionDuration: '1h 15min',
    revision: 1,
    isApproved: true,
    approvedAt: '2026-11-08T11:00:00.000Z',
    approvedBy: 'Youssef — Ingénieur Maintenance',
    lotoVerification: {
      required: true,
      energyIsolated: true,
      padlocked: true,
      vatZeroChecked: true,
      verifiedBy: 'Youssef — Ingénieur Maintenance',
      verifiedAt: '2026-11-08T11:00:00.000Z',
    },
    technician: 'Youssef — Ingénieur Maintenance',
    summary:
      "Exécution de la gamme préventive trimestrielle sur le chariot élévateur électrique 48V (ELV-06) : contrôle de la densité d'électrolyte sur les 24 éléments 2V, inspection thermique des cosses de puissance, graissage des glissières de mât duplex et test d'étanchéité des vérins d'inclinaison.",
    rca: [],
    actions:
      "• Mesure de tension individuelle des 24 éléments accumulateurs 2V en fin de repos (moyenne 2.07V/élément, écart max < 0.03V).\n• Nettoyage et neutralisation des traces de sulfatation sur les interconnexions souples + application de graisse neutre anti-corrosion.\n• Soufflage du variateur de traction et vérification de l'usure des ressorts de mâchoires de la prise Anderson 160A.\n• Graissage haute pression des chaînes de levage et chemins de galets du mât.",
    recommendations:
      "• Surveiller le serrage et le passage des câbles à la charnière du capot coffre batterie.\n• Prochaine échéance préventive planifiée à +250 heures horamètre.",
    safetyNote:
      'Calage mécanique du mât obligatoire lors de l’inspection sous tablier porte-fourches.',
    customFields: [
      { id: 'cf_prev_1', label: 'Densité électrolyte moyenne', value: '1.28 kg/l à 20°C' },
      { id: 'cf_prev_2', label: 'Pression circuit hydraulique levage', value: '175 bar' },
      { id: 'cf_prev_3', label: 'Connecteur principal', value: 'Anderson SB175 — 48V DC' },
    ],
    createdAt: '2026-11-08T09:00:00.000Z',
    updatedAt: '2026-11-08T11:00:00.000Z',
  },
  {
    id: 'r_poi04_oct_prev',
    refNumber: 'GMAO-PRV-2026-003',
    machineId: 'm_poi04',
    type: 'preventive',
    date: '2026-10-22',
    title: 'Contrôle préventif hydraulique : Tarage soupape de sûreté 180 bar, filtration retour 10 µm et purge vérins opposés',
    status: 'Opérationnel',
    downtime: '1h 00min',
    interventionDuration: '1h 00min',
    revision: 1,
    isApproved: true,
    approvedAt: '2026-10-22T16:30:00.000Z',
    approvedBy: 'Youssef — Ingénieur Maintenance',
    technician: 'Youssef — Ingénieur Maintenance',
    summary:
      "Visite préventive mensuelle d'octobre sur la centrale hydraulique de la poinçonneuse à vérins opposés (POI-04) : vérification de la courbe de montée en pression, remplacement de la cartouche filtrante retour 10 µm et purge d'air des chambres de vérins.",
    rca: [],
    actions:
      "• Raccordement manomètre étalon glycérine 0-250 bar sur prise Minimess du bloc foré et contrôle du tarage du limiteur de pression principal (180 bar nominal).\n• Remplacement de l'élément filtrant de ligne retour (10 µm absolu) après contrôle de l'indicateur de colmatage.\n• Purge des poches d'air résiduelles sur les deux vérins opposés et contrôle de l'état de surface des tiges chromées.\n• Prélèvement d'échantillon d'huile hydraulique ISO VG 46 (indice de propreté conforme, absence d'émulsion d'eau).",
    recommendations:
      "• Planifier la modification électrique du circuit d'Arrêt d'Urgence (Auto-Retraction) lors de l'arrêt technique de novembre.\n• Maintenir la température du réservoir hydraulique sous 55°C en cycle continu.",
    safetyNote:
      'Décompression totale du circuit hydraulique (0 bar vérifié sur Minimess) obligatoire avant démontage du bol de filtre retour.',
    customFields: [
      { id: 'cf_oct_1', label: 'Pression tarage limiteur', value: '180 bar (Manomètre Minimess)' },
      { id: 'cf_oct_2', label: 'Filtration ligne retour', value: 'Cartouche 10 µm neuve' },
      { id: 'cf_oct_3', label: 'Fluide hydraulique', value: 'HM ISO VG 46 — 48°C en service' },
    ],
    createdAt: '2026-10-22T14:00:00.000Z',
    updatedAt: '2026-10-22T16:30:00.000Z',
  },
];

