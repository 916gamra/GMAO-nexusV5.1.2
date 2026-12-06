import {
  EngineeringRecord,
  Machine,
  SparePartCatalogueItem,
} from './types';
import { ActiveTab } from './navigationLogic';
import { collectFleetPmSchedule } from './preventiveCalendarLogic';
import {
  computeFleetEn13306Summary,
  EN13306_HOLD_REASONS,
  SUB_ORDER_STATUS_META,
} from './en13306HoldLogic';
import { computeFleetReliabilityMetrics } from './isoCatalog';
import {
  detectBadActors,
  detectPmStockConflicts,
} from './industrialCognition';
import { formatDateFR } from './ledgerLogic';

export type NotificationSeverity = 'critical' | 'warning' | 'info' | 'success';

export type NotificationCategory =
  | 'pm'
  | 'stock'
  | 'hold'
  | 'intelligence'
  | 'system';

export type NotificationFilterTab = 'ALL' | 'CRITICAL' | 'OPERATIONS' | 'SYSTEM';

export type NotificationActionTarget =
  | { kind: 'tab'; tab: ActiveTab }
  | { kind: 'machine'; machineId: string }
  | { kind: 'record'; recordId: string }
  | { kind: 'apply_pwa_update' }
  | { kind: 'request_persist' };

export interface SystemActivityMessage {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'success' | 'warning';
  timestampIso: string;
  metaCode?: string;
}

export interface AppNotificationItem {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  body: string;
  metaCode: string;
  timestampIso: string;
  actionLabel?: string;
  action?: NotificationActionTarget;
  dismissible: boolean;
}

export interface NotificationReadState {
  readIds: string[];
  dismissedIds: string[];
}

export interface BuildFleetNotificationsParams {
  machines: ReadonlyArray<Machine>;
  records: ReadonlyArray<EngineeringRecord>;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  todayIso: string;
  hasPwaUpdate?: boolean;
  storagePersisted?: boolean;
  isOnline?: boolean;
  systemMessages?: ReadonlyArray<SystemActivityMessage>;
}

const STORAGE_KEY = 'gmao_notification_state_v1';
const MAX_STORED_IDS = 120;

const SEVERITY_WEIGHT: Record<NotificationSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
  success: 3,
};

const CATEGORY_WEIGHT: Record<NotificationCategory, number> = {
  pm: 0,
  stock: 1,
  hold: 2,
  intelligence: 3,
  system: 4,
};

/**
 * Deterministic Industrial Notification Engine (Zero LLM / 100% Rule-Based).
 * Synthesizes real field alerts from EN 13306 PM schedules, eCl@ss stock thresholds,
 * ISO 55000 active holds, ISO 14224 reliability feedback, and PWA system health.
 */
