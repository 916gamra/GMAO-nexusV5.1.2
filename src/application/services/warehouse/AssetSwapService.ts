import {
  ISO14224_SUBSYSTEMS,
  normalizeIso14224Subsystem,
  type Iso14224SubsystemCode,
} from '../../../domain/corrective/iso14224FailureCatalog';
import { isWarehouseComponent } from '../../../core/domain/EntrepotItem';
import { resolveInstallationCounter } from '../../../core/domain/NexusEngine';
import { AuthorizationService } from '../../../core/security/AuthorizationService';
import { randomBytesHex } from '../../../core/security/nativeCrypto';
import { normalizeRole, ROLES } from '../../../core/security/Roles';
import type {
  AtomicSwapOutgoingStatus,
  IAssetSwapHistoryEntry,
  IMachine,
  IMeterReading,
  IWarehouseItem,
} from '../../../types/domain';
import type { MachineElement, SortieExterneItem } from '../../../types/store';

export const IEC81346_SUBSYSTEM_SHORT_CODES: Record<Iso14224SubsystemCode, string> = {
  'SYS-CTRL': 'CTRL',
  'SYS-PWR': 'PWR',
  'SYS-MECH': 'MECH',
  'SYS-UTIL': 'UTIL',
};

export const VALID_OUTGOING_SWAP_STATUSES: readonly AtomicSwapOutgoingStatus[] = [
  'EN_BOBINAGE',
  'EN_RESERVE',
  'REFORME',
] as const;

const OUTGOING_STATUS_METADATA: Record<
  AtomicSwapOutgoingStatus,
  { statusLabel: string; emplacement: string }
> = {
  EN_BOBINAGE: {
    statusLabel: 'En bobinage',
    emplacement: 'Atelier Bobinage',
  },
  EN_RESERVE: {
    statusLabel: 'En réserve',
    emplacement: 'Magasin Réserve',
  },
  REFORME: {
    statusLabel: 'Réformé',
    emplacement: 'Rebut / Réforme',
  },
};

const MAX_TAG_SEGMENT_INPUT_LEN = 500;
const MAX_INFER_TEXT_LEN = 1000;

function sanitizeTagSegment(raw: string, fallback: string): string {
  const safeStr = String(raw || '').slice(0, MAX_TAG_SEGMENT_INPUT_LEN);
  const cleaned = safeStr
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  return cleaned || fallback;
}

export function resolveWarehouseItemKey(item: Partial<IWarehouseItem> | null | undefined): string {
  if (!item || typeof item !== 'object') return '';
  return String(item.id_warehouse_item || item.id || item.code || item.ref || '').trim();
}

export function resolveMachineCode(machine: Partial<IMachine> | null | undefined): string {
  if (!machine || typeof machine !== 'object') return '';
  return String(
    machine.id_machine_registered || machine.code_machine || machine.code || machine.id || ''
  ).trim();
}

/**
 * Infers a sensible IEC 81346 subsystem suggestion from an element's designation/type.
 * Never mutates persisted records silently — strictly used as an opt-in suggestion or default during explicit swap/capture.
 */
