import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AuditLogEntry,
  CriticalityClass,
  EngineeringRecord,
  IsoPmActivityCode,
  LocalPeerSyncConfig,
  Machine,
  MachineConditionType,
  MachineDocCategory,
  MachineDocumentMeta,
  MachinePmPlanItem,
  MachineSubSystemCode,
  PeerSyncPacket,
  PlantZone,
  PmStrategyType,
  ReceivedPeerInboxItem,
  SparePartCatalogueItem,
  SparePartDomainPrefix,
  TechKnowledgeNote,
  TechnicianProfile,
  WorkShiftLog,
} from '../domain/types';
import { SEED_MACHINES, SEED_RECORDS } from '../domain/seedData';
import {
  DEFAULT_LOCAL_SYNC_CONFIG,
  DEFAULT_TECHNICIAN_PROFILE,
  formatTechnicianSignature,
  SEED_TECH_NOTES,
  SEED_WORK_LOGS,
  SEED_ZONES,
} from '../domain/profileAndZonesLogic';
import { createAuditLogEntry, mergeLedgerData } from '../domain/ledgerLogic';
import {
  adjustSparePartStockQty,
  buildCustomMachinePmPlan,
  ensureMachineBomAndPmInitialized,
  INITIAL_SPARE_PARTS_CATALOGUE,
  instantiateAssemblyTemplateOnMachine,
  upsertSparePartInCatalogue,
} from '../domain/isoCatalog';
import { applyOneTapPmCompletion } from '../domain/preventiveCalendarLogic';
import { computeFleetCognitionSummary } from '../domain/industrialCognition';
import {
  advanceBootState,
  BootPipelineState,
  createInitialBootState,
  formatBootStageDetail,
} from '../domain/bootPipeline';
import {
  deleteMachineDocumentRecord,
  loadLedgerData,
  persistLedgerData,
  PersistentStorageDiagnostics,
  requestAndInspectPersistentStorage,
  saveMachineDocumentRecord,
  StorageBackendType,
} from '../storage/db';
import { inspectPdfArrayBuffer } from '../utils/documentEngine';
import { PeerNetworkClient, PeerSyncSnapshot } from '../platform/peerNetworkClient';
import { normalizeSyncChannelCode } from '../domain/peerSyncProtocol';

