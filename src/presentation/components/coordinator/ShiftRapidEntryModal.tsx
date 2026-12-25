import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  PackageMinus,
  Plus,
  ShieldAlert,
  Trash2,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useGmaoStore } from '../../../store/useGmaoStore';
import {
  resolveActiveActorContext,
  resolveActiveSessionRole,
} from '../../../store/slices/storeBootstrapSlice';
import { useWorkspaceProfile } from '../../../core/workspace/workspaceProfile';
import { useModalDialogA11y } from '../../hooks/useModalDialogA11y';
import { filterActiveMachines } from '../../../utils/activeMachines';
import { StockCalculationService } from '../../../core/domain/services/StockCalculationService';
import {
  evaluateHseComplianceForExecutor,
  UNLINKED_PROXY_SORTIE_REASONS,
  UNLINKED_PROXY_SORTIE_REASON_LABELS,
  type CoExecutorAllocation,
  type UnlinkedProxySortieReason,
} from '../../../core/governance/dualAttributionService';
import {
  canAccessShiftRapidEntry,
  submitRapidCorrectiveEntry,
  submitRapidPreventiveEntry,
  submitRapidStockSortieEntry,
  type RapidEntryExecutionResult,
  type RapidEntryMode,
  type RapidSpareInput,
} from '../../../application/services/shiftRapidEntryService';
import { evaluateMachineWarrantyGuard } from '../../../domain/machines/warrantyGuardService';
import WarrantyGuardBanner from '../common/WarrantyGuardBanner';

export interface ShiftRapidEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: RapidEntryMode;
  showToast?: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

const QUICK_DURATIONS = [15, 30, 45, 60, 90, 120] as const;

const BREAKDOWN_TYPES = [
  { value: 'MECANIQUE', label: 'Mécanique' },
  { value: 'ELECTRIQUE', label: 'Électrique' },
  { value: 'HYDRAULIQUE', label: 'Hydraulique' },
  { value: 'PNEUMATIQUE', label: 'Pneumatique' },
  { value: 'AUTOMATISME', label: 'Automatisme / API' },
  { value: 'AUTRE', label: 'Autre' },
] as const;

const PRIORITIES = [
  { value: 'BASSE', label: 'Basse' },
  { value: 'MOYENNE', label: 'Moyenne' },
  { value: 'HAUTE', label: 'Haute' },
  { value: 'URGENTE', label: 'Urgente' },
] as const;

interface SessionLogItem {
  id: string;
  mode: RapidEntryMode;
  summaryFr: string;
  deferredForLoto?: boolean;
  ts: string;
}