export function inferSubsystemCodeFromElement(
  item?: {
    subsystem_code?: unknown;
    default_subsystem_code?: unknown;
    designation?: unknown;
    ref_element?: unknown;
    ref?: unknown;
    nature?: unknown;
    id_family?: unknown;
    id_template?: unknown;
    id_templates?: unknown;
    element_type?: unknown;
  } | null,
  templateHint?: { default_subsystem_code?: unknown } | null
): Iso14224SubsystemCode {
  const existing = normalizeIso14224Subsystem(item?.subsystem_code);
  if (existing) return existing;

  const fromTemplate =
    normalizeIso14224Subsystem(item?.default_subsystem_code) ||
    normalizeIso14224Subsystem(templateHint?.default_subsystem_code);
  if (fromTemplate) return fromTemplate;

  const text = [
    item?.designation,
    item?.ref_element,
    item?.ref,
    item?.id_family,
    item?.id_template,
    item?.id_templates,
  ]
    .map((v) => String(v || '').slice(0, MAX_TAG_SEGMENT_INPUT_LEN).toLowerCase())
    .join(' ')
    .slice(0, MAX_INFER_TEXT_LEN);

  if (
    /(plc|automate|capteur|cellule|sonde|encodeur|codeur|variateur|drive|ihm|hmi|relais|contacteur|carte|cnc|ctrl|elec|armoire|disjoncteur|thermostat)/.test(
      text
    )
  ) {
    return 'SYS-CTRL';
  }
  if (/(moteur|mot-|motor|transfo|alternateur|servo|broche|spindle|pwr|puissance)/.test(text)) {
    return 'SYS-PWR';
  }
  if (
    /(pompe|hydraul|pneumat|verin|vérin|compresseur|electrovanne|électrovanne|vanne|air|eau|refroid|chiller|ventil|lubrif|filtre|util|flexible)/.test(
      text
    )
  ) {
    return 'SYS-UTIL';
  }
  return 'SYS-MECH';
}

/**
 * Infers a short IEC 81346 device prefix (`M`, `PLC`, `RED`, `PMP`, `VER`, `SEN`, `B`, `C`, `E`)
 * for deterministic Functional Location Tag generation.
 */
export function inferElementTagPrefix(item?: {
  designation?: unknown;
  ref_element?: unknown;
  ref?: unknown;
  id_template?: unknown;
  id_templates?: unknown;
  element_type?: unknown;
} | null): string {
  const text = [
    item?.designation,
    item?.ref_element,
    item?.ref,
    item?.id_template,
    item?.id_templates,
  ]
    .map((v) => String(v || '').slice(0, MAX_TAG_SEGMENT_INPUT_LEN).toLowerCase())
    .join(' ')
    .slice(0, MAX_INFER_TEXT_LEN);

  if (/(moteur|motor|\bmot\b|mot-|servo)/.test(text)) return 'M';
  if (/(automate|\bplc\b|cpu|ihm|hmi)/.test(text)) return 'PLC';
  if (/(variateur|vfd|drive|inverter)/.test(text)) return 'DRV';
  if (/(reducteur|réducteur|boite|boîte|gearbox|\bred\b)/.test(text)) return 'RED';
  if (/(pompe|pump|\bpmp\b)/.test(text)) return 'PMP';
  if (/(verin|vérin|cylinder|\bver\b)/.test(text)) return 'VER';
  if (/(capteur|sensor|cellule|sonde|encodeur|codeur)/.test(text)) return 'SEN';
  if (/(compresseur|compressor|\bcmp\b)/.test(text)) return 'CMP';
  if (/(vanne|valve|electrovanne|électrovanne)/.test(text)) return 'VLV';
  if (/(roulement|palier|bearing|roul)/.test(text)) return 'B';
  if (/(courroie|belt|chaine|chaîne)/.test(text)) return 'TR';
  if (/(contacteur|relais|disjoncteur)/.test(text)) return 'K';
  return item?.element_type === 'PDR' ? 'P' : 'E';
}

/**
 * Deterministic IEC 81346 Functional Location Tag generator:
 * Format: `<MACHINE_CODE>-<SUBSYS_SHORT>-<PREFIX><SEQ_2_DIGITS>`
 * Example: `MAC01-PWR-M01`, `MAC01-CTRL-PLC01`, `MAC01-MECH-RED01`, `MAC01-UTIL-PMP01`.
 * Automatically increments the numeric suffix (`01`, `02`, ...) to avoid collisions against `existingTags`.
 */