export function useLedgerStore() {
  const [rawMachines, setRawMachines] = useState<Machine[]>(SEED_MACHINES);
  const [records, setRecords] = useState<EngineeringRecord[]>(SEED_RECORDS);
  const [spareParts, setSpareParts] = useState<SparePartCatalogueItem[]>(
    INITIAL_SPARE_PARTS_CATALOGUE
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [zones, setZones] = useState<PlantZone[]>(SEED_ZONES);
  const [techNotes, setTechNotes] = useState<TechKnowledgeNote[]>(SEED_TECH_NOTES);
  const [workLogs, setWorkLogs] = useState<WorkShiftLog[]>(SEED_WORK_LOGS);
  const [profile, setProfile] = useState<TechnicianProfile>(DEFAULT_TECHNICIAN_PROFILE);
  const [localSyncConfig, setLocalSyncConfig] = useState<LocalPeerSyncConfig>(
    DEFAULT_LOCAL_SYNC_CONFIG
  );
  const [documentsMeta, setDocumentsMeta] = useState<MachineDocumentMeta[]>([]);

  const [storageBackend, setStorageBackend] = useState<StorageBackendType>('IndexedDB');
  const [storageDiagnostics, setStorageDiagnostics] = useState<PersistentStorageDiagnostics>({
    persisted: false,
    supported: true,
    usageBytes: 0,
    quotaBytes: 0,
  });
  const [isLoaded, setIsLoaded] = useState(false);
  const [bootState, setBootState] = useState<BootPipelineState>(createInitialBootState);
  const [peerSyncSnapshot, setPeerSyncSnapshot] = useState<PeerSyncSnapshot>({
    status: 'connecting',
    roomCode: DEFAULT_LOCAL_SYNC_CONFIG.syncChannelCode,
    pinProtected: false,
    latencyMs: null,
    livePeers: [],
    lanUrls: [],
    latestServerSeq: 0,
    outboxCount: 0,
    lastSyncIso: null,
    lastError: null,
  });
  const [peerInbox, setPeerInbox] = useState<ReceivedPeerInboxItem[]>([]);
  const [lastIncomingPeerEvent, setLastIncomingPeerEvent] = useState<ReceivedPeerInboxItem | null>(
    null
  );
  const peerClientRef = useRef<PeerNetworkClient | null>(null);

  // Every machine is enriched with its IEC 81346 3-System BOM tree, inherited PM plans, and Reverse-Engineered CM failure history
  const machines = useMemo(
    () => rawMachines.map((m) => ensureMachineBomAndPmInitialized(m, records)),
    [rawMachines, records]
  );

  const mountedRef = useRef(true);
  const machinesRef = useRef<Machine[]>(machines);
  const recordsRef = useRef<EngineeringRecord[]>(records);
  const sparePartsRef = useRef<SparePartCatalogueItem[]>(spareParts);
  const auditLogsRef = useRef<AuditLogEntry[]>(auditLogs);
  const zonesRef = useRef<PlantZone[]>(zones);
  const techNotesRef = useRef<TechKnowledgeNote[]>(techNotes);
  const workLogsRef = useRef<WorkShiftLog[]>(workLogs);
  const profileRef = useRef<TechnicianProfile>(profile);
  const localSyncConfigRef = useRef<LocalPeerSyncConfig>(localSyncConfig);
  const documentsMetaRef = useRef<MachineDocumentMeta[]>(documentsMeta);

  machinesRef.current = machines;
  recordsRef.current = records;
  sparePartsRef.current = spareParts;
  auditLogsRef.current = auditLogs;
  zonesRef.current = zones;
  techNotesRef.current = techNotes;
  workLogsRef.current = workLogs;
  profileRef.current = profile;
  localSyncConfigRef.current = localSyncConfig;
  documentsMetaRef.current = documentsMeta;

  const refreshStorageDiagnostics = useCallback(async () => {
    const diag = await requestAndInspectPersistentStorage();
    if (mountedRef.current) {
      setStorageDiagnostics(diag);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const bootStartedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const getElapsedMs = () =>
      Math.max(
        1,
        Math.round(
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) - bootStartedAt
        )
      );

    const probeServiceWorkerReadiness = async (): Promise<boolean> => {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
        return false;
      }
      try {
        const reg = await Promise.race([
          navigator.serviceWorker.getRegistration(),
          new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), 260)),
        ]);
        return Boolean(reg && (reg.active || reg.waiting || reg.installing));
      } catch {
        return false;
      }
    };

    const runRealBootPipeline = async () => {
      const storageDiagPromise = requestAndInspectPersistentStorage();

      const data = await loadLedgerData((evt) => {
        if (!mountedRef.current) return;
        const elapsedMs = getElapsedMs();
        if (evt.stage === 'STORAGE_OPEN') {
          setBootState((prev) => {
            const next = advanceBootState(prev, 'STORAGE_OPEN', {
              elapsedMs,
              backend: evt.backend,
              headline: `Connexion ${evt.backend} vérifiée`,
            });
            return { ...next, detail: formatBootStageDetail('STORAGE_OPEN', next) };
          });
        } else if (evt.stage === 'DATA_HYDRATED') {
          setBootState((prev) => {
            const next = advanceBootState(prev, 'DATA_HYDRATED', {
              elapsedMs,
              backend: evt.backend,
              headline: 'Parc machines & archives chargés',
              metrics: {
                machineCount: evt.machineCount ?? 0,
                recordCount: evt.recordCount ?? 0,
                sparePartCount: evt.sparePartCount ?? 0,
                auditCount: evt.auditCount ?? 0,
              },
            });
            return { ...next, detail: formatBootStageDetail('DATA_HYDRATED', next) };
          });
        }
      });

      const diag = await storageDiagPromise;
      if (!mountedRef.current) return;

      // Stage 3: Real IEC 81346 BOM hydration + Deterministic Industrial Cognition computation
      const enrichedMachines = data.machines.map((m) =>
        ensureMachineBomAndPmInitialized(m, data.records)
      );
      let bomNodeCount = 0;
      let pmPlanCount = 0;
      for (const m of enrichedMachines) {
        bomNodeCount += (m.bomNodes || []).length;
        pmPlanCount += (m.pmPlans || []).length;
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      const cognitionSummary = computeFleetCognitionSummary(
        enrichedMachines,
        data.records,
        data.spareParts,
        todayIso
      );
      const activeAlertsCount =
        cognitionSummary.pmStockConflicts.length +
        cognitionSummary.badActors.length +
        cognitionSummary.openHoldsCount;

      const cognitionElapsedMs = getElapsedMs();
      setBootState((prev) => {
        const next = advanceBootState(prev, 'COGNITION_SYNC', {
          elapsedMs: cognitionElapsedMs,
          backend: data.backend,
          storagePersisted: diag.persisted,
          headline: 'Cognition industrielle synchronisée',
          metrics: {
            machineCount: enrichedMachines.length,
            recordCount: data.records.length,
            sparePartCount: data.spareParts.length,
            auditCount: data.auditLogs.length,
            bomNodeCount,
            pmPlanCount,
            fleetHealthScore: cognitionSummary.fleetHealthScore,
            activeAlertsCount,
          },
        });
        return { ...next, detail: formatBootStageDetail('COGNITION_SYNC', next) };
      });

      // Check URL ?syncRoom=... deep-link override for instant colleague pairing
      let effectiveSyncConfig = data.localSyncConfig;
      if (typeof window !== 'undefined') {
        const roomParam = new URLSearchParams(window.location.search).get('syncRoom');
        if (roomParam && roomParam.trim()) {
          effectiveSyncConfig = {
            ...effectiveSyncConfig,
            syncChannelCode: normalizeSyncChannelCode(roomParam),
          };
        }
      }

      // Hydrate live React store immediately with real verified data
      setRawMachines(enrichedMachines);
      setRecords(data.records);
      setAuditLogs(data.auditLogs);
      setSpareParts(data.spareParts);
      setZones(data.zones);
      setTechNotes(data.techNotes);
      setWorkLogs(data.workLogs);
      setProfile(data.profile);
      setLocalSyncConfig(effectiveSyncConfig);
      setDocumentsMeta(data.documentsMeta);
      setStorageBackend(data.backend);
      setStorageDiagnostics(diag);

      // Stage 4: Real Service Worker / Offline Cache readiness verification
      const swReady = await probeServiceWorkerReadiness();
      if (!mountedRef.current) return;

      const finalElapsedMs = getElapsedMs();
      setBootState((prev) => {
        const next = advanceBootState(prev, 'PWA_READY', {
          elapsedMs: finalElapsedMs,
          backend: data.backend,
          storagePersisted: diag.persisted,
          swReady,
          headline: 'Poste terrain calibré & prêt',
        });
        return { ...next, detail: formatBootStageDetail('PWA_READY', next) };
      });
      setIsLoaded(true);
    };

    void runRealBootPipeline();

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const syncData = useCallback(
    async (
      nextMachines: Machine[],
      nextRecords: EngineeringRecord[],
      nextAuditLogs: AuditLogEntry[] = auditLogsRef.current,
      nextSpareParts: SparePartCatalogueItem[] = sparePartsRef.current,
      extras?: {
        zones?: PlantZone[];
        techNotes?: TechKnowledgeNote[];
        workLogs?: WorkShiftLog[];
        profile?: TechnicianProfile;
        localSyncConfig?: LocalPeerSyncConfig;
      }
    ) => {
      const enrichedMachines = nextMachines.map((m) =>
        ensureMachineBomAndPmInitialized(m, nextRecords)
      );
      const nextZones = extras?.zones ?? zonesRef.current;
      const nextTechNotes = extras?.techNotes ?? techNotesRef.current;
      const nextWorkLogs = extras?.workLogs ?? workLogsRef.current;
      const nextProfile = extras?.profile ?? profileRef.current;
      const nextLocalSyncConfig = extras?.localSyncConfig ?? localSyncConfigRef.current;

      machinesRef.current = enrichedMachines;
      recordsRef.current = nextRecords;
      auditLogsRef.current = nextAuditLogs;
      sparePartsRef.current = nextSpareParts;
      zonesRef.current = nextZones;
      techNotesRef.current = nextTechNotes;
      workLogsRef.current = nextWorkLogs;
      profileRef.current = nextProfile;
      localSyncConfigRef.current = nextLocalSyncConfig;

      setRawMachines(enrichedMachines);
      setRecords(nextRecords);
      setAuditLogs(nextAuditLogs);
      setSpareParts(nextSpareParts);
      setZones(nextZones);
      setTechNotes(nextTechNotes);
      setWorkLogs(nextWorkLogs);
      setProfile(nextProfile);
      setLocalSyncConfig(nextLocalSyncConfig);

      const backend = await persistLedgerData(
        enrichedMachines,
        nextRecords,
        nextAuditLogs,
        nextSpareParts,
        {
          zones: nextZones,
          techNotes: nextTechNotes,
          workLogs: nextWorkLogs,
          profile: nextProfile,
          localSyncConfig: nextLocalSyncConfig,
        }
      );
      if (mountedRef.current) {
        setStorageBackend(backend);
        void refreshStorageDiagnostics();
      }
    },
    [refreshStorageDiagnostics]
  );

  const addSparePartToCatalogue = useCallback(
    (draft: {
      domainPrefix: SparePartDomainPrefix;
      groupNoun: string;
      typeModifier: string;
      designationSpecs: string;
      oemStandard?: string;
      stockQty?: number;
      reorderPoint?: number;
      criticality?: CriticalityClass;
      linkedMachineTag?: string;
    }): SparePartCatalogueItem => {
      const { item, parts: nextParts } = upsertSparePartInCatalogue(
        sparePartsRef.current,
        draft
      );

      sparePartsRef.current = nextParts;
      setSpareParts(nextParts);
      void persistLedgerData(
        machinesRef.current,
        recordsRef.current,
        auditLogsRef.current,
        nextParts,
        {
          zones: zonesRef.current,
          techNotes: techNotesRef.current,
          workLogs: workLogsRef.current,
          profile: profileRef.current,
          localSyncConfig: localSyncConfigRef.current,
        }
      );
      return item;
    },
    []
  );

  const installAssemblyTemplate = useCallback(
    async (
      machineId: string,
      templateId: string,
      options?: {
        customName?: string;
        subSystem?: MachineSubSystemCode;
        customSpecs?: Record<string, string>;
        criticality?: CriticalityClass;
      }
    ): Promise<string | null> => {
      const targetMachine = machinesRef.current.find((m) => m.id === machineId);
      if (!targetMachine) return null;

      const { newNode, inheritedPmPlans } = instantiateAssemblyTemplateOnMachine(
        targetMachine,
        templateId,
        options
      );

      const updatedMachine: Machine = {
        ...targetMachine,
        bomNodes: [...(targetMachine.bomNodes || []), newNode],
        pmPlans: [...(targetMachine.pmPlans || []), ...inheritedPmPlans],
        updatedAt: new Date().toISOString(),
      };

      const nextParts = sparePartsRef.current.map((sp) => {
        if (
          newNode.linkedSparePartSkus.includes(sp.sku) &&
          !sp.linkedMachineTags.includes(newNode.tag)
        ) {
          return {
            ...sp,
            linkedMachineTags: [...sp.linkedMachineTags, newNode.tag],
          };
        }
        return sp;
      });

      const nextMachines = machinesRef.current.map((m) =>
        m.id === machineId ? updatedMachine : m
      );

      const auditEntry = createAuditLogEntry({
        actor: formatTechnicianSignature(profileRef.current),
        action: 'MACHINE_UPDATED',
        targetCode: `${targetMachine.code} · ${newNode.tag}`,
        summary: `Installation standard IEC 81346 « ${newNode.name} » (${newNode.tag}) + Héritage automatique de ${inheritedPmPlans.length} gamme(s) préventive(s) EN 13306.`,
      });

      await syncData(
        nextMachines,
        recordsRef.current,
        [auditEntry, ...auditLogsRef.current],
        nextParts
      );

      return newNode.tag;
    },
    [syncData]
  );

  const saveRecord = useCallback(
    async (savedRecord: EngineeringRecord): Promise<boolean> => {
      const currentRecords = recordsRef.current;
      const previous = currentRecords.find((r) => r.id === savedRecord.id);
      const exists = Boolean(previous);

      const nextRecords = exists
        ? currentRecords.map((r) => (r.id === savedRecord.id ? savedRecord : r))
        : [savedRecord, ...currentRecords];

      const targetMachine = machinesRef.current.find((m) => m.id === savedRecord.machineId);
      const machineCode = targetMachine?.code || 'N/A';

      // Reverse Engineering: link any consumed spare part SKUs in RCA rows to the Functional Location Tag
      let nextParts = sparePartsRef.current;
      if (savedRecord.type === 'corrective' && savedRecord.rca?.length > 0) {
        let partsChanged = false;
        const candidateParts = sparePartsRef.current.map((sp) => {
          let updatedSp = sp;
          for (const row of savedRecord.rca) {
            if (row.sparePartSku === sp.sku) {
              const tagToLink = row.bomNodeTag || `${machineCode}-PWR`;
              if (!updatedSp.linkedMachineTags.includes(tagToLink)) {
                updatedSp = {
                  ...updatedSp,
                  linkedMachineTags: [...updatedSp.linkedMachineTags, tagToLink],
                };
                partsChanged = true;
              }
              if (!exists && row.sparePartQty && row.sparePartQty > 0) {
                updatedSp = {
                  ...updatedSp,
                  stockQty: Math.max(0, updatedSp.stockQty - row.sparePartQty),
                };
                partsChanged = true;
              }
            }
          }
          return updatedSp;
        });

        if (partsChanged) {
          nextParts = candidateParts;
        }
      }

      const newAudits: AuditLogEntry[] = [];
      const isNewRevision =
        exists && (savedRecord.revision || 1) > (previous?.revision || 1);

      newAudits.push(
        createAuditLogEntry({
          actor: savedRecord.technician,
          action: isNewRevision
            ? 'RECORD_NEW_REVISION'
            : exists
            ? 'RECORD_UPDATED'
            : 'RECORD_CREATED',
          targetCode: `${savedRecord.refNumber} (${machineCode})`,
          summary: isNewRevision
            ? `Révision Rév. ${savedRecord.revision} enregistrée : ${savedRecord.title}`
            : `${exists ? 'Mise à jour' : 'Création'} fiche [${savedRecord.status}] : ${savedRecord.title}`,
        })
      );

      if (
        savedRecord.safetyNote &&
        savedRecord.safetyNote !== (previous?.safetyNote || '')
      ) {
        newAudits.push(
          createAuditLogEntry({
            actor: savedRecord.technician,
            action: 'LOTO_SAFETY_UPDATED',
            targetCode: `${machineCode} · ${savedRecord.refNumber}`,
            summary: `Consignation LOTO / HSE : ${savedRecord.safetyNote}`,
          })
        );
      }

      if (savedRecord.isApproved && !previous?.isApproved) {
        newAudits.push(
          createAuditLogEntry({
            actor: savedRecord.approvedBy || savedRecord.technician,
            action: 'RECORD_APPROVED',
            targetCode: `${savedRecord.refNumber} (Rév. ${savedRecord.revision || 1})`,
            summary: `Approbation et verrouillage officiel de la fiche technique.`,
          })
        );
      }

      const nextAuditLogs = [...newAudits, ...auditLogsRef.current].slice(0, 300);
      await syncData(machinesRef.current, nextRecords, nextAuditLogs, nextParts);
      return exists;
    },
    [syncData]
  );

  const approveRecord = useCallback(
    async (recordId: string, approverName?: string) => {
      const target = recordsRef.current.find((r) => r.id === recordId);
      if (!target || target.isApproved) return;

      const nowIso = new Date().toISOString();
      const actor = (
        approverName ||
        formatTechnicianSignature(profileRef.current) ||
        target.technician ||
        ''
      ).trim();
      const updatedRecord: EngineeringRecord = {
        ...target,
        isApproved: true,
        approvedAt: nowIso,
        approvedBy: actor || target.technician,
        updatedAt: nowIso,
      };

      const nextRecords = recordsRef.current.map((r) =>
        r.id === recordId ? updatedRecord : r
      );
      const auditEntry = createAuditLogEntry({
        actor: updatedRecord.approvedBy,
        action: 'RECORD_APPROVED',
        targetCode: `${updatedRecord.refNumber} (Rév. ${updatedRecord.revision || 1})`,
        summary: `Rapport approuvé et verrouillé en lecture seule (${updatedRecord.title}).`,
        nowIso,
      });

      await syncData(machinesRef.current, nextRecords, [
        auditEntry,
        ...auditLogsRef.current,
      ]);
    },
    [syncData]
  );

  const deleteRecord = useCallback(
    async (recordId: string) => {
      const target = recordsRef.current.find((r) => r.id === recordId);
      const nextRecords = recordsRef.current.filter((r) => r.id !== recordId);
      const nextAuditLogs = target
        ? [
            createAuditLogEntry({
              actor: formatTechnicianSignature(profileRef.current),
              action: 'RECORD_DELETED',
              targetCode: target.refNumber,
              summary: `Suppression de l'entrée « ${target.title} ».`,
            }),
            ...auditLogsRef.current,
          ]
        : auditLogsRef.current;

      await syncData(machinesRef.current, nextRecords, nextAuditLogs);
    },
    [syncData]
  );

  const saveMachine = useCallback(
    async (savedMachine: Machine): Promise<boolean> => {
      const currentMachines = machinesRef.current;
      const existing = currentMachines.find((m) => m.id === savedMachine.id);
      const exists = Boolean(existing);
      const mergedMachine: Machine = existing
        ? {
            ...savedMachine,
            bomNodes: savedMachine.bomNodes || existing.bomNodes,
            pmPlans: savedMachine.pmPlans || existing.pmPlans,
          }
        : savedMachine;

      const nextMachines = exists
        ? currentMachines.map((m) => (m.id === savedMachine.id ? mergedMachine : m))
        : [...currentMachines, mergedMachine];

      const auditEntry = createAuditLogEntry({
        actor: formatTechnicianSignature(profileRef.current),
        action: exists ? 'MACHINE_UPDATED' : 'MACHINE_CREATED',
        targetCode: savedMachine.code,
        summary: `${exists ? 'Modification' : 'Référencement'} machine : ${savedMachine.name} (${savedMachine.family}).`,
      });

      await syncData(nextMachines, recordsRef.current, [
        auditEntry,
        ...auditLogsRef.current,
      ]);
      return exists;
    },
    [syncData]
  );

  const deleteMachineWithRecords = useCallback(
    async (machineId: string) => {
      const target = machinesRef.current.find((m) => m.id === machineId);
      const nextMachines = machinesRef.current.filter((m) => m.id !== machineId);
      const nextRecords = recordsRef.current.filter((r) => r.machineId !== machineId);

      const nextAuditLogs = target
        ? [
            createAuditLogEntry({
              actor: formatTechnicianSignature(profileRef.current),
              action: 'MACHINE_DELETED',
              targetCode: target.code,
              summary: `Suppression de la machine ${target.code} (${target.name}) et de ses fiches rattachées.`,
            }),
            ...auditLogsRef.current,
          ]
        : auditLogsRef.current;

      await syncData(nextMachines, nextRecords, nextAuditLogs);
    },
    [syncData]
  );

  // =========================================================================
  // NEW: Zones Usine CRUD
  // =========================================================================
  const saveZone = useCallback(
    async (savedZone: PlantZone): Promise<boolean> => {
      const currentZones = zonesRef.current;
      const existing = currentZones.find((z) => z.id === savedZone.id || z.code === savedZone.code);
      const exists = Boolean(existing);
      const normalizedZone: PlantZone = existing
        ? { ...savedZone, id: existing.id }
        : savedZone;

      const nextZones = exists
        ? currentZones.map((z) => (z.id === normalizedZone.id ? normalizedZone : z))
        : [normalizedZone, ...currentZones];

      const auditEntry = createAuditLogEntry({
        actor: formatTechnicianSignature(profileRef.current),
        action: exists ? 'ZONE_UPDATED' : 'ZONE_CREATED',
        targetCode: normalizedZone.code,
        summary: `${exists ? 'Mise à jour' : 'Création'} zone usine : ${normalizedZone.name} (${normalizedZone.building} · Risque ${normalizedZone.riskLevel}).`,
      });

      await syncData(
        machinesRef.current,
        recordsRef.current,
        [auditEntry, ...auditLogsRef.current],
        sparePartsRef.current,
        { zones: nextZones }
      );
      return exists;
    },
    [syncData]
  );

  const deleteZone = useCallback(
    async (zoneId: string) => {
      const target = zonesRef.current.find((z) => z.id === zoneId);
      const nextZones = zonesRef.current.filter((z) => z.id !== zoneId);
      const nextAuditLogs = target
        ? [
            createAuditLogEntry({
              actor: formatTechnicianSignature(profileRef.current),
              action: 'ZONE_DELETED',
              targetCode: target.code,
              summary: `Suppression zone usine « ${target.name} » (${target.code}).`,
            }),
            ...auditLogsRef.current,
          ]
        : auditLogsRef.current;

      await syncData(
        machinesRef.current,
        recordsRef.current,
        nextAuditLogs,
        sparePartsRef.current,
        { zones: nextZones }
      );
    },
    [syncData]
  );

  // =========================================================================
  // NEW: Technician Profile & Local LAN Peer Sync Config
  // =========================================================================
  const saveProfile = useCallback(
    async (nextProfile: TechnicianProfile) => {
      const updated: TechnicianProfile = {
        ...nextProfile,
        updatedAt: new Date().toISOString(),
      };
      const auditEntry = createAuditLogEntry({
        actor: formatTechnicianSignature(updated),
        action: 'PROFILE_UPDATED',
        targetCode: updated.employeeId || 'TECH',
        summary: `Mise à jour profil technicien : ${updated.fullName} (${updated.role} · Zone ${updated.assignedZoneCode}).`,
      });
      await syncData(
        machinesRef.current,
        recordsRef.current,
        [auditEntry, ...auditLogsRef.current],
        sparePartsRef.current,
        { profile: updated }
      );
    },
    [syncData]
  );

  const saveLocalSyncConfig = useCallback(
    async (nextCfg: LocalPeerSyncConfig) => {
      await syncData(
        machinesRef.current,
        recordsRef.current,
        auditLogsRef.current,
        sparePartsRef.current,
        { localSyncConfig: nextCfg }
      );
    },
    [syncData]
  );

  // =========================================================================
  // NEW: Work Shift & Overtime Logs
  // =========================================================================
  const addWorkShiftLog = useCallback(
    async (draft: Omit<WorkShiftLog, 'id' | 'createdAt'>): Promise<WorkShiftLog> => {
      const nowIso = new Date().toISOString();
      const newLog: WorkShiftLog = {
        ...draft,
        id: `shift_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: nowIso,
      };
      const nextLogs = [newLog, ...workLogsRef.current.filter((w) => w.date !== draft.date)];
      await syncData(
        machinesRef.current,
        recordsRef.current,
        auditLogsRef.current,
        sparePartsRef.current,
        { workLogs: nextLogs }
      );
      return newLog;
    },
    [syncData]
  );

  const deleteWorkShiftLog = useCallback(
    async (id: string) => {
      const nextLogs = workLogsRef.current.filter((w) => w.id !== id);
      await syncData(
        machinesRef.current,
        recordsRef.current,
        auditLogsRef.current,
        sparePartsRef.current,
        { workLogs: nextLogs }
      );
    },
    [syncData]
  );

  // =========================================================================
  // NEW: Technician Knowledge Notes (Carnet de Savoir-Faire)
  // =========================================================================
  const saveTechNote = useCallback(
    async (note: TechKnowledgeNote): Promise<boolean> => {
      const currentNotes = techNotesRef.current;
      const exists = currentNotes.some((n) => n.id === note.id);
      const nextNotes = exists
        ? currentNotes.map((n) => (n.id === note.id ? note : n))
        : [note, ...currentNotes];

      await syncData(
        machinesRef.current,
        recordsRef.current,
        auditLogsRef.current,
        sparePartsRef.current,
        { techNotes: nextNotes }
      );
      return exists;
    },
    [syncData]
  );

  const deleteTechNote = useCallback(
    async (noteId: string) => {
      const nextNotes = techNotesRef.current.filter((n) => n.id !== noteId);
      await syncData(
        machinesRef.current,
        recordsRef.current,
        auditLogsRef.current,
        sparePartsRef.current,
        { techNotes: nextNotes }
      );
    },
    [syncData]
  );

  // =========================================================================
  // NEW: Machine Binary PDF Attachments (IndexedDB v4 documents store)
  // =========================================================================
  const uploadMachinePdfDocument = useCallback(
    async (params: {
      machineId: string;
      file: File;
      category: MachineDocCategory;
      customTitle?: string;
    }): Promise<MachineDocumentMeta> => {
      const arrayBuffer = await params.file.arrayBuffer();
      const inspection = await inspectPdfArrayBuffer(arrayBuffer);
      const nowIso = new Date().toISOString();
      const docId = `doc_${params.machineId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const cleanTitle =
        (params.customTitle || '').trim() ||
        params.file.name.replace(/\.pdf$/i, '');

      const meta: MachineDocumentMeta = {
        id: docId,
        machineId: params.machineId,
        title: cleanTitle,
        fileName: params.file.name,
        category: params.category,
        mimeType: params.file.type || 'application/pdf',
        sizeBytes: params.file.size,
        pageCount: inspection.pageCount,
        extractedSnippet: inspection.extractedSnippet,
        uploadedBy: formatTechnicianSignature(profileRef.current),
        createdAt: nowIso,
      };

      const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
      await saveMachineDocumentRecord({ ...meta, blob });

      const nextMeta = [meta, ...documentsMetaRef.current];
      documentsMetaRef.current = nextMeta;
      setDocumentsMeta(nextMeta);

      const targetMachine = machinesRef.current.find((m) => m.id === params.machineId);
      const auditEntry = createAuditLogEntry({
        actor: meta.uploadedBy,
        action: 'DOCUMENT_ADDED',
        targetCode: `${targetMachine?.code || params.machineId} · PDF`,
        summary: `Ajout document PDF « ${meta.title} » (${meta.category}, ${meta.pageCount || 1} page(s), ${Math.round(meta.sizeBytes / 1024)} Ko).`,
      });

      await syncData(
        machinesRef.current,
        recordsRef.current,
        [auditEntry, ...auditLogsRef.current],
        sparePartsRef.current
      );
      return meta;
    },
    [syncData]
  );

  const removeMachinePdfDocument = useCallback(
    async (docId: string) => {
      const target = documentsMetaRef.current.find((d) => d.id === docId);
      await deleteMachineDocumentRecord(docId);
      const nextMeta = documentsMetaRef.current.filter((d) => d.id !== docId);
      documentsMetaRef.current = nextMeta;
      setDocumentsMeta(nextMeta);

      if (target) {
        const machine = machinesRef.current.find((m) => m.id === target.machineId);
        const auditEntry = createAuditLogEntry({
          actor: formatTechnicianSignature(profileRef.current),
          action: 'DOCUMENT_DELETED',
          targetCode: `${machine?.code || target.machineId} · PDF`,
          summary: `Suppression document PDF « ${target.title} ».`,
        });
        await syncData(
          machinesRef.current,
          recordsRef.current,
          [auditEntry, ...auditLogsRef.current],
          sparePartsRef.current
        );
      }
    },
    [syncData]
  );

  // =========================================================================
  // NEW: Local LAN Peer Packet Import & Excel Batch Import
  // =========================================================================
  const importPeerPacket = useCallback(
    async (packet: PeerSyncPacket) => {
      const merged = mergeLedgerData(
        machinesRef.current,
        recordsRef.current,
        packet.machines || [],
        packet.records || [],
        sparePartsRef.current,
        packet.spareParts || []
      );

      const incomingZones = packet.zones || [];
      const zoneMap = new Map(zonesRef.current.map((z) => [z.code, z]));
      for (const z of incomingZones) {
        zoneMap.set(z.code, z);
      }

      const incomingNotes = packet.techNotes || [];
      const noteMap = new Map(techNotesRef.current.map((n) => [n.id, n]));
      for (const n of incomingNotes) {
        noteMap.set(n.id, n);
      }

      const auditEntry = createAuditLogEntry({
        actor: `${packet.senderName} (${packet.senderEmployeeId})`,
        action: 'PEER_SYNC_IMPORTED',
        targetCode: `LAN-${packet.kind}`,
        summary: `Réception paquet collègue [${packet.kind}] de ${packet.senderName} (${packet.senderDeviceId}) : ${packet.message || 'Synchronisation pair-à-pair'}.`,
      });

      const updatedSyncCfg: LocalPeerSyncConfig = {
        ...localSyncConfigRef.current,
        lastLocalSyncIso: new Date().toISOString(),
      };

      await syncData(
        merged.machines,
        merged.records,
        [auditEntry, ...auditLogsRef.current],
        merged.spareParts,
        {
          zones: Array.from(zoneMap.values()),
          techNotes: Array.from(noteMap.values()),
          localSyncConfig: updatedSyncCfg,
        }
      );
    },
    [syncData]
  );

  const importPeerPacketRef = useRef(importPeerPacket);
  importPeerPacketRef.current = importPeerPacket;

  // Start real-time PeerNetworkClient (WebSocket + BroadcastChannel + Offline Outbox) once IndexedDB is loaded
  useEffect(() => {
    if (!isLoaded) return;
    if (peerClientRef.current) return;

    const client = new PeerNetworkClient({
      profile: profileRef.current,
      syncConfig: localSyncConfigRef.current,
      onStateChange: (next) => {
        if (!mountedRef.current) return;
        setPeerSyncSnapshot(next);
      },
      onPacketReceived: (packet, meta) => {
        if (!mountedRef.current) return;
        const shouldAutoMerge =
          localSyncConfigRef.current.autoMergeIncomingPackets !== false;
        const item: ReceivedPeerInboxItem = {
          packet,
          receivedAtIso: new Date().toISOString(),
          transport: meta.transport,
          serverSeq: meta.serverSeq,
          merged: shouldAutoMerge,
        };
        setPeerInbox((prev) => {
          if (prev.some((p) => p.packet.packetId === packet.packetId)) return prev;
          return [item, ...prev].slice(0, 30);
        });
        setLastIncomingPeerEvent(item);
        if (shouldAutoMerge) {
          void importPeerPacketRef.current(packet);
        }
      },
    });

    peerClientRef.current = client;
    setPeerSyncSnapshot(client.getSnapshot());
    client.start();

    return () => {
      client.destroy();
      peerClientRef.current = null;
    };
  }, [isLoaded]);

  // Keep PeerNetworkClient synchronized when technician profile or sync channel changes
  useEffect(() => {
    if (peerClientRef.current) {
      peerClientRef.current.updateCredentials(profile, localSyncConfig);
    }
  }, [profile, localSyncConfig]);

  const broadcastPeerPacket = useCallback(
    async (packet: PeerSyncPacket, targetDeviceId?: string) => {
      if (!peerClientRef.current) {
        return {
          sentLive: false,
          queuedOffline: false,
          deliveredCount: 0,
          method: 'queued' as const,
          error: 'Client réseau en cours d’initialisation.',
        };
      }
      return peerClientRef.current.sendPacket(packet, targetDeviceId);
    },
    []
  );

  const pingAndPullPeerChannel = useCallback(async () => {
    if (!peerClientRef.current) {
      return { ok: false, latencyMs: null, error: 'Client non prêt.' };
    }
    return peerClientRef.current.pingAndPullNow();
  }, []);

  const mergeReceivedInboxPacket = useCallback(async (packetId: string) => {
    let targetPacket: PeerSyncPacket | null = null;
    setPeerInbox((prev) =>
      prev.map((item) => {
        if (item.packet.packetId === packetId) {
          targetPacket = item.packet;
          return { ...item, merged: true };
        }
        return item;
      })
    );
    if (targetPacket) {
      await importPeerPacketRef.current(targetPacket);
    }
  }, []);

  const clearPeerInbox = useCallback(() => {
    setPeerInbox([]);
  }, []);

  const importExcelBatch = useCallback(
    async (batch: {
      machines: Machine[];
      spareParts: SparePartCatalogueItem[];
      zones: PlantZone[];
    }) => {
      const merged = mergeLedgerData(
        machinesRef.current,
        recordsRef.current,
        batch.machines,
        [],
        sparePartsRef.current,
        batch.spareParts
      );

      const zoneMap = new Map(zonesRef.current.map((z) => [z.code, z]));
      for (const z of batch.zones) {
        zoneMap.set(z.code, z);
      }
      const nextZones = Array.from(zoneMap.values());

      const auditEntry = createAuditLogEntry({
        actor: formatTechnicianSignature(profileRef.current),
        action: 'EXCEL_IMPORTED',
        targetCode: 'XLSX-BATCH',
        summary: `Importation Excel/CSV : +${batch.machines.length} machine(s), +${batch.spareParts.length} pièce(s) SKU, +${batch.zones.length} zone(s) usine.`,
      });

      await syncData(
        merged.machines,
        merged.records,
        [auditEntry, ...auditLogsRef.current],
        merged.spareParts,
        { zones: nextZones }
      );
    },
    [syncData]
  );

  const importData = useCallback(
    async (
      importedMachines: Machine[],
      importedRecords: EngineeringRecord[],
      mode: 'merge' | 'replace',
      importedAuditLogs: AuditLogEntry[] = [],
      importedSpareParts: SparePartCatalogueItem[] = [],
      extras?: {
        zones?: PlantZone[];
        techNotes?: TechKnowledgeNote[];
        workLogs?: WorkShiftLog[];
        profile?: TechnicianProfile;
      }
    ) => {
      const importAudit = createAuditLogEntry({
        actor: formatTechnicianSignature(profileRef.current),
        action: 'BACKUP_IMPORTED',
        targetCode: mode === 'replace' ? 'REMPLACEMENT' : 'FUSION-LWW',
        summary: `Importation JSON (${importedMachines.length} machines, ${importedRecords.length} fiches, ${importedSpareParts.length} SKUs) en mode ${mode === 'replace' ? 'remplacement' : 'fusion horodatée (updatedAt)'}.`,
      });

      if (mode === 'replace') {
        const nextSpares =
          importedSpareParts.length > 0
            ? importedSpareParts
            : [...sparePartsRef.current];
        await syncData(
          importedMachines,
          importedRecords,
          [importAudit, ...importedAuditLogs],
          nextSpares,
          {
            zones: extras?.zones && extras.zones.length > 0 ? extras.zones : zonesRef.current,
            techNotes:
              extras?.techNotes && extras.techNotes.length > 0
                ? extras.techNotes
                : techNotesRef.current,
            workLogs:
              extras?.workLogs && extras.workLogs.length > 0
                ? extras.workLogs
                : workLogsRef.current,
            profile: extras?.profile || profileRef.current,
          }
        );
        return;
      }
      const merged = mergeLedgerData(
        machinesRef.current,
        recordsRef.current,
        importedMachines,
        importedRecords,
        sparePartsRef.current,
        importedSpareParts
      );
      await syncData(
        merged.machines,
        merged.records,
        [importAudit, ...auditLogsRef.current],
        merged.spareParts,
        extras
      );
    },
    [syncData]
  );

  const restoreSeedData = useCallback(async () => {
    const resetAudit = createAuditLogEntry({
      actor: formatTechnicianSignature(profileRef.current),
      action: 'BACKUP_IMPORTED',
      targetCode: 'SEED-INIT',
      summary: 'Restauration du jeu de données de référence industrielle (ELV-06, PRM-11, POI-04).',
    });
    await syncData(
      [...SEED_MACHINES],
      [...SEED_RECORDS],
      [resetAudit],
      [...INITIAL_SPARE_PARTS_CATALOGUE],
      {
        zones: [...SEED_ZONES],
        techNotes: [...SEED_TECH_NOTES],
        workLogs: [...SEED_WORK_LOGS],
      }
    );
  }, [syncData]);

  const updateSparePartStock = useCallback((sku: string, delta: number) => {
    const nextParts = adjustSparePartStockQty(sparePartsRef.current, sku, delta);
    sparePartsRef.current = nextParts;
    setSpareParts(nextParts);
    void persistLedgerData(
      machinesRef.current,
      recordsRef.current,
      auditLogsRef.current,
      nextParts,
      {
        zones: zonesRef.current,
        techNotes: techNotesRef.current,
        workLogs: workLogsRef.current,
        profile: profileRef.current,
        localSyncConfig: localSyncConfigRef.current,
      }
    );
  }, []);

  const addCustomPmPlanToMachine = useCallback(
    async (input: {
      machineId: string;
      bomNodeTag: string;
      isoActivity: IsoPmActivityCode;
      strategy: PmStrategyType;
      title: string;
      frequencyValue: number;
      frequencyUnit: 'DAYS' | 'HOURS' | 'CYCLES';
      machineCondition: MachineConditionType;
      acceptanceCriteria: string;
      linkedSparePartSku?: string;
      nextDueDate?: string;
      scheduledTime?: string;
      standardProcedureSteps?: string[];
    }): Promise<MachinePmPlanItem | null> => {
      const targetMachine = machinesRef.current.find((m) => m.id === input.machineId);
      if (!targetMachine) return null;

      const basePlan = buildCustomMachinePmPlan({
        machine: targetMachine,
        bomNodeTag: input.bomNodeTag,
        isoActivity: input.isoActivity,
        strategy: input.strategy,
        title: input.title,
        frequencyValue: input.frequencyValue,
        frequencyUnit: input.frequencyUnit,
        machineCondition: input.machineCondition,
        acceptanceCriteria: input.acceptanceCriteria,
        linkedSparePartSku: input.linkedSparePartSku,
      });

      const newPlan: MachinePmPlanItem = {
        ...basePlan,
        nextDueDate: input.nextDueDate || undefined,
        scheduledTime: input.scheduledTime || undefined,
        standardProcedureSteps: input.standardProcedureSteps,
        lastExecutedMeter:
          input.frequencyUnit === 'HOURS' || input.frequencyUnit === 'CYCLES'
            ? targetMachine.operatingHours ?? 0
            : undefined,
      };

      const updatedMachine: Machine = {
        ...targetMachine,
        pmPlans: [newPlan, ...(targetMachine.pmPlans || [])],
        updatedAt: new Date().toISOString(),
      };

      const nextMachines = machinesRef.current.map((m) =>
        m.id === input.machineId ? updatedMachine : m
      );

      const auditEntry = createAuditLogEntry({
        actor: formatTechnicianSignature(profileRef.current),
        action: 'MACHINE_UPDATED',
        targetCode: `${targetMachine.code} · ${newPlan.taskCode}`,
        summary: `Ajout gamme préventive EN 13306 « ${newPlan.title} » (${newPlan.taskCode}) sur ${newPlan.bomNodeTag}.`,
      });

      await syncData(nextMachines, recordsRef.current, [
        auditEntry,
        ...auditLogsRef.current,
      ]);

      return newPlan;
    },
    [syncData]
  );

  const completePmPlanOneTap = useCallback(
    async (
      machineId: string,
      pmPlanId: string,
      executionDateIso: string = new Date().toISOString().slice(0, 10)
    ): Promise<EngineeringRecord | null> => {
      const targetMachine = machinesRef.current.find((m) => m.id === machineId);
      if (!targetMachine) return null;
      const pmPlan = (targetMachine.pmPlans || []).find((p) => p.id === pmPlanId);
      if (!pmPlan) return null;

      const techSignature = formatTechnicianSignature(profileRef.current);
      const { updatedPlan, generatedRecord } = applyOneTapPmCompletion(
        targetMachine,
        pmPlan,
        executionDateIso,
        recordsRef.current,
        techSignature
      );

      const updatedMachine: Machine = {
        ...targetMachine,
        pmPlans: (targetMachine.pmPlans || []).map((p) =>
          p.id === pmPlanId ? updatedPlan : p
        ),
        updatedAt: new Date().toISOString(),
      };

      const nextMachines = machinesRef.current.map((m) =>
        m.id === machineId ? updatedMachine : m
      );
      const nextRecords = [generatedRecord, ...recordsRef.current];

      let nextSpareParts = sparePartsRef.current;
      let stockNote = '';
      if (pmPlan.isoActivity === 'RPL' && pmPlan.linkedSparePartSku) {
        const skuExists = nextSpareParts.some((sp) => sp.sku === pmPlan.linkedSparePartSku);
        if (skuExists) {
          nextSpareParts = adjustSparePartStockQty(
            nextSpareParts,
            pmPlan.linkedSparePartSku,
            -1
          );
          stockNote = ` · Stock -1 (${pmPlan.linkedSparePartSku})`;
        }
      }

      const auditEntry = createAuditLogEntry({
        actor: techSignature,
        action: 'RECORD_CREATED',
        targetCode: `${targetMachine.code} · ${pmPlan.taskCode}`,
        summary: `Validation 1-clic PM « ${pmPlan.title} » → Rapport ${generatedRecord.refNumber} (prochaine échéance : ${updatedPlan.nextDueDate || 'calculée'})${stockNote}.`,
      });

      await syncData(
        nextMachines,
        nextRecords,
        [auditEntry, ...auditLogsRef.current],
        nextSpareParts
      );

      return generatedRecord;
    },
    [syncData]
  );

  const updateMachineOperatingHours = useCallback(
    async (
      machineId: string,
      operatingHours: number,
      dailyOperatingHours?: number
    ): Promise<void> => {
      const targetMachine = machinesRef.current.find((m) => m.id === machineId);
      if (!targetMachine) return;
      const safeHours = Math.max(0, Math.round(operatingHours));
      const safeDaily =
        typeof dailyOperatingHours === 'number' && dailyOperatingHours > 0
          ? Math.min(24, Math.max(1, Math.round(dailyOperatingHours)))
          : targetMachine.dailyOperatingHours ?? 8;

      const updatedMachine: Machine = {
        ...targetMachine,
        operatingHours: safeHours,
        dailyOperatingHours: safeDaily,
        lastMeterUpdatedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const nextMachines = machinesRef.current.map((m) =>
        m.id === machineId ? updatedMachine : m
      );

      const auditEntry = createAuditLogEntry({
        actor: formatTechnicianSignature(profileRef.current),
        action: 'MACHINE_UPDATED',
        targetCode: targetMachine.code,
        summary: `Relevé compteur horaire ${targetMachine.code} : ${safeHours}h (${safeDaily}h/jour).`,
      });

      await syncData(nextMachines, recordsRef.current, [
        auditEntry,
        ...auditLogsRef.current,
      ]);
    },
    [syncData]
  );

  const machineMap = useMemo(() => {
    const map = new Map<string, Machine>();
    for (const m of machines) {
      map.set(m.id, m);
    }
    return map;
  }, [machines]);

  return {
    machines,
    records,
    spareParts,
    auditLogs,
    zones,
    techNotes,
    workLogs,
    profile,
    localSyncConfig,
    documentsMeta,
    machineMap,
    storageBackend,
    storageDiagnostics,
    isLoaded,
    bootState,
    refreshStorageDiagnostics,
    saveRecord,
    approveRecord,
    deleteRecord,
    saveMachine,
    deleteMachineWithRecords,
    saveZone,
    deleteZone,
    saveProfile,
    saveLocalSyncConfig,
    addWorkShiftLog,
    deleteWorkShiftLog,
    saveTechNote,
    deleteTechNote,
    uploadMachinePdfDocument,
    removeMachinePdfDocument,
    importPeerPacket,
    peerSyncSnapshot,
    peerInbox,
    lastIncomingPeerEvent,
    broadcastPeerPacket,
    pingAndPullPeerChannel,
    mergeReceivedInboxPacket,
    clearPeerInbox,
    importExcelBatch,
    installAssemblyTemplate,
    addSparePartToCatalogue,
    updateSparePartStock,
    addCustomPmPlanToMachine,
    completePmPlanOneTap,
    updateMachineOperatingHours,
    importData,
    restoreSeedData,
  };
}
