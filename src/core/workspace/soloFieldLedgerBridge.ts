import type { IMachine, IStockItem, IZone } from '../../types/domain';
import type { CorrectiveInterventionItem, PreventiveTaskItem } from '../../types/store';

export const SOLO_BRIDGE_STORAGE_KEY = 'gmao_solo_expert_bridge_v1';
export const SOLO_BRIDGE_CHANNEL_NAME = 'gmao_solo_expert_bridge_v1';
export const SOLO_FIELD_LEDGER_LAUNCH_URL = '/solo-mobile/?autostart=1&from=nexus-solo';

export interface SoloBridgeZonePayload {
  id: string;
  code?: string;
  name: string;
  building?: string;
  riskLevel?: string;
  description?: string;
}

export interface SoloBridgeMachinePayload {
  id: string;
  code?: string;
  name: string;
  family?: string;
  zoneName?: string;
  manufacturer?: string;
  serialNumber?: string;
  powerRating?: string;
  operatingHours?: number;
  dailyOperatingHours?: number;
}

export interface SoloBridgeSparePartPayload {
  sku?: string;
  code?: string;
  name: string;
  category?: string;
  specs?: string;
  oemStandard?: string;
  warehouseBin?: string;
  stockQty: number;
  reorderPoint?: number;
  criticality?: 'A' | 'B' | 'C';
}

export interface SoloBridgeRecordPayload {
  id: string;
  refNumber?: string;
  machineId: string;
  machineCode?: string;
  type: 'corrective' | 'preventive' | 'note';
  date: string;
  title: string;
  status?: string;
  technician?: string;
  summary?: string;
  actions?: string;
  recommendations?: string;
  safetyNote?: string;
  downtime?: string;
  interventionDuration?: string;
}

export interface SoloNexusBridgePayloadV1 {
  schema: 'GMAO_NEXUS_SOLO_BRIDGE_V1';
  exportedAt: string;
  source: 'NEXUS_DESKTOP' | 'NEXUS_MOBILE' | 'FIELD_LEDGER';
  operator?: {
    fullName: string;
    employeeId?: string;
    role?: string;
    companyName?: string;
  };
  zones?: SoloBridgeZonePayload[];
  machines?: SoloBridgeMachinePayload[];
  spareParts?: SoloBridgeSparePartPayload[];
  records?: SoloBridgeRecordPayload[];
}

export interface BuildSoloBridgeInput {
  zones?: ReadonlyArray<IZone>;
  machines?: ReadonlyArray<IMachine>;
  stockItems?: ReadonlyArray<IStockItem>;
  correctiveInterventions?: ReadonlyArray<CorrectiveInterventionItem>;
  preventiveTasks?: ReadonlyArray<PreventiveTaskItem>;
  currentUser?: {
    id?: string | number;
    name?: string;
    nom?: string;
    username?: string;
    role?: string;
    titleFr?: string;
    personnelId?: string | number;
    id_technician?: string | number;
  } | null;
  source?: 'NEXUS_DESKTOP' | 'NEXUS_MOBILE';
  exportedAt?: string;
}

function resolveDailyHoursFromRegime(regime?: unknown): number | undefined {
  const clean = String(regime || '').trim().toLowerCase();
  if (clean === '3x8') return 24;
  if (clean === '2x8') return 16;
  if (clean === '1x8') return 8;
  return undefined;
}

function resolveCriticality(raw?: unknown): 'A' | 'B' | 'C' {
  const clean = String(raw || '').trim().toUpperCase();
  if (clean === 'A' || clean === 'B' || clean === 'C') return clean;
  return 'B';
}