export function generateFunctionalTag(
  machineCode: string,
  subsystemCode: Iso14224SubsystemCode,
  elementPrefix: string,
  existingTags: Iterable<string | null | undefined> = []
): string {
  const cleanMachine = sanitizeTagSegment(machineCode, 'ASSET');
  const validSubsys = normalizeIso14224Subsystem(subsystemCode) || 'SYS-MECH';
  const shortSubsys = IEC81346_SUBSYSTEM_SHORT_CODES[validSubsys];
  const cleanPrefix = sanitizeTagSegment(elementPrefix, 'E').slice(0, 6);

  const usedUpper = new Set<string>();
  for (const tag of existingTags) {
    const clean = String(tag || '').trim().toUpperCase();
    if (clean) usedUpper.add(clean);
  }

  for (let seq = 1; seq <= 9999; seq++) {
    const suffix = String(seq).padStart(2, '0');
    const candidate = `${cleanMachine}-${shortSubsys}-${cleanPrefix}${suffix}`;
    if (!usedUpper.has(candidate)) {
      return candidate;
    }
  }

  // Cryptographically random fallback after 9,999 sequential slots (collision-checked against usedUpper)
  for (let attempt = 0; attempt < 32; attempt++) {
    const randSuffix = randomBytesHex(4).toUpperCase();
    const candidate = `${cleanMachine}-${shortSubsys}-${cleanPrefix}-${randSuffix}`;
    if (!usedUpper.has(candidate)) {
      return candidate;
    }
  }
  return `${cleanMachine}-${shortSubsys}-${cleanPrefix}-${randomBytesHex(8).toUpperCase()}`;
}

/**
 * Fail-closed RBAC check for Atomic Asset Swap.
 * Allowed in TEAM_FULL for ADMIN, RESPONSABLE, RESPONSABLE_MAINTENANCE, and RESPONSABLE_MAGASIN
 * (users holding `machine.edit` or `warehouse.manage`).
 * Allowed in SOLO_EXPERT for non-VIEWER solo operators.
 * Explicitly denied for VIEWER, OPERATEUR, TECHNICIEN (in TEAM_FULL), or missing role.
 */
export function canExecuteAtomicComponentSwap(
  roleOrUser?: string | { role?: string } | null,
  isSoloExpert = false
): boolean {
  if (!roleOrUser) return false;
  const rawRole = typeof roleOrUser === 'string' ? roleOrUser : String(roleOrUser.role || '');
  const trimmed = rawRole.trim();
  if (!trimmed) return false;

  const trimmedUpper = trimmed.toUpperCase();
  if (isSoloExpert && trimmedUpper === 'SOLO_DIRECT') {
    return true;
  }

  const normalized = normalizeRole(trimmed);
  if (normalized === ROLES.VIEWER || normalized === ROLES.OPERATEUR) {
    return false;
  }

  if (isSoloExpert && normalized === ROLES.ADMIN) {
    return true;
  }

  return (
    AuthorizationService.hasPermission(roleOrUser, 'machine.edit') ||
    AuthorizationService.hasPermission(roleOrUser, 'warehouse.manage')
  );
}