export function buildFleetNotifications(
  params: BuildFleetNotificationsParams
): AppNotificationItem[] {
  const {
    machines,
    records,
    spareParts,
    todayIso,
    hasPwaUpdate = false,
    storagePersisted = true,
    isOnline = true,
    systemMessages = [],
  } = params;

  const items: AppNotificationItem[] = [];
  const machineMap = new Map<string, Machine>();
  for (const m of machines) machineMap.set(m.id, m);

  // 1. Preventive Maintenance Schedule Alerts (Overdue, Due Today, High Meter >= 85%)
  const pmSummary = collectFleetPmSchedule(machines, todayIso);
  for (const pm of pmSummary.items) {
    if (pm.completedToday) continue;

    if (pm.status === 'OVERDUE') {
      const delayDetail = pm.isMeterBased
        ? `Compteur dépassé (${pm.currentMeter} h / seuil ${pm.nextDueMeter} h · ${pm.meterUsagePercent}%).`
        : `Échéance dépassée de ${Math.abs(pm.daysUntilDue)} j (prévue le ${formatDateFR(
            pm.dueDateIso
          )}).`;
      items.push({
        id: `pm_overdue_${pm.pmPlan.id}_${pm.dueDateIso}`,
        category: 'pm',
        severity: 'critical',
        title: `PM en retard · ${pm.machine.code}`,
        body: `${pm.pmPlan.title}. ${delayDetail}`,
        metaCode: pm.pmPlan.taskCode,
        timestampIso: `${pm.dueDateIso}T08:00:00Z`,
        actionLabel: 'Calendrier PM',
        action: { kind: 'tab', tab: 'preventive' },
        dismissible: false,
      });
    } else if (pm.status === 'DUE_TODAY') {
      const dueDetail = pm.isMeterBased
        ? `Seuil compteur atteint (${pm.meterUsagePercent}% · reste ${pm.meterRemaining} h).`
        : `Programmée aujourd’hui (${formatDateFR(pm.dueDateIso)}).`;
      items.push({
        id: `pm_today_${pm.pmPlan.id}_${pm.dueDateIso}`,
        category: 'pm',
        severity: 'warning',
        title: `PM due aujourd’hui · ${pm.machine.code}`,
        body: `${pm.pmPlan.title}. ${dueDetail}`,
        metaCode: pm.pmPlan.taskCode,
        timestampIso: `${todayIso}T08:00:00Z`,
        actionLabel: 'Exécuter PM',
        action: { kind: 'tab', tab: 'preventive' },
        dismissible: false,
      });
    } else if (
      pm.isMeterBased &&
      pm.meterUsagePercent !== null &&
      pm.meterUsagePercent >= 85
    ) {
      items.push({
        id: `pm_meter_${pm.pmPlan.id}_${pm.meterUsagePercent}`,
        category: 'pm',
        severity: 'warning',
        title: `Compteur proche seuil · ${pm.machine.code}`,
        body: `${pm.pmPlan.title} à ${pm.meterUsagePercent}% (${pm.meterRemaining} h restantes avant échéance).`,
        metaCode: pm.pmPlan.taskCode,
        timestampIso: `${todayIso}T07:30:00Z`,
        actionLabel: 'Voir machine',
        action: { kind: 'machine', machineId: pm.machine.id },
        dismissible: true,
      });
    }
  }

  // 2. Spare Parts Stock Ruptures & Minimum Reorder Thresholds (eCl@ss)
  for (const part of spareParts) {
    if (part.stockQty <= 0) {
      items.push({
        id: `stock_zero_${part.sku}`,
        category: 'stock',
        severity: 'critical',
        title: `Rupture de stock · ${part.groupNoun}`,
        body: `${part.shortDescription} — Stock à 0 (seuil min ${part.reorderPoint}). Emplacement : ${part.warehouseBin}.`,
        metaCode: part.sku,
        timestampIso: `${todayIso}T07:00:00Z`,
        actionLabel: 'Magasin',
        action: { kind: 'tab', tab: 'spares' },
        dismissible: false,
      });
    } else if (part.stockQty <= part.reorderPoint) {
      items.push({
        id: `stock_low_${part.sku}_${part.stockQty}`,
        category: 'stock',
        severity: part.criticality === 'A' ? 'warning' : 'info',
        title: `Stock bas [Classe ${part.criticality}] · ${part.groupNoun}`,
        body: `Il reste ${part.stockQty} unité(s) (seuil mini ${part.reorderPoint}) — ${part.designationSpecs}.`,
        metaCode: part.sku,
        timestampIso: `${todayIso}T06:45:00Z`,
        actionLabel: 'Magasin',
        action: { kind: 'tab', tab: 'spares' },
        dismissible: true,
      });
    }
  }

  // 3. EN 13306 Active Holds & External Subcontracting (PR / BR / SORT-EXT)
  const holdSummary = computeFleetEn13306Summary(records, machineMap);
  for (const hold of holdSummary.activeHolds) {
    const reasonMeta = EN13306_HOLD_REASONS[hold.subOrder.holdReasonCode];
    const statusMeta = SUB_ORDER_STATUS_META[hold.subOrder.status];
    const isQcWaiting = hold.subOrder.status === 'QC_PENDING';
    items.push({
      id: `hold_${hold.subOrder.id}_${hold.subOrder.status}`,
      category: 'hold',
      severity:
        hold.priorityClass === 'A' || isQcWaiting ? 'warning' : 'info',
      title: isQcWaiting
        ? `Contrôle QC requis · ${hold.machineCode}`
        : `${reasonMeta.shortLabel} · ${hold.machineCode}`,
      body: `${hold.subOrder.title} (${statusMeta.shortLabel}${
        hold.subOrder.vendorName ? ` · ${hold.subOrder.vendorName}` : ''
      }).`,
      metaCode: hold.subOrder.code,
      timestampIso: `${todayIso}T06:30:00Z`,
      actionLabel: 'Suivre / QC',
      action: { kind: 'record', recordId: hold.recordId },
      dismissible: false,
    });
  }

  // 3B. Proactive 14-Day PM-to-Stock Conflict Lookahead (Pillar 3)
  const pmStockConflicts = detectPmStockConflicts(machines, spareParts, todayIso, 14);
  for (const conflict of pmStockConflicts.slice(0, 4)) {
    const isRupture = conflict.severity === 'RUPTURE';
    items.push({
      id: conflict.id,
      category: 'stock',
      severity: isRupture ? 'critical' : 'warning',
      title: isRupture
        ? `Conflit PM ↔ Stock · ${conflict.machineCode}`
        : `Stock tendu avant PM · ${conflict.machineCode}`,
      body: `Gamme ${conflict.pmTaskCode} (${
        conflict.daysUntilDue <= 0 ? 'échéance atteinte' : `dans ${conflict.daysUntilDue} j`
      }) exige ${conflict.partName} [${conflict.sku}] — Stock : ${conflict.stockQty} (besoin ${
        conflict.requiredQty
      }, seuil ${conflict.reorderPoint}).`,
      metaCode: conflict.sku,
      timestampIso: `${todayIso}T07:15:00Z`,
      actionLabel: 'Magasin',
      action: { kind: 'tab', tab: 'spares' },
      dismissible: !isRupture,
    });
  }

  // 4. Deterministic ISO 14224 Reliability Insights, Bad Actors & Pending Report Sign-Offs
  const badActors = detectBadActors(machines, records);
  const topBadActor = badActors[0];
  if (topBadActor) {
    items.push({
      id: `${topBadActor.id}_${topBadActor.failureCount}`,
      category: 'intelligence',
      severity: topBadActor.isAccelerating ? 'warning' : 'info',
      title: `Bad Actor · ${topBadActor.machineCode} (${topBadActor.bomNodeTag})`,
      body: topBadActor.summary,
      metaCode: `Cl.${topBadActor.criticality}`,
      timestampIso: `${todayIso}T06:15:00Z`,
      actionLabel: 'Dossier BOM',
      action: { kind: 'machine', machineId: topBadActor.machineId },
      dismissible: true,
    });
  }

  const reliability = computeFleetReliabilityMetrics(machines, records);
  const topRecommendation = reliability.machineMetrics.find(
    (m) => m.autoPmRecommendation && m.correctiveCount >= 1
  );
  if (topRecommendation && topRecommendation.autoPmRecommendation) {
    items.push({
      id: `rel_feedback_${topRecommendation.machineId}_${topRecommendation.correctiveCount}`,
      category: 'intelligence',
      severity: 'info',
      title: `Analyse fiabilité · ${topRecommendation.machineCode}`,
      body: topRecommendation.autoPmRecommendation,
      metaCode: 'ISO 14224',
      timestampIso: `${todayIso}T06:00:00Z`,
      actionLabel: 'Statistiques',
      action: { kind: 'tab', tab: 'stats' },
      dismissible: true,
    });
  }

  const unapprovedCount = records.filter(
    (r) => r.type !== 'note' && !r.isApproved
  ).length;
  if (unapprovedCount > 0) {
    items.push({
      id: `drafts_pending_${unapprovedCount}`,
      category: 'intelligence',
      severity: 'info',
      title: `${unapprovedCount} rapport(s) en attente d’approbation`,
      body: `Approuvez vos rapports finalisés pour les verrouiller en lecture seule (traçabilité audit EN 13306).`,
      metaCode: 'AUDIT',
      timestampIso: `${todayIso}T05:30:00Z`,
      actionLabel: 'Archives',
      action: { kind: 'tab', tab: 'journal' },
      dismissible: true,
    });
  }

  // 5. System & PWA Health Messages (replaces the intrusive floating PWAUpdatePrompt!)
  if (hasPwaUpdate) {
    items.push({
      id: 'sys_pwa_update_available',
      category: 'system',
      severity: 'info',
      title: 'Mise à jour de l’application prête',
      body: 'Une nouvelle version hors-ligne est prête. Vos brouillons et votre base locale restent intacts.',
      metaCode: 'PWA',
      timestampIso: new Date().toISOString(),
      actionLabel: 'Mettre à jour',
      action: { kind: 'apply_pwa_update' },
      dismissible: true,
    });
  }

  if (!isOnline) {
    items.push({
      id: 'sys_offline_mode',
      category: 'system',
      severity: 'warning',
      title: 'Mode Hors-Ligne actif',
      body: 'Toutes vos modifications sont sauvegardées localement dans IndexedDB sans perte de données.',
      metaCode: 'OFFLINE',
      timestampIso: new Date().toISOString(),
      dismissible: true,
    });
  }

  if (!storagePersisted) {
    items.push({
      id: 'sys_storage_unpersisted',
      category: 'system',
      severity: 'info',
      title: 'Protéger la base locale IndexedDB',
      body: 'Activez le stockage persistant navigateur pour empêcher le nettoyage automatique sur mobile.',
      metaCode: 'STOCKAGE',
      timestampIso: `${todayIso}T05:00:00Z`,
      actionLabel: 'Protéger',
      action: { kind: 'request_persist' },
      dismissible: true,
    });
  }

  // 6. Recent In-App Activity & Confirmation Messages
  for (const msg of systemMessages.slice(0, 10)) {
    items.push({
      id: msg.id,
      category: 'system',
      severity: msg.severity,
      title: msg.title,
      body: msg.body,
      metaCode: msg.metaCode || 'JOURNAL',
      timestampIso: msg.timestampIso,
      dismissible: true,
    });
  }

  // Deterministic ordering: Severity -> Category -> Timestamp desc
  return items.sort((a, b) => {
    const sevDiff = SEVERITY_WEIGHT[a.severity] - SEVERITY_WEIGHT[b.severity];
    if (sevDiff !== 0) return sevDiff;
    const catDiff = CATEGORY_WEIGHT[a.category] - CATEGORY_WEIGHT[b.category];
    if (catDiff !== 0) return catDiff;
    return b.timestampIso.localeCompare(a.timestampIso);
  });
}