export function buildSoloBridgePayloadFromNexus(
  input: BuildSoloBridgeInput
): SoloNexusBridgePayloadV1 {
  const exportedAt = input.exportedAt || new Date().toISOString();
  const source = input.source || 'NEXUS_DESKTOP';

  const zones: SoloBridgeZonePayload[] = [];
  const zoneNameByIdOrCode = new Map<string, string>();
  for (const z of input.zones || []) {
    const code = String(z.code || z.code_zone || z.id_zone || z.id || '').trim();
    const name = String(z.libelle || z.nom || code || '').trim();
    if (!name) continue;
    const id = String(z.id || z.id_zone || code || name).trim();
    zones.push({
      id,
      code: code || id,
      name,
      description: typeof z.description === 'string' ? z.description.trim() : undefined,
    });
    if (id) zoneNameByIdOrCode.set(id.toUpperCase(), name);
    if (code) zoneNameByIdOrCode.set(code.toUpperCase(), name);
  }

  const machines: SoloBridgeMachinePayload[] = [];
  for (const m of input.machines || []) {
    if (
      m.archived === true ||
      m.is_active === false ||
      m.actif === false ||
      String(m.status || m.statut || '').toUpperCase() === 'ARCHIVEE'
    ) {
      continue;
    }
    const code = String(m.id_machine_registered || m.code || m.id_machine || m.id || '').trim();
    const name = String(m.designation || m.nom || m.libelle || code || '').trim();
    if (!code || !name) continue;

    const rawZoneKey = String(m.zone || m.id_zone_default || m.id_zone || '').trim();
    const resolvedZoneName =
      zoneNameByIdOrCode.get(rawZoneKey.toUpperCase()) || (rawZoneKey ? rawZoneKey : undefined);
    const hoursRaw = Number(m.compteur_actuel ?? m.compteur_heures ?? m.dernier_releve_compteur);
    const operatingHours = Number.isFinite(hoursRaw) && hoursRaw >= 0 ? Math.round(hoursRaw) : undefined;

    machines.push({
      id: String(m.id || code),
      code,
      name,
      family: String(m.famille || m.id_family || 'Équipement Industriel').trim(),
      zoneName: resolvedZoneName,
      serialNumber:
        typeof (m.serial_number || m.numero_serie) === 'string'
          ? String(m.serial_number || m.numero_serie).trim()
          : undefined,
      operatingHours,
      dailyOperatingHours: resolveDailyHoursFromRegime(m.regime_travail),
    });
  }

  const spareParts: SoloBridgeSparePartPayload[] = [];
  for (const item of input.stockItems || []) {
    const sku = String(item.ref || '').trim();
    const name = String(item.designation || '').trim();
    if (!sku || !name) continue;
    const stockQtyRaw = Number(
      item.stockActuel ??
        (item as Record<string, unknown>).stock_actuel ??
        (item as Record<string, unknown>).quantite ??
        item.stockInitial ??
        0
    );
    const reorderRaw = Number(
      item.seuil ??
        (item as Record<string, unknown>).seuil_alerte ??
        (item as Record<string, unknown>).stock_min ??
        1
    );

    spareParts.push({
      sku,
      code: sku,
      name,
      category: String(item.domaine_technique || item.type || item.id_type || 'STANDARD').trim(),
      specs: name,
      oemStandard:
        typeof item.ref_constructeur === 'string' && item.ref_constructeur.trim()
          ? item.ref_constructeur.trim()
          : 'ISO / OEM',
      warehouseBin:
        typeof item.emplacement === 'string' && item.emplacement.trim()
          ? item.emplacement.trim()
          : undefined,
      stockQty: Number.isFinite(stockQtyRaw) ? Math.max(0, Math.round(stockQtyRaw)) : 0,
      reorderPoint: Number.isFinite(reorderRaw) ? Math.max(1, Math.round(reorderRaw)) : 1,
      criticality: resolveCriticality(item.criticite),
    });
  }

  const records: SoloBridgeRecordPayload[] = [];
  for (const bt of (input.correctiveInterventions || []).slice(0, 80)) {
    const machineCode = String(
      bt.code_machine || bt.id_machine_registered || bt.id_machine || bt.machine || ''
    ).trim();
    if (!machineCode) continue;
    const id = String(bt.id || bt.num_bt || `BT-${machineCode}`).trim();
    const rawDate = String(bt.date || bt.demande_date || bt.date_demande || '').slice(0, 10);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : exportedAt.slice(0, 10);
    const title = String(bt.anomalie || bt.panne || bt.travail_a_faire || `Intervention ${id}`).trim();

    records.push({
      id,
      refNumber: typeof bt.num_bt === 'string' ? bt.num_bt.trim() : id,
      machineId: machineCode,
      machineCode,
      type: 'corrective',
      date,
      title,
      status: typeof (bt.statut || bt.status) === 'string' ? String(bt.statut || bt.status) : undefined,
      technician: typeof bt.intervenant === 'string' ? bt.intervenant.trim() : undefined,
      summary: title,
      actions:
        typeof (bt.action_realisee || bt.travail_a_faire) === 'string'
          ? String(bt.action_realisee || bt.travail_a_faire).trim()
          : undefined,
      downtime:
        bt.temps_arret !== undefined && bt.temps_arret !== null
          ? String(bt.temps_arret)
          : undefined,
      interventionDuration:
        typeof (bt.temps_intervention || bt.temps_intervention_calc) === 'string'
          ? String(bt.temps_intervention || bt.temps_intervention_calc)
          : undefined,
    });
  }

  for (const pm of (input.preventiveTasks || []).slice(0, 60)) {
    const machineCode = String(
      pm.id_machine_registered || pm.id_machine || pm.machine_id || ''
    ).trim();
    if (!machineCode) continue;
    const id = String(pm.id || pm.code || pm.code_tache || `PM-${machineCode}`).trim();
    const rawDate = String(
      pm.prochaine_echeance || pm.date_echeance || pm.derniere_execution || ''
    ).slice(0, 10);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : exportedAt.slice(0, 10);
    const title = String(pm.titre || pm.description || pm.composant || `Préventif ${id}`).trim();

    records.push({
      id: `PM-${id}`,
      refNumber: String(pm.code || pm.code_tache || id),
      machineId: machineCode,
      machineCode,
      type: 'preventive',
      date,
      title,
      status: typeof pm.statut === 'string' ? pm.statut : 'Opérationnel',
      technician: typeof pm.responsable === 'string' ? pm.responsable.trim() : undefined,
      summary: String(pm.description || title).trim(),
      actions: typeof pm.acceptance_criteria === 'string' ? pm.acceptance_criteria : undefined,
    });
  }

  const operatorName = String(
    input.currentUser?.name ||
      input.currentUser?.nom ||
      input.currentUser?.username ||
      'Ingénieur Solo Expert'
  ).trim();

  return {
    schema: 'GMAO_NEXUS_SOLO_BRIDGE_V1',
    exportedAt,
    source,
    operator: {
      fullName: operatorName,
      employeeId: String(
        input.currentUser?.personnelId ||
          input.currentUser?.id_technician ||
          input.currentUser?.id ||
          'SOLO-01'
      ),
      role: input.currentUser?.titleFr || input.currentUser?.role || 'Solo Expert Maintenance',
      companyName: 'GMAO/EAM Nexus v5.1.3',
    },
    zones,
    machines,
    spareParts,
    records,
  };
}

export function publishSoloBridgeSnapshotFromNexus(
  input: BuildSoloBridgeInput
): SoloNexusBridgePayloadV1 {
  const payload = buildSoloBridgePayloadFromNexus(input);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOLO_BRIDGE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const channel = new BroadcastChannel(SOLO_BRIDGE_CHANNEL_NAME);
        channel.postMessage(payload);
        channel.close();
      } catch {
        // ignore BroadcastChannel errors
      }
    }
  }
  return payload;
}

export function launchSoloFieldLedgerFromNexus(input: BuildSoloBridgeInput): SoloNexusBridgePayloadV1 {
  const payload = publishSoloBridgeSnapshotFromNexus(input);
  if (typeof window !== 'undefined') {
    window.location.assign(SOLO_FIELD_LEDGER_LAUNCH_URL);
  }
  return payload;
}