function getNormalizedWarehouseStatus(item: Partial<IWarehouseItem> | null | undefined): string {
  if (!item) return '';
  return String(item.status || item.statut || item.etat || '')
    .slice(0, MAX_TAG_SEGMENT_INPUT_LEN)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

/**
 * Determines whether a physical warehouse item is currently a mounted `COMPONENT` on `machineId`.
 */
export function isWarehouseItemMountedOnMachine(
  item: IWarehouseItem | null | undefined,
  machineId: string
): boolean {
  if (!item || !isWarehouseComponent(item)) return false;
  const targetNorm = String(machineId || '').trim().toUpperCase();
  if (!targetNorm) return false;

  const itemMachNorm = String(
    item.id_machine_registered || item.id_machine || ''
  )
    .trim()
    .toUpperCase();
  if (itemMachNorm !== targetNorm) return false;

  const rattach = String(item.rattachement_type || '').trim().toUpperCase();
  if (rattach === 'STOCK' || rattach === 'RESERVE' || rattach === 'ZONE') return false;

  const st = getNormalizedWarehouseStatus(item);
  if (
    st.includes('BOBINAGE') ||
    st.includes('REPARATION') ||
    st.includes('RESERVE') ||
    st.includes('STOCK') ||
    st.includes('REFORME') ||
    st.includes('REBUT') ||
    st.includes('HORS SERVICE') ||
    st.includes('ARCHIVE')
  ) {
    return false;
  }

  return true;
}

/**
 * Determines whether a physical warehouse item is an available spare `COMPONENT` eligible for Swap-In.
 * Strictly rejects items that are already `MONTE`, `EN_BOBINAGE`, `EN_REPARATION`, `REFORME`, `ARCHIVE`, or non-`COMPONENT`.
 */
export function isWarehouseItemAvailableForSwapIn(
  item: IWarehouseItem | null | undefined
): boolean {
  if (!item || !isWarehouseComponent(item)) return false;

  const rattach = String(item.rattachement_type || '').trim().toUpperCase();
  const hasAssignedMachine = Boolean(
    String(item.id_machine_registered || item.id_machine || '').trim()
  );
  const st = getNormalizedWarehouseStatus(item);

  // Reject anything currently mounted on a machine
  if (
    rattach === 'MACHINE' ||
    st.includes('MONTE') ||
    (hasAssignedMachine && !st.includes('RESERVE') && !st.includes('STOCK') && !st.includes('DISPONIBLE') && !st.includes('RETOURNE'))
  ) {
    return false;
  }

  // Reject anything under repair, rewinding, scrapped, archived, or out of service
  if (
    st.includes('BOBINAGE') ||
    st.includes('REPARATION') ||
    st.includes('ATELIER') ||
    st.includes('REFORME') ||
    st.includes('REBUT') ||
    st.includes('HORS SERVICE') ||
    st.includes('HS') ||
    st.includes('ARCHIVE') ||
    st.includes('A_REMPLACER') ||
    st.includes('A REMPLACER')
  ) {
    return false;
  }

  // Must explicitly be in reserve/stock/available/returned-OK or clean unassigned stock
  if (
    st === '' ||
    st.includes('RESERVE') ||
    st.includes('DISPONIBLE') ||
    st.includes('STOCK') ||
    st.includes('RETOURNE OK') ||
    st.includes('TERMINE ATELIER OK') ||
    st.includes('OPERATIONNEL') ||
    st.includes('ACTIF')
  ) {
    return true;
  }

  return false;
}

export interface ExecuteAtomicComponentSwapParams {
  machine: IMachine | null | undefined;
  outgoingItemId: string;
  incomingItemId: string;
  outgoingNextStatus: AtomicSwapOutgoingStatus;
  warehouseItems: IWarehouseItem[];
  machineElementsLedger: MachineElement[];
  meterReadings?: IMeterReading[];
  functionalTag?: string;
  subsystemCode?: Iso14224SubsystemCode;
  reason?: string;
  actor?: string;
  actorRole?: string;
  isSoloExpert?: boolean;
  dateIso?: string;
  fournisseurExterne?: string;
  natureTravail?: string;
}

export interface ExecuteAtomicComponentSwapOutcome {
  ok: boolean;
  error?: string;
  nextWarehouseItems: IWarehouseItem[];
  nextLedger: MachineElement[];
  updatedOutgoing?: IWarehouseItem;
  updatedIncoming?: IWarehouseItem;
  functionalTag?: string;
  subsystemCode?: Iso14224SubsystemCode;
  installCounter?: number;
  sortieExternePayload?: Partial<SortieExterneItem> & Record<string, unknown>;
  auditBefore?: Record<string, unknown>;
  auditAfter?: Record<string, unknown>;
}

/**
 * Pure domain execution engine for **Atomic Asset Swap (IEC 81346)**:
 * - Unmounts `outgoingItem` without losing any prior `historique_bobinage` or `swap_history`.
 * - Mounts `incomingItem` onto the exact same `functional_tag` and `subsystem_code`.
 * - Anchors `compteur_installation` via `resolveInstallationCounter(machine, meterReadings, dateIso)` and resets wear to 0h.
 * - Updates matching `machineElementsLedger` row (if any) without duplicating Entrepôt rows.
 * - Prepares a linked `SortieExterne` payload if `outgoingNextStatus === 'EN_BOBINAGE'`.
 * - Strictly NEVER reads or mutates consumable `rawStock` or `mouvements`.
 */
export function executeAtomicComponentSwap(
  params: ExecuteAtomicComponentSwapParams
): ExecuteAtomicComponentSwapOutcome {
  const {
    machine,
    outgoingItemId,
    incomingItemId,
    outgoingNextStatus,
    warehouseItems = [],
    machineElementsLedger = [],
    meterReadings = [],
    functionalTag,
    subsystemCode,
    reason = '',
    actor = 'Responsable Maintenance',
    actorRole,
    isSoloExpert = false,
    dateIso,
    fournisseurExterne,
    natureTravail,
  } = params;

  const abort = (error: string): ExecuteAtomicComponentSwapOutcome => ({
    ok: false,
    error,
    nextWarehouseItems: warehouseItems,
    nextLedger: machineElementsLedger,
  });

  // 1. Fail-closed RBAC guard
  if (!canExecuteAtomicComponentSwap(actorRole, isSoloExpert)) {
    return abort(
      'Accès refusé (RBAC) : votre rôle ne permet pas d’exécuter une permutation atomique de composant.'
    );
  }

  // 2. Machine active validation
  if (!machine) {
    return abort('Machine cible introuvable pour la permutation atomique.');
  }
  const machineCode = resolveMachineCode(machine);
  if (!machineCode) {
    return abort('Identifiant machine invalide pour la permutation atomique.');
  }
  const machineStatusUpper = String(machine.status || machine.statut || '').trim().toUpperCase();
  if (machine.is_active === false || machineStatusUpper === 'ARCHIVEE' || machineStatusUpper === 'ARCHIVE') {
    return abort(
      `Permutation refusée : la machine ${machineCode} est archivée et ne peut pas recevoir de composant.`
    );
  }

  // 3. Destination status validation
  if (!VALID_OUTGOING_SWAP_STATUSES.includes(outgoingNextStatus)) {
    return abort(
      `Statut de destination invalide (${String(outgoingNextStatus)}). Valeurs autorisées : EN_BOBINAGE, EN_RESERVE, REFORME.`
    );
  }

  // 4. Outgoing & Incoming item lookup
  const outKeyNorm = String(outgoingItemId || '').trim().toUpperCase();
  const inKeyNorm = String(incomingItemId || '').trim().toUpperCase();
  if (!outKeyNorm || !inKeyNorm) {
    return abort('Les identifiants des composants sortant et entrant sont obligatoires.');
  }
  if (outKeyNorm === inKeyNorm) {
    return abort('Permutation impossible : le composant entrant doit être distinct du composant sortant.');
  }

  const matchesItem = (item: IWarehouseItem, targetUpper: string): boolean => {
    const candidates = [item.id_warehouse_item, item.id, item.code, item.ref]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);
    return candidates.includes(targetUpper);
  };

  const outgoingIndex = warehouseItems.findIndex((w) => matchesItem(w, outKeyNorm));
  const incomingIndex = warehouseItems.findIndex((w) => matchesItem(w, inKeyNorm));

  if (outgoingIndex === -1) {
    return abort(`Composant sortant introuvable dans l'Entrepôt : ${outgoingItemId}.`);
  }
  if (incomingIndex === -1) {
    return abort(`Composant de rechange introuvable dans l'Entrepôt : ${incomingItemId}.`);
  }
  if (outgoingIndex === incomingIndex) {
    return abort('Permutation impossible : le composant entrant et le composant sortant désignent le même actif.');
  }

  const outgoingItem = warehouseItems[outgoingIndex];
  const incomingItem = warehouseItems[incomingIndex];

  if (!isWarehouseComponent(outgoingItem)) {
    return abort(
      `Permutation refusée : l'élément sortant (${resolveWarehouseItemKey(outgoingItem)}) n'est pas un COMPONENT sérialisé.`
    );
  }
  if (!isWarehouseComponent(incomingItem)) {
    return abort(
      `Permutation refusée : l'élément entrant (${resolveWarehouseItemKey(incomingItem)}) n'est pas un COMPONENT sérialisé.`
    );
  }

  if (!isWarehouseItemMountedOnMachine(outgoingItem, machineCode)) {
    return abort(
      `Permutation refusée : le composant sortant (${resolveWarehouseItemKey(outgoingItem)}) n'est pas actuellement monté sur ${machineCode}.`
    );
  }

  if (!isWarehouseItemAvailableForSwapIn(incomingItem)) {
    return abort(
      `Permutation refusée : le composant entrant (${resolveWarehouseItemKey(incomingItem)}) n'est pas disponible en réserve (statut actuel : ${String(
        incomingItem.status || incomingItem.statut || incomingItem.etat || 'Inconnu'
      )}).`
    );
  }

  // 5. Resolve IEC 81346 subsystem, Functional Location Tag, and installation counter
  const effectiveDateIso =
    String(dateIso || '').trim() || new Date().toISOString().split('T')[0];
  const resolvedSubsystem: Iso14224SubsystemCode =
    normalizeIso14224Subsystem(subsystemCode) ||
    normalizeIso14224Subsystem(outgoingItem.subsystem_code) ||
    normalizeIso14224Subsystem(incomingItem.subsystem_code) ||
    inferSubsystemCodeFromElement(outgoingItem);

  const existingTags: string[] = [];
  for (const w of warehouseItems) {
    if (w?.functional_tag) existingTags.push(String(w.functional_tag));
  }
  for (const el of machineElementsLedger) {
    if (el?.functional_tag) existingTags.push(String(el.functional_tag));
  }

  const resolvedTag =
    String(functionalTag || outgoingItem.functional_tag || '').trim().toUpperCase() ||
    generateFunctionalTag(
      machineCode,
      resolvedSubsystem,
      inferElementTagPrefix(outgoingItem),
      existingTags
    );

  const installCounter = resolveInstallationCounter(machine, meterReadings, effectiveDateIso);

  const resolvedOutgoingKey = resolveWarehouseItemKey(outgoingItem);
  const resolvedIncomingKey = resolveWarehouseItemKey(incomingItem);
  const cleanReason = String(reason || '').trim() || `Permutation atomique sur ${resolvedTag}`;
  const cleanActor = String(actor || 'Responsable Maintenance').trim();
  const nowTimestamp = new Date().toISOString();

  // 6. Build immutable swap_history entries
  const swapOutEntry: IAssetSwapHistoryEntry = {
    date: effectiveDateIso,
    action: 'SWAP_OUT',
    machine_id: machineCode,
    functional_tag: resolvedTag,
    subsystem_code: resolvedSubsystem,
    counterpart_item_id: resolvedIncomingKey,
    reason: cleanReason,
    actor: cleanActor,
  };

  const swapInEntry: IAssetSwapHistoryEntry = {
    date: effectiveDateIso,
    action: 'SWAP_IN',
    machine_id: machineCode,
    functional_tag: resolvedTag,
    subsystem_code: resolvedSubsystem,
    counterpart_item_id: resolvedOutgoingKey,
    reason: cleanReason,
    actor: cleanActor,
  };

  const outMeta = OUTGOING_STATUS_METADATA[outgoingNextStatus];

  const updatedOutgoing: IWarehouseItem = {
    ...outgoingItem,
    rattachement_type: 'STOCK',
    id_machine_registered: '',
    id_machine: '',
    status: outMeta.statusLabel,
    statut: outMeta.statusLabel,
    etat: outMeta.statusLabel,
    emplacement: outMeta.emplacement,
    subsystem_code: resolvedSubsystem,
    functional_tag: undefined,
    historique_bobinage: Array.isArray(outgoingItem.historique_bobinage)
      ? [...outgoingItem.historique_bobinage]
      : [],
    swap_history: [
      ...(Array.isArray(outgoingItem.swap_history) ? outgoingItem.swap_history : []),
      swapOutEntry,
    ],
    updated_at: nowTimestamp,
  };

  const updatedIncoming: IWarehouseItem = {
    ...incomingItem,
    rattachement_type: 'MACHINE',
    id_machine_registered: machineCode,
    id_machine: machineCode,
    status: 'Monté',
    statut: 'Monté',
    etat: 'Monté',
    emplacement: resolvedTag,
    emplacement_machine: resolvedTag,
    subsystem_code: resolvedSubsystem,
    functional_tag: resolvedTag,
    date_installation: effectiveDateIso,
    date_montage: effectiveDateIso,
    heures_actuelles: 0,
    ...(installCounter !== undefined ? { compteur_installation: installCounter } : {}),
    historique_bobinage: Array.isArray(incomingItem.historique_bobinage)
      ? [...incomingItem.historique_bobinage]
      : [],
    swap_history: [
      ...(Array.isArray(incomingItem.swap_history) ? incomingItem.swap_history : []),
      swapInEntry,
    ],
    updated_at: nowTimestamp,
  };

  const nextWarehouseItems = warehouseItems.slice();
  nextWarehouseItems[outgoingIndex] = updatedOutgoing;
  nextWarehouseItems[incomingIndex] = updatedIncoming;

  // 7. Update any explicit ledger record pointing to outgoingItem / functionalTag on this machine
  //    using copy-on-write (zero array allocation when no explicit ledger row matches).
  const machineCodeUpper = machineCode.toUpperCase();
  const outgoingKeyUpper = resolvedOutgoingKey.toUpperCase();
  let nextLedger: MachineElement[] = machineElementsLedger;

  for (let i = 0; i < machineElementsLedger.length; i++) {
    const el = machineElementsLedger[i];
    if (!el) continue;
    const elMachNorm = String(el.id_machine_registered || '').trim().toUpperCase();
    if (elMachNorm !== machineCodeUpper) continue;

    const elRefUpper = String(el.ref_element || el.ref || '').trim().toUpperCase();
    const elTagUpper = String(el.functional_tag || '').trim().toUpperCase();
    const isTargetRow =
      elRefUpper === outgoingKeyUpper || (Boolean(elTagUpper) && elTagUpper === resolvedTag);

    if (!isTargetRow) continue;

    if (nextLedger === machineElementsLedger) {
      nextLedger = machineElementsLedger.slice();
    }
    nextLedger[i] = {
      ...el,
      ref_element: resolvedIncomingKey,
      ref: resolvedIncomingKey,
      designation: String(incomingItem.designation || el.designation || resolvedIncomingKey),
      subsystem_code: resolvedSubsystem,
      functional_tag: resolvedTag,
      emplacement_machine: resolvedTag,
      date_installation: effectiveDateIso,
      heures_actuelles: 0,
      ...(installCounter !== undefined ? { compteur_installation: installCounter } : {}),
      statut: 'OPERATIONNEL',
      swap_history: [
        ...(Array.isArray(el.swap_history) ? el.swap_history : []),
        swapInEntry,
      ],
      remarques: el.remarques
        ? `${el.remarques} | Swap ${effectiveDateIso}: ${resolvedOutgoingKey} → ${resolvedIncomingKey}`
        : `Swap ${effectiveDateIso}: ${resolvedOutgoingKey} → ${resolvedIncomingKey}`,
    };
  }

  // 8. Optional automatic SortieExterne payload when outgoingNextStatus === 'EN_BOBINAGE'
  const sortieExternePayload: (Partial<SortieExterneItem> & Record<string, unknown>) | undefined =
    outgoingNextStatus === 'EN_BOBINAGE'
      ? {
          categorie_flux: 'SOUS_TRAITANCE_EXTERNE',
          id_machine: machineCode,
          code_moteur_reel: resolvedOutgoingKey,
          id_composant: resolvedOutgoingKey,
          id_family: String(outgoingItem.id_family || 'FAM-MOTEUR-ELEC-001'),
          id_template: String(outgoingItem.id_template || outgoingItem.id_templates || 'TPL-MOT-ASYNC-001'),
          designation_moteur: String(outgoingItem.designation || resolvedOutgoingKey),
          nature_travail: String(natureTravail || 'Bobinage & Révision (Permutation Atomique)').trim(),
          type_probleme: cleanReason,
          observation_probleme: `Déposé par permutation atomique sur ${machineCode} [${resolvedTag}] — remplacé par ${resolvedIncomingKey}.`,
          fournisseur_externe: String(fournisseurExterne || 'Atelier Bobinage Externe').trim(),
          date_demontage: effectiveDateIso,
          date_expedition: effectiveDateIso,
          technicien_demontage: cleanActor,
          etat: 'En réparation externe',
          note: `Swap Atomique ${resolvedTag} : ${resolvedOutgoingKey} → ${resolvedIncomingKey}`,
        }
      : undefined;

  const auditBefore: Record<string, unknown> = {
    machine_id: machineCode,
    functional_tag: outgoingItem.functional_tag || null,
    subsystem_code: outgoingItem.subsystem_code || null,
    outgoing: {
      id: resolvedOutgoingKey,
      designation: outgoingItem.designation,
      status: outgoingItem.status || outgoingItem.statut || 'Monté',
      id_machine_registered: outgoingItem.id_machine_registered || outgoingItem.id_machine || machineCode,
    },
    incoming: {
      id: resolvedIncomingKey,
      designation: incomingItem.designation,
      status: incomingItem.status || incomingItem.statut || 'En réserve',
      id_machine_registered: incomingItem.id_machine_registered || incomingItem.id_machine || '',
    },
  };

  const auditAfter: Record<string, unknown> = {
    machine_id: machineCode,
    functional_tag: resolvedTag,
    subsystem_code: resolvedSubsystem,
    install_counter: installCounter ?? null,
    outgoing_next_status: outgoingNextStatus,
    reason: cleanReason,
    outgoing: {
      id: resolvedOutgoingKey,
      status: updatedOutgoing.status,
      rattachement_type: updatedOutgoing.rattachement_type,
      swap_history_count: updatedOutgoing.swap_history?.length ?? 0,
    },
    incoming: {
      id: resolvedIncomingKey,
      status: updatedIncoming.status,
      rattachement_type: updatedIncoming.rattachement_type,
      id_machine_registered: updatedIncoming.id_machine_registered,
      functional_tag: updatedIncoming.functional_tag,
      subsystem_code: updatedIncoming.subsystem_code,
      compteur_installation: updatedIncoming.compteur_installation ?? null,
      swap_history_count: updatedIncoming.swap_history?.length ?? 0,
    },
  };

  return {
    ok: true,
    nextWarehouseItems,
    nextLedger,
    updatedOutgoing,
    updatedIncoming,
    functionalTag: resolvedTag,
    subsystemCode: resolvedSubsystem,
    installCounter,
    sortieExternePayload,
    auditBefore,
    auditAfter,
  };
}

export { ISO14224_SUBSYSTEMS };