export default function ShiftRapidEntryModal({
  isOpen,
  onClose,
  initialMode = 'CORRECTIVE_BT',
  showToast,
}: ShiftRapidEntryModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialogA11y({ open: isOpen, onClose, dialogRef });

  const workspaceProfile = useWorkspaceProfile();
  const machines = useGmaoStore((s) => s.machines);
  const technicians = useGmaoStore((s) => s.technicians);
  const rawStock = useGmaoStore((s) => s.rawStock);
  const mouvements = useGmaoStore((s) => s.mouvements);
  const correctiveInterventions = useGmaoStore((s) => s.correctiveInterventions);
  const preventiveTasks = useGmaoStore((s) => s.preventiveTasks);
  const technicianHabilitations = useGmaoStore((s) => s.technicianHabilitations);
  const supplierContracts = useGmaoStore((s) => s.supplierContracts || []);

  const activeActor = resolveActiveActorContext();
  const activeSessionRole = resolveActiveSessionRole();
  const effectiveRole = activeSessionRole || activeActor.actorRole;
  const isAuthorized = canAccessShiftRapidEntry(effectiveRole, workspaceProfile);

  const activeMachines = useMemo(() => filterActiveMachines(machines || []), [machines]);
  const activeTechnicians = useMemo(
    () =>
      (technicians || []).filter(
        (t) =>
          t &&
          t.is_active !== false &&
          (t as any).actif !== false &&
          String((t as any).statut || '').toUpperCase() !== 'ARCHIVE'
      ),
    [technicians]
  );

  const activeStockOptions = useMemo(() => {
    return (rawStock || [])
      .filter((item) => item && (item as any).is_active !== false && (item as any).statut !== 'ARCHIVE')
      .map((item) => {
        const stockActuel = StockCalculationService.calculateStockActuel(
          item as any,
          (mouvements || []) as any
        );
        return {
          ref: String(item.ref || '').trim(),
          designation: String(item.designation || item.ref || '').trim(),
          stockActuel: Number.isFinite(stockActuel) ? stockActuel : Number(item.stockInitial ?? 0),
          prixUnitaire: Number(item.prixUnitaire ?? item.prix ?? 0) || 0,
        };
      })
      .filter((s) => Boolean(s.ref));
  }, [rawStock, mouvements]);

  const openPreventiveTasks = useMemo(() => {
    return (preventiveTasks || []).filter((t) => {
      const etat = String(t?.etat || '').trim().toLowerCase();
      const valStatus = String(t?.validation_status || '').trim().toUpperCase();
      return etat !== 'fait' && valStatus !== 'PENDING_VALIDATION';
    });
  }, [preventiveTasks]);

  const recentBts = useMemo(() => {
    return (correctiveInterventions || []).slice(0, 40);
  }, [correctiveInterventions]);

  // Mode & Session state
  const [mode, setMode] = useState<RapidEntryMode>(initialMode);
  const [sessionLog, setSessionLog] = useState<SessionLogItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Shared Dual Attribution state — explicit empty default (zero silent pre-selection!)
  const [executorId, setExecutorId] = useState('');
  const [keepExecutorOnNext, setKeepExecutorOnNext] = useState(false);
  const [coExecutorIds, setCoExecutorIds] = useState<string[]>([]);
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));

  // HSE Override state
  const [hseOverride, setHseOverride] = useState(false);
  const [hseOverrideReason, setHseOverrideReason] = useState('');

  // Corrective fields
  const [machineCode, setMachineCode] = useState('');
  const [typePanne, setTypePanne] = useState('MECANIQUE');
  const [priorite, setPriorite] = useState('MOYENNE');
  const [anomalie, setAnomalie] = useState('');
  const [actionRealisee, setActionRealisee] = useState('');
  const [durationMins, setDurationMins] = useState(45);
  const [arretMachine, setArretMachine] = useState(false);
  const [downtimeMins, setDowntimeMins] = useState(30);
  const [requiresLoto, setRequiresLoto] = useState(false);
  const [spares, setSpares] = useState<RapidSpareInput[]>([]);
  const [draftSpareRef, setDraftSpareRef] = useState('');
  const [draftSpareQty, setDraftSpareQty] = useState(1);

  // Preventive fields
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [meterReading, setMeterReading] = useState('');
  const [pmObservations, setPmObservations] = useState('');
  const [pmHasAnomaly, setPmHasAnomaly] = useState(false);
  const [pmFollowUpText, setPmFollowUpText] = useState('');

  // Stock Sortie fields
  const [sortieRef, setSortieRef] = useState('');
  const [sortieQty, setSortieQty] = useState(1);
  const [sortieMachine, setSortieMachine] = useState('');
  const [sortieBtId, setSortieBtId] = useState('');
  const [sortiePmTaskId, setSortiePmTaskId] = useState('');
  const [sortieUnlinkedReason, setSortieUnlinkedReason] = useState<UnlinkedProxySortieReason | ''>('');
  const [sortieNotes, setSortieNotes] = useState('');

  // Reset modal when opened
  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setErrorMsg(null);
      setEntryDate(new Date().toISOString().slice(0, 10));
      setHseOverride(false);
      setHseOverrideReason('');
    }
  }, [isOpen, initialMode]);

  const selectedTechnician = useMemo(() => {
    if (!executorId) return null;
    return (
      activeTechnicians.find(
        (t) => String((t as any).id_technician || t.id || '') === executorId
      ) || null
    );
  }, [activeTechnicians, executorId]);

  const selectedPreventiveTask = useMemo(
    () => openPreventiveTasks.find((t) => String(t.id) === selectedTaskId) || null,
    [openPreventiveTasks, selectedTaskId]
  );

  // Live HSE evaluation for Corrective & Preventive modes
  const liveHseEval = useMemo(() => {
    if (!selectedTechnician || mode === 'STOCK_SORTIE') return null;
    if (mode === 'CORRECTIVE_BT') {
      return evaluateHseComplianceForExecutor({
        technician: selectedTechnician,
        technicianId: executorId,
        technicianName: String((selectedTechnician as any).nom || selectedTechnician.name || ''),
        registryHabilitations: technicianHabilitations || [],
        interventionOrTask: {
          type_panne: typePanne,
          anomalie,
          travail_a_faire: actionRealisee,
          requires_loto: requiresLoto,
        },
        refDateYmd: entryDate,
      });
    }
    if (mode === 'PREVENTIVE_PM' && selectedPreventiveTask) {
      return evaluateHseComplianceForExecutor({
        technician: selectedTechnician,
        technicianId: executorId,
        technicianName: String((selectedTechnician as any).nom || selectedTechnician.name || ''),
        registryHabilitations: technicianHabilitations || [],
        interventionOrTask: {
          consigne: String(selectedPreventiveTask.consigne || ''),
          description: String(
            selectedPreventiveTask.type_intervention || selectedPreventiveTask.description || ''
          ),
          requires_loto: Boolean((selectedPreventiveTask as any)?.requires_loto),
          required_habilitations: (selectedPreventiveTask as any)?.required_habilitations,
        },
        refDateYmd: entryDate,
      });
    }
    return null;
  }, [
    selectedTechnician,
    executorId,
    mode,
    technicianHabilitations,
    typePanne,
    anomalie,
    actionRealisee,
    requiresLoto,
    entryDate,
    selectedPreventiveTask,
  ]);

  const liveWarrantyGuard = useMemo(() => {
    if (mode !== 'CORRECTIVE_BT' || !machineCode) return null;
    const targetCode = machineCode.trim().toUpperCase();
    const matched = activeMachines.find((m) =>
      [m?.id_machine_registered, m?.code, m?.id_machine, m?.id]
        .map((c) => String(c || '').trim().toUpperCase())
        .includes(targetCode)
    );
    return matched ? evaluateMachineWarrantyGuard(matched, supplierContracts, entryDate) : null;
  }, [mode, machineCode, activeMachines, supplierContracts, entryDate]);

  if (!isOpen || !isAuthorized) return null;

  const coExecutorAllocations: CoExecutorAllocation[] = coExecutorIds
    .filter((cid) => cid !== executorId)
    .map((cid) => {
      const t = activeTechnicians.find(
        (tech) => String((tech as any).id_technician || tech.id || '') === cid
      );
      return {
        id: cid,
        name: String((t as any)?.nom || t?.name || cid),
      };
    });

  const toggleCoExecutor = (techId: string) => {
    setCoExecutorIds((prev) =>
      prev.includes(techId) ? prev.filter((id) => id !== techId) : [...prev, techId]
    );
  };

  const handleAddSpareLine = () => {
    const cleanRef = draftSpareRef.trim();
    if (!cleanRef) return;
    const match = activeStockOptions.find((s) => s.ref === cleanRef);
    const qty = Math.max(1, Math.round(Number(draftSpareQty || 1)));
    setSpares((prev) => {
      const existingIdx = prev.findIndex((p) => p.ref.toUpperCase() === cleanRef.toUpperCase());
      if (existingIdx >= 0) {
        return prev.map((p, idx) =>
          idx === existingIdx ? { ...p, quantite: p.quantite + qty } : p
        );
      }
      return [
        ...prev,
        {
          ref: cleanRef,
          designation: match?.designation || cleanRef,
          quantite: qty,
          prix_unitaire: match?.prixUnitaire || 0,
        },
      ];
    });
    setDraftSpareRef('');
    setDraftSpareQty(1);
    setErrorMsg(null);
  };

  const resetWorkFields = () => {
    if (!keepExecutorOnNext) {
      setExecutorId('');
    }
    setCoExecutorIds([]);
    setHseOverride(false);
    setHseOverrideReason('');
    setAnomalie('');
    setActionRealisee('');
    setRequiresLoto(false);
    setArretMachine(false);
    setSpares([]);
    setDraftSpareRef('');
    setDraftSpareQty(1);
    setSelectedTaskId('');
    setMeterReading('');
    setPmObservations('');
    setPmHasAnomaly(false);
    setPmFollowUpText('');
    setSortieRef('');
    setSortieQty(1);
    setSortieBtId('');
    setSortiePmTaskId('');
    setSortieUnlinkedReason('');
    setSortieNotes('');
    setErrorMsg(null);
  };

  const executeCurrentMode = (closeAfter: boolean) => {
    setErrorMsg(null);
    const execName = String(
      (selectedTechnician as any)?.nom || selectedTechnician?.name || ''
    ).trim();

    let result: RapidEntryExecutionResult;
    if (mode === 'CORRECTIVE_BT') {
      result = submitRapidCorrectiveEntry({
        code_machine: machineCode,
        executed_by_id: executorId,
        executed_by_name: execName,
        co_executors: coExecutorAllocations,
        type_panne: typePanne,
        priorite,
        anomalie,
        action_realisee: actionRealisee,
        temps_intervention_mins: durationMins,
        arret_machine: arretMachine,
        temps_arret_minutes: arretMachine ? downtimeMins : 0,
        requires_loto: requiresLoto,
        date_intervention: entryDate,
        pieces_utilisees: spares,
        hse_override: hseOverride,
        hse_override_reason: hseOverrideReason,
      });
    } else if (mode === 'PREVENTIVE_PM') {
      result = submitRapidPreventiveEntry({
        taskId: selectedTaskId,
        executed_by_id: executorId,
        executed_by_name: execName,
        co_executors: coExecutorAllocations,
        durationMinutes: durationMins,
        date_realisation: entryDate,
        compteur_releve: meterReading ? Number(meterReading) : undefined,
        observations: pmObservations,
        sparesUsed: spares,
        hasAnomaly: pmHasAnomaly,
        followUpDiAnomalie: pmFollowUpText,
        hse_override: hseOverride,
        hse_override_reason: hseOverrideReason,
      });
    } else {
      const matchedMachineObj = activeMachines.find(
        (m) => String(m.id_machine_registered || m.code_machine || '') === sortieMachine
      );
      result = submitRapidStockSortieEntry({
        executed_by_id: executorId,
        executed_by_name: execName,
        id_machine_registered: sortieMachine || undefined,
        id_zone: matchedMachineObj?.id_zone_default || undefined,
        ref: sortieRef,
        quantite: sortieQty,
        date: entryDate,
        source_bt_id: sortieBtId || undefined,
        source_preventive_task_id: sortiePmTaskId || undefined,
        unlinked_reason: sortieUnlinkedReason,
        notes: sortieNotes,
      });
    }

    if (!result.ok) {
      setErrorMsg(result.errorFr || 'Impossible de valider cette saisie.');
      return;
    }

    setSessionLog((prev) => [
      {
        id: result.recordId || `${Date.now()}`,
        mode: result.mode,
        summaryFr: result.summaryFr,
        deferredForLoto: result.deferredForLoto,
        ts: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      },
      ...prev,
    ]);
    showToast?.(result.summaryFr, result.deferredForLoto ? 'warning' : 'success');

    if (closeAfter) {
      resetWorkFields();
      onClose();
    } else {
      resetWorkFields();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Saisie Rapide Poste — Coordinateur Central"
        data-testid="shift-rapid-entry-modal"
        tabIndex={-1}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden flex flex-col max-h-[92vh] outline-none"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-black text-slate-900 dark:text-white tracking-tight truncate">
                Saisie Rapide Poste
              </h2>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                Saisi par <strong className="text-slate-700 dark:text-slate-200">{activeActor.actorName}</strong> ({effectiveRole}) • Mode Coordinateur Central
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la Saisie Rapide Poste"
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3.5 pb-2 shrink-0">
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70">
            <button
              type="button"
              data-testid="shift-rapid-tab-corrective"
              onClick={() => {
                setMode('CORRECTIVE_BT');
                setErrorMsg(null);
              }}
              className={`h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'CORRECTIVE_BT'
                  ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-xs border border-slate-200/80 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Correctif (BT)</span>
            </button>
            <button
              type="button"
              data-testid="shift-rapid-tab-preventive"
              onClick={() => {
                setMode('PREVENTIVE_PM');
                setErrorMsg(null);
              }}
              className={`h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'PREVENTIVE_PM'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs border border-slate-200/80 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              <span>Préventif ({openPreventiveTasks.length})</span>
            </button>
            <button
              type="button"
              data-testid="shift-rapid-tab-sortie"
              onClick={() => {
                setMode('STOCK_SORTIE');
                setErrorMsg(null);
              }}
              className={`h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'STOCK_SORTIE'
                  ? 'bg-white dark:bg-slate-900 text-cyan-700 dark:text-cyan-300 shadow-xs border border-slate-200/80 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <PackageMinus className="w-3.5 h-3.5" />
              <span>Sortie PDR</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="px-5 py-3 overflow-y-auto space-y-4 flex-1">
          {/* Dual Attribution Row (Zero Silent Pre-Selection) */}
          <div className="p-3.5 rounded-2xl bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200/80 dark:border-sky-800/60 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="shift-rapid-executor"
                  className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 mb-1"
                >
                  <Users className="w-3.5 h-3.5 text-sky-600" />
                  <span>Exécuté par (Technicien terrain) *</span>
                </label>
                <select
                  id="shift-rapid-executor"
                  data-testid="shift-rapid-executor"
                  value={executorId}
                  onChange={(e) => {
                    setExecutorId(e.target.value);
                    setCoExecutorIds((prev) => prev.filter((id) => id !== e.target.value));
                    setHseOverride(false);
                    setErrorMsg(null);
                  }}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                >
                  <option value="">— Choisir le technicien exécutant —</option>
                  {activeTechnicians.map((tech) => {
                    const tid = String((tech as any).id_technician || tech.id || '');
                    const tname = String((tech as any).nom || tech.name || tid);
                    const spec = (tech as any).specialite ? ` (${(tech as any).specialite})` : '';
                    return (
                      <option key={tid} value={tid}>
                        {tname}{spec}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label
                  htmlFor="shift-rapid-date"
                  className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1"
                >
                  Date du poste
                </label>
                <input
                  id="shift-rapid-date"
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={keepExecutorOnNext}
                  onChange={(e) => setKeepExecutorOnNext(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600"
                />
                <span>Garder ce technicien sur « Enregistrer &amp; Suivant »</span>
              </label>

              {mode !== 'STOCK_SORTIE' && activeTechnicians.length > 1 && executorId && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                    Co-exécutants :
                  </span>
                  {activeTechnicians
                    .filter((t) => String((t as any).id_technician || t.id || '') !== executorId)
                    .slice(0, 6)
                    .map((t) => {
                      const cid = String((t as any).id_technician || t.id || '');
                      const cname = String((t as any).nom || t.name || cid);
                      const active = coExecutorIds.includes(cid);
                      return (
                        <button
                          key={cid}
                          type="button"
                          data-testid={`shift-rapid-coexec-${cid}`}
                          onClick={() => toggleCoExecutor(cid)}
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border transition cursor-pointer ${
                            active
                              ? 'bg-sky-600 text-white border-sky-600'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-sky-400'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {cname}
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          </div>

          {/* Live HSE Habilitation Compliance Guard Banner */}
          {liveHseEval && !liveHseEval.compliant && (
            <div
              data-testid="shift-rapid-hse-warning"
              className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/80 space-y-2.5"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900 dark:text-amber-200">
                  <div className="font-black">Alerte Conformité HSE — Habilitation requise</div>
                  <p className="mt-0.5 font-medium">{liveHseEval.warningFr}</p>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-100 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="shift-rapid-hse-override-checkbox"
                  checked={hseOverride}
                  onChange={(e) => {
                    setHseOverride(e.target.checked);
                    setErrorMsg(null);
                  }}
                  className="rounded border-amber-400 text-amber-600"
                />
                <span>Appliquer une dérogation HSE tracée dans le journal d&apos;audit</span>
              </label>
              {hseOverride && (
                <input
                  type="text"
                  data-testid="shift-rapid-hse-override-reason"
                  value={hseOverrideReason}
                  onChange={(e) => setHseOverrideReason(e.target.value)}
                  placeholder="Motif obligatoire (ex: Supervision chef électrique / recyclage planifié)..."
                  className="w-full h-9 px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                />
              )}
            </div>
          )}

          {/* MODE 1: CORRECTIVE BT */}
          {mode === 'CORRECTIVE_BT' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                    Machine active *
                  </label>
                  <select
                    data-testid="shift-rapid-machine"
                    value={machineCode}
                    onChange={(e) => {
                      setMachineCode(e.target.value);
                      setErrorMsg(null);
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                  >
                    <option value="">— Machine —</option>
                    {activeMachines.map((m) => (
                      <option key={m.id_machine_registered} value={m.id_machine_registered}>
                        {m.id_machine_registered} — {m.designation}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                    Type de panne
                  </label>
                  <select
                    data-testid="shift-rapid-type-panne"
                    value={typePanne}
                    onChange={(e) => setTypePanne(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                  >
                    {BREAKDOWN_TYPES.map((bt) => (
                      <option key={bt.value} value={bt.value}>
                        {bt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                    Priorité
                  </label>
                  <select
                    value={priorite}
                    onChange={(e) => setPriorite(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <WarrantyGuardBanner
                guard={liveWarrantyGuard}
                compact
                testId="shift-rapid-warranty-guard"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                    Anomalie / Constat *
                  </label>
                  <input
                    type="text"
                    data-testid="shift-rapid-anomalie"
                    value={anomalie}
                    onChange={(e) => setAnomalie(e.target.value)}
                    placeholder="Ex: Bruit anormal roulement arbre principal"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                    Action réalisée *
                  </label>
                  <input
                    type="text"
                    data-testid="shift-rapid-action"
                    value={actionRealisee}
                    onChange={(e) => setActionRealisee(e.target.value)}
                    placeholder="Ex: Remplacement roulement SKF + essai"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Duration & Downtime & LOTO */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Durée d&apos;intervention (min)
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {QUICK_DURATIONS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setDurationMins(mins)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer ${
                          durationMins === mins
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {mins}m
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      data-testid="shift-rapid-duration"
                      value={durationMins}
                      onChange={(e) => setDurationMins(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-16 h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-center text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={arretMachine}
                      onChange={(e) => setArretMachine(e.target.checked)}
                      className="rounded border-slate-300 text-rose-600"
                    />
                    <span>Arrêt production</span>
                  </label>
                  {arretMachine && (
                    <div className="inline-flex items-center gap-1.5 text-xs">
                      <span className="text-slate-500">Durée arrêt :</span>
                      <input
                        type="number"
                        min={1}
                        value={downtimeMins}
                        onChange={(e) =>
                          setDowntimeMins(Math.max(1, parseInt(e.target.value, 10) || 1))
                        }
                        className="w-16 h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold"
                      />
                      <span className="text-slate-500">min</span>
                    </div>
                  )}
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="shift-rapid-loto"
                      checked={requiresLoto}
                      onChange={(e) => setRequiresLoto(e.target.checked)}
                      className="rounded border-amber-400 text-amber-600"
                    />
                    <span>Consignation LOTO requise (planifie le BT)</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* MODE 2: PREVENTIVE PM */}
          {mode === 'PREVENTIVE_PM' && (
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                  Tâche préventive à valider *
                </label>
                <select
                  data-testid="shift-rapid-pm-task"
                  value={selectedTaskId}
                  onChange={(e) => {
                    setSelectedTaskId(e.target.value);
                    setErrorMsg(null);
                  }}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                >
                  <option value="">— Sélectionner une tâche préventive ouverte —</option>
                  {openPreventiveTasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      [{String(task.id_machine || 'GLOBAL')}] {String(task.code || task.id)} —{' '}
                      {String(task.consigne || task.type_intervention || 'Maintenance')} (
                      {String(task.prochaine_echeance || 'Planifiée')})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                    Durée réelle (min)
                  </label>
                  <div className="flex items-center gap-1.5">
                    {([15, 30, 45, 60] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDurationMins(m)}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-mono font-bold border cursor-pointer ${
                          durationMins === m
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      value={durationMins}
                      onChange={(e) => setDurationMins(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-16 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-center"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                    Relevé compteur machine (optionnel)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={meterReading}
                    onChange={(e) => setMeterReading(e.target.value)}
                    placeholder="Ex: 14250 h"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                  Observations terrain
                </label>
                <input
                  type="text"
                  value={pmObservations}
                  onChange={(e) => setPmObservations(e.target.value)}
                  placeholder="Ex: Graissage effectué, tension courroies conforme"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>

              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pmHasAnomaly}
                    onChange={(e) => setPmHasAnomaly(e.target.checked)}
                    className="rounded border-amber-400 text-amber-600"
                  />
                  <span>Anomalie constatée — générer une DI Corrective de suivi</span>
                </label>
                {pmHasAnomaly && (
                  <input
                    type="text"
                    value={pmFollowUpText}
                    onChange={(e) => setPmFollowUpText(e.target.value)}
                    placeholder="Description de l'anomalie pour la DI de suivi..."
                    className="w-full h-9 px-3 rounded-xl border border-amber-300 bg-white dark:bg-slate-900 text-xs"
                  />
                )}
              </div>
            </div>
          )}

          {/* Optional PDR Spares Picker (Corrective & Preventive) */}
          {(mode === 'CORRECTIVE_BT' || mode === 'PREVENTIVE_PM') && (
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/70 space-y-2.5">
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Pièces de rechange consommées (PDR — déduction atomique du stock)
              </div>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <select
                  data-testid="shift-rapid-spare-select"
                  value={draftSpareRef}
                  onChange={(e) => setDraftSpareRef(e.target.value)}
                  className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="">— Ajouter une pièce PDR —</option>
                  {activeStockOptions.map((s) => (
                    <option key={s.ref} value={s.ref}>
                      {s.ref} — {s.designation} (Dispo: {s.stockActuel})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={draftSpareQty}
                  onChange={(e) => setDraftSpareQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-16 h-9 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-center"
                />
                <button
                  type="button"
                  data-testid="shift-rapid-spare-add"
                  onClick={handleAddSpareLine}
                  className="h-9 px-3 rounded-xl bg-slate-900 dark:bg-sky-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter</span>
                </button>
              </div>
              {spares.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {spares.map((sp) => (
                    <span
                      key={sp.ref}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-800 dark:text-slate-200"
                    >
                      <span className="font-mono font-bold">{sp.ref}</span>
                      <span>× {sp.quantite}</span>
                      <button
                        type="button"
                        onClick={() => setSpares((prev) => prev.filter((x) => x.ref !== sp.ref))}
                        aria-label={`Retirer ${sp.ref}`}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MODE 3: STOCK SORTIE (ANTI-GAMING) */}
          {mode === 'STOCK_SORTIE' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-3">
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                    Article PDR à sortir *
                  </label>
                  <select
                    data-testid="shift-rapid-sortie-ref"
                    value={sortieRef}
                    onChange={(e) => {
                      setSortieRef(e.target.value);
                      setErrorMsg(null);
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    <option value="">— Sélectionner un article en stock —</option>
                    {activeStockOptions.map((s) => (
                      <option key={s.ref} value={s.ref}>
                        {s.ref} — {s.designation} (Solde: {s.stockActuel})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                    Quantité *
                  </label>
                  <input
                    type="number"
                    min={1}
                    data-testid="shift-rapid-sortie-qty"
                    value={sortieQty}
                    onChange={(e) => setSortieQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-center"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                  Machine destinataire (optionnel)
                </label>
                <select
                  value={sortieMachine}
                  onChange={(e) => setSortieMachine(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="">— Aucune machine spécifique —</option>
                  {activeMachines.map((m) => (
                    <option key={m.id_machine_registered} value={m.id_machine_registered}>
                      {m.id_machine_registered} — {m.designation}
                    </option>
                  ))}
                </select>
              </div>

              {/* Anti-Gaming Linkage Box */}
              <div
                data-testid="shift-rapid-sortie-linkage"
                className="p-3.5 rounded-2xl bg-cyan-50/70 dark:bg-cyan-950/25 border border-cyan-200/80 dark:border-cyan-800/60 space-y-2.5"
              >
                <div className="text-[11px] font-black text-cyan-900 dark:text-cyan-200">
                  Traçabilité Anti-Écart : liez un BT / Préventif OU justifiez le motif
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      Bon de Travail (BT) lié
                    </label>
                    <select
                      data-testid="shift-rapid-sortie-bt"
                      value={sortieBtId}
                      onChange={(e) => {
                        setSortieBtId(e.target.value);
                        if (e.target.value) {
                          setSortiePmTaskId('');
                          setSortieUnlinkedReason('');
                        }
                        setErrorMsg(null);
                      }}
                      className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="">— Aucun BT —</option>
                      {recentBts.map((bt) => (
                        <option key={bt.id} value={bt.id}>
                          {bt.num_bt || bt.id} • {bt.code_machine || ''} ({bt.anomalie || bt.statut})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      Ou Motif justifié (si sans BT/PM)
                    </label>
                    <select
                      data-testid="shift-rapid-sortie-reason"
                      value={sortieUnlinkedReason}
                      onChange={(e) => {
                        setSortieUnlinkedReason(e.target.value as UnlinkedProxySortieReason | '');
                        if (e.target.value) {
                          setSortieBtId('');
                          setSortiePmTaskId('');
                        }
                        setErrorMsg(null);
                      }}
                      className="w-full h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="">— Sélectionner un motif —</option>
                      {UNLINKED_PROXY_SORTIE_REASONS.map((code) => (
                        <option key={code} value={code}>
                          {UNLINKED_PROXY_SORTIE_REASON_LABELS[code]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <input
                  type="text"
                  value={sortieNotes}
                  onChange={(e) => setSortieNotes(e.target.value)}
                  placeholder="Observation / référence bon papier (optionnel)..."
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div
              role="alert"
              data-testid="shift-rapid-error"
              className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-center gap-2 text-xs font-semibold"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Session Batch History Strip */}
          {sessionLog.length > 0 && (
            <div
              data-testid="shift-rapid-session-log"
              className="p-3 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/70 space-y-1.5"
            >
              <div className="text-[11px] font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{sessionLog.length} saisie(s) enregistrée(s) durant cette session</span>
              </div>
              <ul className="space-y-1 max-h-24 overflow-y-auto">
                {sessionLog.map((item, idx) => (
                  <li
                    key={`${item.id}-${idx}`}
                    className="text-[11px] text-emerald-900 dark:text-emerald-200 font-medium flex items-center justify-between gap-2"
                  >
                    <span className="truncate">• {item.summaryFr}</span>
                    <span className="font-mono text-[10px] text-emerald-700/80 dark:text-emerald-400 shrink-0">
                      {item.ts}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            Fermer
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="shift-rapid-submit-close"
              onClick={() => executeCurrentMode(true)}
              className="h-10 px-4 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/50 text-xs font-bold text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/60 cursor-pointer"
            >
              Enregistrer &amp; Fermer
            </button>
            <button
              type="button"
              data-testid="shift-rapid-submit-next"
              onClick={() => executeCurrentMode(false)}
              className="h-10 px-4 rounded-xl bg-accent-main hover:bg-accent-dark text-white text-xs font-black shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Enregistrer &amp; Suivant</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
