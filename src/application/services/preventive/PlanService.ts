import { TaskService } from './TaskService';
import { storageService } from '../../../utils/storageService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { loadCollection } from '../../../infrastructure/persistence/migrateStorage';
import {
  normalizeEn13306StrategyType,
  normalizeIsoActivityCode,
} from './ComponentTemplateInheritanceService';

import type { IPreventivePlanCatalogItem, PreventiveTaskItem } from '../../../types/store';

export type PreventivePlanRecord = Record<string, any>;

export const STORAGE_KEY_PLANS = STORAGE_KEYS.PREVENTIVE_PLANS;
export const INITIAL_PLANS: IPreventivePlanCatalogItem[] = [];

export class PlanService {
  static getPlans(): PreventivePlanRecord[] {
    return loadCollection(STORAGE_KEY_PLANS, {
      allowDemoFallback: false,
      demoSeed: INITIAL_PLANS,
    });
  }

  static savePlans(plans: PreventivePlanRecord[]): void {
    try {
      storageService.setItem(STORAGE_KEY_PLANS, plans);
    } catch {
      // storage error
    }
  }

  static deletePlan(id: string | number): PreventivePlanRecord[] {
    const current = this.getPlans();
    const filtered = current.filter((p: PreventivePlanRecord) => p.id !== id);
    this.savePlans(filtered);
    return filtered;
  }

