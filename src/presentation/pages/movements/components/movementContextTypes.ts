/**
 * Shared TypeScript contracts for Movement context sub-sections (`SortieInterne` / `EntreeInterne`).
 * Models the internal shopfloor form projection and referent directory items without leaking `any`.
 */

export interface MovementZoneOption {
  id_zone?: string;
  code?: string;
  code_zone?: string;
  libelle: string;
}

export interface MovementMachineOption {
  id_machine_registered?: string;
  designation?: string;
  nom?: string;
  id_zone_default?: string;
  technician?: string;
}

export interface MovementTechnicianOption {
  id_technician: string;
  nom: string;
  id_zone?: string;
  specialite?: string;
}

export interface MovementOperationPersonOption {
  id_operation: string;
  nom: string;
  id_zone?: string;
  template_label?: string;
  template_id?: string;
  type_profil?: string;
}

export interface MovementCorrectiveBtOption {
  id: string;
  num_bt?: string;
  code_machine?: string;
  machine_nom?: string;
  zone?: string;
  panne_symptome?: string;
  statut?: string;
  intervenant?: string;
  date_ouverture?: string;
}

export interface MovementPreventiveTaskOption {
  id: string;
  code_tache?: string;
  designation?: string;
  id_machine_registered?: string;
  id_zone?: string;
  frequence?: string;
}

export interface InternalMovementFormState {
  action_id?: string;
  usage_type?: string;
  id_zone?: string;
  id_machine_registered?: string;
  linked_bt_id?: string;
  linked_pm_task_id?: string;
  num_commande?: string;
  technicien?: string;
  id_technician?: string;
  demandeur?: string;
  operation?: string;
  id_operation?: string;
  responsable_validation?: string;
  id_responsable_validation?: string;
  emplacement_reception?: string;
  entrepot_etat?: string;
  temps_fabrication?: string | number;
  matiere_premiere?: string;
  commentaire?: string;
}