export function filterNotificationsByTab(
  items: ReadonlyArray<AppNotificationItem>,
  tab: NotificationFilterTab,
  dismissedIds: ReadonlySet<string>
): AppNotificationItem[] {
  return items.filter((item) => {
    if (item.dismissible && dismissedIds.has(item.id)) return false;
    if (tab === 'ALL') return true;
    if (tab === 'CRITICAL') {
      return item.severity === 'critical' || item.severity === 'warning';
    }
    if (tab === 'OPERATIONS') {
      return (
        item.category === 'pm' ||
        item.category === 'stock' ||
        item.category === 'hold'
      );
    }
    if (tab === 'SYSTEM') {
      return item.category === 'system' || item.category === 'intelligence';
    }
    return true;
  });
}

export function countUnreadNotifications(
  items: ReadonlyArray<AppNotificationItem>,
  readIds: ReadonlySet<string>,
  dismissedIds: ReadonlySet<string>
): number {
  let count = 0;
  for (const item of items) {
    if (item.dismissible && dismissedIds.has(item.id)) continue;
    if (!readIds.has(item.id)) count++;
  }
  return count;
}

export function loadNotificationReadState(): NotificationReadState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { readIds: [], dismissedIds: [] };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { readIds: [], dismissedIds: [] };
    const parsed = JSON.parse(raw) as Partial<NotificationReadState>;
    return {
      readIds: Array.isArray(parsed.readIds)
        ? parsed.readIds.filter((v): v is string => typeof v === 'string').slice(-MAX_STORED_IDS)
        : [],
      dismissedIds: Array.isArray(parsed.dismissedIds)
        ? parsed.dismissedIds
            .filter((v): v is string => typeof v === 'string')
            .slice(-MAX_STORED_IDS)
        : [],
    };
  } catch {
    return { readIds: [], dismissedIds: [] };
  }
}

export function saveNotificationReadState(state: NotificationReadState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        readIds: state.readIds.slice(-MAX_STORED_IDS),
        dismissedIds: state.dismissedIds.slice(-MAX_STORED_IDS),
      })
    );
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}