  /**
   * Créer un plan complet et générer automatiquement toutes les tâches préventives associées
   */
  static createPlanWithTasks(
    planData: PreventivePlanRecord,
    taskItems: PreventivePlanRecord[] = []
  ): { plan: IPreventivePlanCatalogItem; tasks: PreventiveTaskItem[] } {
    const currentPlans = this.getPlans();
    const currentTasks = TaskService.getTasks();

    const machineId = (planData.id_machine || 'MACH').trim().toUpperCase();
    const cleanMach = machineId.replace(/[^a-zA-Z0-9]/g, '');
    const zone = planData.id_zone || 'ZONE';
    const tech = planData.id_technicien || 'Technicien';
    const yearMonth = new Date().toISOString().slice(0, 7);
    const seq = String(currentPlans.length + 1).padStart(3, '0');

    const currentYear = new Date().getFullYear();
    const planId = planData.id || `ID-PLAN-${cleanMach}-${yearMonth}-${seq}`;
    const planCode = planData.code || `PLAN-${cleanMach}-${yearMonth}`;
    const planRef = planData.ref || `Plan-${currentYear}-${zone}-${machineId}-${planData.semaine_cible || 'S1'}`;

    const newPlan = {
      id: planId,
      code: planCode,
      ref: planRef,
      id_machine: machineId,
      nom_machine: planData.nom_machine || `Machine ${machineId}`,
      id_zone: zone,
      id_technicien: tech,
      date_creation: planData.date_creation || new Date().toISOString().split('T')[0],
      is_groupee: Boolean(planData.is_groupee),
      semaine_cible: planData.semaine_cible || 'S1',
      description: planData.description || `Plan de maintenance préventive pour ${machineId}`,
      nb_taches: taskItems.length,
      created_at: new Date().toISOString(),
    };

    const generatedTasks: PreventiveTaskItem[] = taskItems.map((item: PreventivePlanRecord, index: number) => {
      const compName = item.is_global_machine
        ? 'Machine entière'
        : (item.composant || item.nom_composant || item.nom_part || 'Composant');
      const cleanComp = compName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
      const actCode = (item.action_code || 'C').toUpperCase();
      const freq = item.frequence || 'Mensuel';
      const taskSeq = String(currentTasks.length + index + 1).padStart(4, '0');

      const planning = item.planning || this.generatePlanningForFrequency(freq, item.target_week || planData.semaine_cible || 'S1', actCode);

      const idComposant = String(item.id_composant || '').trim() || undefined;
      const nomComposant = String(item.nom_composant || '').trim() || undefined;
      const idPart = String(item.id_part || '').trim() || undefined;
      const nomPart = String(item.nom_part || '').trim() || undefined;

      const normalizedPdrRequises = Array.isArray(item.pdr_requises)
        ? item.pdr_requises
            .filter((p: any) => p && String(p.ref || p.reference || '').trim())
            .map((p: any) => {
              const ref = String(p.ref || p.reference).trim();
              const label = String(p.nom || p.designation || ref).trim();
              return {
                ref,
                nom: label,
                designation: label,
                quantite: Math.max(1, Number(p.quantite || p.qty || 1)),
              };
            })
        : item.pdr_ref && String(item.pdr_ref).trim()
        ? [
            {
              ref: String(item.pdr_ref).trim(),
              nom: String(item.pdr_designation || item.pdr_ref).trim(),
              designation: String(item.pdr_designation || item.pdr_ref).trim(),
              quantite: Math.max(1, Number(item.pdr_quantite || 1)),
            },
          ]
        : undefined;

      // Preserve recurrence calculation mode (FIXE vs GLISSANT) and Meter/Hybrid trigger configuration
      const rawModeCalcul = String(
        item.mode_calcul_recurrence || planData.mode_calcul_recurrence || 'GLISSANT'
      )
        .trim()
        .toUpperCase();
      const modeCalculRecurrence = rawModeCalcul === 'FIXE' ? 'FIXE' : 'GLISSANT';

      const explicitTriggerRaw = String(
        item.type_declencheur || planData.type_declencheur || ''
      )
        .trim()
        .toUpperCase();
      const typeDeclencheur =
        explicitTriggerRaw === 'COMPTEUR'
          ? 'COMPTEUR'
          : explicitTriggerRaw === 'HYBRIDE'
          ? 'HYBRIDE'
          : 'CALENDRIER';
      const hasMeterConfig =
        typeDeclencheur === 'COMPTEUR' ||
        typeDeclencheur === 'HYBRIDE' ||
        (explicitTriggerRaw === '' && Number(item.compteur_seuil_intervalle || 0) > 0);

      const meterInterval = hasMeterConfig
        ? Math.max(1, Number(item.compteur_seuil_intervalle || 500))
        : undefined;
      const meterCurrent = hasMeterConfig
        ? Math.max(0, Number(item.compteur_actuel ?? item.dernier_releve ?? 0))
        : undefined;
      const meterLastDone = hasMeterConfig
        ? Math.max(0, Number(item.compteur_dernier_declenchement ?? meterCurrent ?? 0))
        : undefined;
      const meterNextTarget = hasMeterConfig
        ? Number(item.compteur_prochain_declenchement) > 0
          ? Number(item.compteur_prochain_declenchement)
          : (meterLastDone ?? 0) + (meterInterval ?? 500)
        : undefined;
      const meterAlertMargin =
        hasMeterConfig && Number(item.compteur_marge_alerte) > 0
          ? Number(item.compteur_marge_alerte)
          : undefined;

      const normalizedIsoActivity = normalizeIsoActivityCode(item.iso_activity_code);
      const normalizedStrategy = normalizeEn13306StrategyType(item.strategy_type);
      const rawMachineCond = String(item.machine_condition || '').trim().toUpperCase();
      const normalizedMachineCondition: 'RUNNING' | 'SHUTDOWN' | undefined =
        rawMachineCond === 'RUNNING'
          ? 'RUNNING'
          : rawMachineCond === 'SHUTDOWN'
          ? 'SHUTDOWN'
          : undefined;
      const acceptanceCriteria = String(item.acceptance_criteria || '').trim() || undefined;

      return {
        id: `ID-PREV-${cleanMach}-${cleanComp}-${freq.slice(0, 3).toUpperCase()}-${taskSeq}`,
        id_plan: planId,
        code: `PREV-${machineId}-${cleanComp}-${taskSeq.slice(-3)}`,
        ref: planRef,
        id_machine: machineId,
        nom_machine: planData.nom_machine || `Machine ${machineId}`,
        id_zone: zone,
        section: `Sections: ${zone}`,
        composant: compName,
        ...(idComposant ? { id_composant: idComposant } : {}),
        ...(nomComposant ? { nom_composant: nomComposant } : {}),
        ...(idPart ? { id_part: idPart } : {}),
        ...(nomPart ? { nom_part: nomPart } : {}),
        ...(normalizedPdrRequises && normalizedPdrRequises.length > 0
          ? { pdr_requises: normalizedPdrRequises, pdr_ref: normalizedPdrRequises[0].ref }
          : {}),
        type_intervention: item.type_intervention || this.getActionLabel(actCode),
        action_code: actCode,
        ...(normalizedIsoActivity ? { iso_activity_code: normalizedIsoActivity } : {}),
        ...(normalizedStrategy ? { strategy_type: normalizedStrategy } : {}),
        ...(normalizedMachineCondition ? { machine_condition: normalizedMachineCondition } : {}),
        ...(acceptanceCriteria ? { acceptance_criteria: acceptanceCriteria } : {}),
        frequence: freq,
        mode_calcul_recurrence: modeCalculRecurrence,
        type_declencheur: typeDeclencheur,
        ...(hasMeterConfig
          ? {
              compteur_unite: item.compteur_unite || 'Heures',
              compteur_seuil_intervalle: meterInterval,
              compteur_actuel: meterCurrent,
              dernier_releve: meterCurrent,
              compteur_dernier_declenchement: meterLastDone,
              compteur_prochain_declenchement: meterNextTarget,
              ...(meterAlertMargin ? { compteur_marge_alerte: meterAlertMargin } : {}),
            }
          : {}),
        planning,
        is_global_machine: Boolean(item.is_global_machine),
        duree_estimee: item.duree_estimee || '15 min',
        responsable: tech,
        etat: 'À faire',
        priorite: item.priorite || 'Normale',
        prochaine_echeance: item.prochaine_echeance || planData.date_prevue || new Date().toISOString().split('T')[0],
        derniere_realisation: null,
        id_corrective: null,
        consigne: item.consigne || `Exécuter l'action ${actCode} sur ${compName}`,
        created_at: new Date().toISOString(),
      };
    });

    const updatedPlans = [newPlan, ...currentPlans];
    const updatedTasks = [...generatedTasks, ...currentTasks];

    this.savePlans(updatedPlans);
    TaskService.saveTasks(updatedTasks);

    return { plan: newPlan as IPreventivePlanCatalogItem, tasks: generatedTasks };
  }

  static generatePlanningForFrequency(
    frequency: string,
    startWeek = 'S1',
    actionCode = 'C'
  ): Record<string, string> {
    const startNum = parseInt(startWeek.replace('S', ''), 10) || 1;
    const planning: Record<string, string> = {};

    const norm = String(frequency || 'Mensuel').trim().toLowerCase();
    let step = 4;
    if (norm.includes('bi-hebdo') || norm.includes('bimensuel') || norm.includes('bi-mensuel') || norm === '2s') {
      step = 2;
    } else if (norm.includes('hebdo') || norm === '1s') {
      step = 1;
    } else if (norm.includes('bimestr') || norm === '2m') {
      step = 8;
    } else if (norm.includes('trimestr') || norm === '3m') {
      step = 12;
    } else if (norm.includes('semestr') || norm === '6m') {
      step = 26;
    } else if (norm.includes('annuel') || norm === '1a' || norm === '12m') {
      step = 52;
    } else if (norm.includes('mensuel') || norm === '1m') {
      step = 4;
    }

    for (let w = startNum; w <= 52; w += step) {
      planning[`S${w}`] = actionCode;
    }

    return planning;
  }

  static getActionLabel(code: string): string {
    const map: Record<string, string> = {
      C: 'Contrôle',
      N: 'Nettoyage',
      G: 'Graissage',
      V: 'Vérification',
      R: 'Révision',
      S: 'Serrage',
      L: 'Lubrification',
    };
    return map[code] || 'Intervention';
  }
}

export default PlanService;
