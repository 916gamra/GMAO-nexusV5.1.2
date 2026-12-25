import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
  Clock,
  Pencil,
  Check,
  X,
  ArrowUpRight,
} from 'lucide-react';
import AnimatedPage from '../../components/common/AnimatedPage';
import PageHeaderIcon from '../../components/common/PageHeaderIcon';
import { GmaoKpiCard, GmaoKpiGrid } from '../../components/common/GmaoKpiCard';
import { useGmaoStore } from '../../../store/useGmaoStore';
import { useAuth } from '../../../context/AuthContext';
import { AuthorizationService } from '../../../core/security/AuthorizationService';
import { filterActiveMachines } from '../../../utils/activeMachines';
import { useCurrency } from '../../../utils/currencyService';
import {
  computeNextDueDate,
  evaluateHabilitationsRegistry,
  evaluateMachineWarranties,
  evaluateRegulatoryRegistry,
  evaluateSupplierContracts,
  todayYmd,
} from '../../../domain/compliance/regulatoryControlService';
import type {
  ContractType,
  RegulatoryControlResult,
  RegulatoryControlType,
  RegulatoryReserveSeverity,
  SupplierCategory,
} from '../../../types/complianceGovernance';

import VendorScorecardTab from './components/VendorScorecardTab';
import { computeVendorScorecard } from '../../../domain/compliance/vendorScorecardService';

type ComplianceSubTab = 'regulatory' | 'suppliers' | 'scorecard' | 'warranties' | 'habilitations';

const CONTROL_TYPE_LABELS: Record<RegulatoryControlType, string> = {
  VGP_LEVAGE: 'VGP Levage & Manutention',
  Q18_THERMOGRAPHIE: 'Q18 Thermographie IR',
  ELECTRIQUE_REGLEMENTAIRE: 'Contrôle Électrique',
  ETALONNAGE_METROLOGIE: 'Étalonnage / Métrologie',
  APPAREIL_PRESSION: 'Appareil à Pression (DESP)',
  INCENDIE_ATEX: 'Incendie / ATEX',
  ENVIRONNEMENT_REJETS: 'Environnement / Rejets',
  AUTRE: 'Autre Contrôle Légal',
};

const SUPPLIER_CATEGORY_LABELS: Record<SupplierCategory, string> = {
  SOUS_TRAITANT: 'Sous-traitant Maintenance',
  CONSTRUCTEUR_OEM: 'Constructeur (OEM)',
  FOURNISSEUR_PDR: 'Fournisseur PDR',
  ORGANISME_CONTROLE: 'Organisme de Contrôle',
  ATELIER_EXTERNE: 'Atelier Externe / Bobinage',
};

const CONTRACT_TYPE_LABELS: Record<ContractType, string> = {
  FULL_SERVICE: 'Full Service (Tout inclus)',
  PREVENTIF_CONSTRUCTEUR: 'Préventif Constructeur',
  ASTREINTE_SLA: 'Astreinte & SLA Dépannage',
  APPRO_PDR: 'Cadre Approvisionnement PDR',
  CONTROLE_REGLEMENTAIRE: 'Contrôles Réglementaires',
  PONCTUEL: 'Prestation Ponctuelle',
};

interface ComplianceGovernanceViewProps {
  onNavigateTab?: (tab: string) => void;
  showToast?: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export default function ComplianceGovernanceView({
  onNavigateTab,
  showToast,
}: ComplianceGovernanceViewProps) {
  const { user: currentUser } = useAuth();
  const { symbol } = useCurrency();

  const machines = useGmaoStore((s) => s.machines);
  const technicians = useGmaoStore((s) => s.technicians);
  const correctiveInterventions = useGmaoStore((s) => s.correctiveInterventions);
  const sortiesExterne = useGmaoStore((s) => s.sortiesExterne);
  const replenishmentOrders = useGmaoStore((s) => s.replenishmentOrders);

  const regulatoryControls = useGmaoStore((s) => s.regulatoryControls);
  const handleAddRegulatoryControl = useGmaoStore((s) => s.handleAddRegulatoryControl);
  const handleDeleteRegulatoryControl = useGmaoStore((s) => s.handleDeleteRegulatoryControl);
  const handleAddRegulatoryReserve = useGmaoStore((s) => s.handleAddRegulatoryReserve);
  const handleLiftRegulatoryReserve = useGmaoStore((s) => s.handleLiftRegulatoryReserve);
  const handleLinkRegulatoryReserveToDI = useGmaoStore((s) => s.handleLinkRegulatoryReserveToDI);

  const supplierContracts = useGmaoStore((s) => s.supplierContracts);
  const handleAddSupplierContract = useGmaoStore((s) => s.handleAddSupplierContract);
  const handleToggleSupplierContractActive = useGmaoStore((s) => s.handleToggleSupplierContractActive);
  const handleDeleteSupplierContract = useGmaoStore((s) => s.handleDeleteSupplierContract);

  const technicianHabilitations = useGmaoStore((s) => s.technicianHabilitations);
  const handleUpdateMachineWarranty = useGmaoStore((s) => s.handleUpdateMachineWarranty);
  const handleAddDemandeIntervention = useGmaoStore((s) => s.handleAddDemandeIntervention);

  const canManageCompliance =
    Boolean(currentUser) &&
    (currentUser?.role === 'ADMIN' ||
      currentUser?.role === 'RESPONSABLE_MAINTENANCE' ||
      AuthorizationService.hasPermission(currentUser, 'preventive.manage'));
  const canCreateDI =
    Boolean(currentUser) &&
    (currentUser?.role === 'ADMIN' ||
      AuthorizationService.hasPermission(currentUser, 'corrective.execute') ||
      AuthorizationService.hasPermission(currentUser, 'corrective.manage'));

  const activeMachines = useMemo(() => filterActiveMachines(machines || []), [machines]);
  const today = useMemo(() => todayYmd(), []);

  const [subTab, setSubTab] = useState<ComplianceSubTab>('regulatory');
  const [searchQuery, setSearchQuery] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState<string>('ALL');
  const [warrantyFilter, setWarrantyFilter] = useState<string>('ALL');

  // --- Regulatory Form State ---
  const [showAddControlForm, setShowAddControlForm] = useState(false);
  const [regForm, setRegForm] = useState({
    title: '',
    controlType: 'VGP_LEVAGE' as RegulatoryControlType,
    machineCode: '',
    organism: '',
    certificateNumber: '',
    periodicityMonths: 12,
    lastControlDate: today,
    result: 'CONFORME' as RegulatoryControlResult,
    initialReserveDescription: '',
    initialReserveSeverity: 'MAJEURE' as RegulatoryReserveSeverity,
    cost: '',
    notes: '',
  });
  const [newReserveTargetId, setNewReserveTargetId] = useState<string | null>(null);
  const [newReserveText, setNewReserveText] = useState('');
  const [newReserveSeverity, setNewReserveSeverity] = useState<RegulatoryReserveSeverity>('MAJEURE');

  // --- Supplier Form State ---
  const [showAddSupplierForm, setShowAddSupplierForm] = useState(false);
  const [supForm, setSupForm] = useState({
    supplierName: '',
    category: 'SOUS_TRAITANT' as SupplierCategory,
    contractType: 'ASTREINTE_SLA' as ContractType,
    contractNumber: '',
    contactName: '',
    contactPhone: '',
    contactEmail: '',
    startDate: today,
    endDate: computeNextDueDate(today, 12),
    slaResponseHours: 4,
    slaResolutionHours: 24,
    annualCost: '',
    notes: '',
  });

  // --- Warranty Inline Edit State ---
  const [editingWarrantyMachine, setEditingWarrantyMachine] = useState<string | null>(null);
  const [warrantyEditDate, setWarrantyEditDate] = useState('');
  const [warrantyEditSupplier, setWarrantyEditSupplier] = useState('');

  // --- Evaluated Summaries ---
  const regSummary = useMemo(
    () => evaluateRegulatoryRegistry(regulatoryControls || [], today),
    [regulatoryControls, today]
  );
  const supSummary = useMemo(
    () =>
      evaluateSupplierContracts(
        supplierContracts || [],
        correctiveInterventions || [],
        sortiesExterne || [],
        today
      ),
    [supplierContracts, correctiveInterventions, sortiesExterne, today]
  );
  const vendorScorecardSummary = useMemo(
    () =>
      computeVendorScorecard({
        replenishmentOrders: replenishmentOrders || [],
        sortiesExterne: sortiesExterne || [],
        supplierContracts: supplierContracts || [],
        referenceDateYmd: today,
      }).summary,
    [replenishmentOrders, sortiesExterne, supplierContracts, today]
  );
  const warrantySummary = useMemo(
    () => evaluateMachineWarranties(machines || [], today),
    [machines, today]
  );
  const habSummary = useMemo(
    () => evaluateHabilitationsRegistry(technicianHabilitations || [], technicians || [], today),
    [technicianHabilitations, technicians, today]
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredControls = useMemo(() => {
    return regSummary.items.filter((item) => {
      if (regStatusFilter !== 'ALL' && item.status !== regStatusFilter) return false;
      if (!normalizedSearch) return true;
      const haystack = [
        item.control.title,
        item.control.machineCode,
        item.control.machineName,
        item.control.organism,
        item.control.certificateNumber,
        CONTROL_TYPE_LABELS[item.control.controlType],
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [regSummary.items, regStatusFilter, normalizedSearch]);

  const filteredSuppliers = useMemo(() => {
    return supSummary.items.filter((item) => {
      if (!normalizedSearch) return true;
      const haystack = [
        item.contract.supplierName,
        item.contract.contractNumber,
        item.contract.contactName,
        SUPPLIER_CATEGORY_LABELS[item.contract.category],
        CONTRACT_TYPE_LABELS[item.contract.contractType],
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [supSummary.items, normalizedSearch]);

  const filteredWarranties = useMemo(() => {
    return warrantySummary.items.filter((item) => {
      if (warrantyFilter !== 'ALL' && item.status !== warrantyFilter) return false;
      if (!normalizedSearch) return true;
      const haystack = [item.machineCode, item.machineName, item.zoneId, item.warrantySupplier]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [warrantySummary.items, warrantyFilter, normalizedSearch]);

  // --- Handlers ---
  const onSubmitControl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!regForm.title.trim() || !regForm.machineCode || !regForm.organism.trim()) {
      showToast?.('Veuillez renseigner le titre, la machine et l’organisme de contrôle.', 'warning');
      return;
    }
    const matchedMachine = activeMachines.find(
      (m) =>
        String(m.id_machine_registered || m.id_machine || m.code || '') === regForm.machineCode
    );
    const created = handleAddRegulatoryControl({
      title: regForm.title,
      controlType: regForm.controlType,
      machineCode: regForm.machineCode,
      machineName: matchedMachine?.designation || matchedMachine?.nom || regForm.machineCode,
      zoneId: String(matchedMachine?.id_zone_default || matchedMachine?.id_zone || ''),
      organism: regForm.organism,
      certificateNumber: regForm.certificateNumber || undefined,
      periodicityMonths: Number(regForm.periodicityMonths) || 12,
      lastControlDate: regForm.lastControlDate,
      result: regForm.result,
      initialReserveDescription: regForm.initialReserveDescription || undefined,
      initialReserveSeverity: regForm.initialReserveSeverity,
      cost: regForm.cost ? Number(regForm.cost) : undefined,
      notes: regForm.notes || undefined,
    });
    if (created) {
      showToast?.(`Contrôle réglementaire « ${created.title} » enregistré.`, 'success');
      setShowAddControlForm(false);
      setRegForm({
        title: '',
        controlType: 'VGP_LEVAGE',
        machineCode: '',
        organism: '',
        certificateNumber: '',
        periodicityMonths: 12,
        lastControlDate: today,
        result: 'CONFORME',
        initialReserveDescription: '',
        initialReserveSeverity: 'MAJEURE',
        cost: '',
        notes: '',
      });
    }
  };

  const onConvertReserveToDI = (
    controlId: string,
    reserveId: string,
    machineCode: string,
    machineName: string | undefined,
    zoneId: string | undefined,
    controlTitle: string,
    reserveDescription: string,
    severity: RegulatoryReserveSeverity
  ) => {
    if (!canCreateDI) {
      showToast?.('Droits insuffisants pour créer une Demande d’Intervention.', 'warning');
      return;
    }
    const createdDi = handleAddDemandeIntervention({
      code_machine: machineCode,
      id_machine_registered: machineCode,
      machine: machineName || machineCode,
      zone: zoneId || '',
      priorite: severity === 'CRITIQUE' ? 'Critique' : severity === 'MAJEURE' ? 'Haute' : 'Moyenne',
      type_panne: 'Sécurité / Réglementaire',
      anomalie: `[Réserve Réglementaire — ${controlTitle}] ${reserveDescription}`,
      travail_a_faire: `Lever la réserve réglementaire (${severity}) : ${reserveDescription}`,
      demandeur: currentUser?.nom || currentUser?.username || 'Conformité HSE',
      demande_date: today,
    });
    if (!createdDi) {
      showToast?.('Impossible de créer la Demande d’Intervention pour cette réserve.', 'error');
      return;
    }
    const rawDiRef = String(createdDi.num_bt || createdDi.id || 'DI-REG').trim();
    const diRef =
      rawDiRef.length > 18 && rawDiRef.includes('-')
        ? `DI-${rawDiRef.replace(/^DI-/i, '').slice(0, 8).toUpperCase()}`
        : rawDiRef;
    handleLinkRegulatoryReserveToDI(controlId, reserveId, diRef);
    showToast?.(`DI Corrective ${diRef} créée et liée à la réserve réglementaire.`, 'success');
  };

  const onSubmitSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supForm.supplierName.trim()) {
      showToast?.('Veuillez saisir le nom du fournisseur ou prestataire.', 'warning');
      return;
    }
    const created = handleAddSupplierContract({
      supplierName: supForm.supplierName,
      category: supForm.category,
      contractType: supForm.contractType,
      contractNumber: supForm.contractNumber || undefined,
      contactName: supForm.contactName || undefined,
      contactPhone: supForm.contactPhone || undefined,
      contactEmail: supForm.contactEmail || undefined,
      startDate: supForm.startDate,
      endDate: supForm.endDate,
      slaResponseHours: Number(supForm.slaResponseHours) || 0,
      slaResolutionHours: Number(supForm.slaResolutionHours) || 0,
      annualCost: supForm.annualCost ? Number(supForm.annualCost) : undefined,
      notes: supForm.notes || undefined,
    });
    if (created) {
      showToast?.(`Contrat SLA « ${created.supplierName} » ajouté.`, 'success');
      setShowAddSupplierForm(false);
      setSupForm({
        supplierName: '',
        category: 'SOUS_TRAITANT',
        contractType: 'ASTREINTE_SLA',
        contractNumber: '',
        contactName: '',
        contactPhone: '',
        contactEmail: '',
        startDate: today,
        endDate: computeNextDueDate(today, 12),
        slaResponseHours: 4,
        slaResolutionHours: 24,
        annualCost: '',
        notes: '',
      });
    }
  };

  const renderRegStatusBadge = (status: string) => {
    switch (status) {
      case 'EXPIRE':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
            <ShieldAlert className="w-3 h-3" /> Expiré
          </span>
        );
      case 'RESERVE_OUVERTE':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
            <AlertTriangle className="w-3 h-3" /> Réserve ouverte
          </span>
        );
      case 'A_RENOUVELER':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30">
            <CalendarClock className="w-3 h-3" /> À renouveler (≤30j)
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
            <CheckCircle2 className="w-3 h-3" /> Conforme
          </span>
        );
    }
  };

  return (
    <AnimatedPage>
      <div className="space-y-6 pb-10" data-testid="compliance-governance-view">
        {/* Executive Page Header */}
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0 max-w-2xl">
            <PageHeaderIcon
              icon={ShieldCheck}
              colorClass="text-blue-600 dark:text-blue-400"
              fillClass="fill-blue-500/15"
            />
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-slate-100">
                Conformité Industrielle & Gouvernance Contrats
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Registre légal VGP / Q18 / Étalonnage & levée des réserves, contrats SLA prestataires, radar garanties machines et suivi HSE.
              </p>
            </div>
          </div>

          {/* Sub-Tab Selector */}
          <div
            role="tablist"
            aria-label="Sections Conformité et Gouvernance"
            className="flex flex-wrap xl:flex-nowrap items-center gap-1 bg-slate-100/90 dark:bg-slate-800/80 p-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shrink-0"
          >
            {[
              {
                id: 'regulatory' as const,
                label: 'Contrôles Légaux',
                badge: regSummary.expireCount + regSummary.reserveOuverteCount,
                alert: regSummary.expireCount + regSummary.reserveOuverteCount > 0,
              },
              {
                id: 'suppliers' as const,
                label: 'Fournisseurs & SLA',
                badge: supSummary.total,
                alert: supSummary.expiredCount > 0,
              },
              {
                id: 'scorecard' as const,
                label: 'Scorecard OTIF',
                badge: vendorScorecardSummary.vendorsWithRiskFlagsCount || vendorScorecardSummary.totalVendors,
                alert: vendorScorecardSummary.vendorsWithRiskFlagsCount > 0,
              },
              {
                id: 'warranties' as const,
                label: 'Garanties Parc',
                badge: warrantySummary.expiringSoonCount,
                alert: warrantySummary.expiringSoonCount > 0,
              },
              {
                id: 'habilitations' as const,
                label: 'Habilitations HSE',
                badge: habSummary.expiredCount + habSummary.expiringSoonCount,
                alert: habSummary.expiredCount > 0,
              },
            ].map((tab) => {
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs border border-slate-200/90 dark:border-slate-700'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] font-black ${
                        tab.alert
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ==================================================================== */}
        {/* SUB-TAB 1: REGULATORY CONTROLS (VGP / Q18 / ÉTALONNAGE / RÉSERVES)   */}
        {/* ==================================================================== */}
        {subTab === 'regulatory' && (
          <div className="space-y-5">
            <GmaoKpiGrid columns={4}>
              <GmaoKpiCard
                title="Conformité Parc Légal"
                value={`${regSummary.complianceRatePct}%`}
                footerLabel={`${regSummary.conformeCount + regSummary.aRenouvelerCount} / ${regSummary.total} contrôles valides`}
                icon={ShieldCheck}
                color={regSummary.complianceRatePct >= 90 ? 'emerald' : 'amber'}
              />
              <GmaoKpiCard
                title="Expirés & Échéances ≤30j"
                value={regSummary.expireCount + regSummary.aRenouvelerCount}
                footerLabel={`${regSummary.expireCount} expiré(s) · ${regSummary.aRenouvelerCount} à renouveler`}
                icon={CalendarClock}
                color={regSummary.expireCount > 0 ? 'rose' : 'blue'}
              />
              <GmaoKpiCard
                title="Réserves Ouvertes"
                value={regSummary.totalOpenReserves}
                footerLabel={`${regSummary.criticalOpenReserves} critique(s) à lever en priorité`}
                icon={AlertTriangle}
                color={regSummary.totalOpenReserves > 0 ? 'amber' : 'emerald'}
              />
              <GmaoKpiCard
                title="Budget Contrôles / An"
                value={`${regSummary.annualBudgetEstimate.toLocaleString()} ${symbol}`}
                footerLabel="Estimation annualisée selon périodicité"
                icon={FileCheck2}
                color="slate"
              />
            </GmaoKpiGrid>

            {/* Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900/90 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher VGP, machine, organisme, n° certificat..."
                    aria-label="Rechercher un contrôle réglementaire"
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
                <select
                  aria-label="Filtrer par statut réglementaire"
                  value={regStatusFilter}
                  onChange={(e) => setRegStatusFilter(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100"
                >
                  <option value="ALL">Tous les statuts ({regSummary.total})</option>
                  <option value="EXPIRE">Expirés ({regSummary.expireCount})</option>
                  <option value="RESERVE_OUVERTE">Réserves ouvertes ({regSummary.reserveOuverteCount})</option>
                  <option value="A_RENOUVELER">À renouveler ≤30j ({regSummary.aRenouvelerCount})</option>
                  <option value="CONFORME">Conformes ({regSummary.conformeCount})</option>
                </select>
              </div>

              {canManageCompliance && (
                <button
                  type="button"
                  onClick={() => setShowAddControlForm((v) => !v)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>{showAddControlForm ? 'Fermer le formulaire' : 'Nouveau Contrôle Légal'}</span>
                </button>
              )}
            </div>

            {/* Inline Add Control Form */}
            {showAddControlForm && canManageCompliance && (
              <form
                onSubmit={onSubmitControl}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-blue-200/80 dark:border-blue-800/60 p-5 shadow-sm space-y-4"
              >
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                  <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
                    Enregistrer un Contrôle Réglementaire (VGP / Q18 / Étalonnage)
                  </h2>
                  <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                    Prochaine échéance calculée :{' '}
                    {computeNextDueDate(regForm.lastControlDate, regForm.periodicityMonths) || '—'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="reg-title" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Intitulé du contrôle *
                    </label>
                    <input
                      id="reg-title"
                      required
                      type="text"
                      value={regForm.title}
                      onChange={(e) => setRegForm({ ...regForm, title: e.target.value })}
                      placeholder="Ex: VGP Pont Roulant 10T"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-type" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Type réglementaire *
                    </label>
                    <select
                      id="reg-type"
                      value={regForm.controlType}
                      onChange={(e) =>
                        setRegForm({ ...regForm, controlType: e.target.value as RegulatoryControlType })
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {Object.entries(CONTROL_TYPE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="reg-machine" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Équipement concerné (Parc actif) *
                    </label>
                    <select
                      id="reg-machine"
                      required
                      value={regForm.machineCode}
                      onChange={(e) => setRegForm({ ...regForm, machineCode: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">— Sélectionner une machine —</option>
                      {activeMachines.map((m) => {
                        const code = String(m.id_machine_registered || m.id_machine || m.code || '');
                        return (
                          <option key={code} value={code}>
                            {code} — {m.designation || m.nom || code}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="reg-organism" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Organisme agréé *
                    </label>
                    <input
                      id="reg-organism"
                      required
                      type="text"
                      value={regForm.organism}
                      onChange={(e) => setRegForm({ ...regForm, organism: e.target.value })}
                      placeholder="Ex: APAVE, Bureau Veritas, Socotec..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-cert" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      N° Rapport / Certificat
                    </label>
                    <input
                      id="reg-cert"
                      type="text"
                      value={regForm.certificateNumber}
                      onChange={(e) => setRegForm({ ...regForm, certificateNumber: e.target.value })}
                      placeholder="Ex: PV-2026-0412"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="reg-date" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Date contrôle *
                      </label>
                      <input
                        id="reg-date"
                        required
                        type="date"
                        value={regForm.lastControlDate}
                        onChange={(e) => setRegForm({ ...regForm, lastControlDate: e.target.value })}
                        className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="reg-period" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Périodicité (mois)
                      </label>
                      <input
                        id="reg-period"
                        type="number"
                        min={1}
                        max={120}
                        value={regForm.periodicityMonths}
                        onChange={(e) =>
                          setRegForm({ ...regForm, periodicityMonths: Number(e.target.value) || 12 })
                        }
                        className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-result" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Conclusion du rapport
                    </label>
                    <select
                      id="reg-result"
                      value={regForm.result}
                      onChange={(e) =>
                        setRegForm({ ...regForm, result: e.target.value as RegulatoryControlResult })
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="CONFORME">Conforme sans réserve</option>
                      <option value="CONFORME_AVEC_RESERVES">Conforme avec réserve(s)</option>
                      <option value="NON_CONFORME">Non conforme (Arrêt / Action immédiate)</option>
                      <option value="EN_ATTENTE">En attente de rapport</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="reg-cost" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Coût prestation ({symbol})
                    </label>
                    <input
                      id="reg-cost"
                      type="number"
                      min={0}
                      value={regForm.cost}
                      onChange={(e) => setRegForm({ ...regForm, cost: e.target.value })}
                      placeholder="Ex: 3500"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-res-sev" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Gravité réserve initiale (optionnel)
                    </label>
                    <select
                      id="reg-res-sev"
                      value={regForm.initialReserveSeverity}
                      onChange={(e) =>
                        setRegForm({
                          ...regForm,
                          initialReserveSeverity: e.target.value as RegulatoryReserveSeverity,
                        })
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="CRITIQUE">Critique (Sécurité immédiate)</option>
                      <option value="MAJEURE">Majeure (Correction requise)</option>
                      <option value="MINEURE">Mineure (Observation)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-res-desc" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Réserve initiale à lever (optionnel — pourra être convertie en DI en 1 clic)
                  </label>
                  <input
                    id="reg-res-desc"
                    type="text"
                    value={regForm.initialReserveDescription}
                    onChange={(e) =>
                      setRegForm({ ...regForm, initialReserveDescription: e.target.value })
                    }
                    placeholder="Ex: Fin de course haut hors tolérance / Échauffement bornier Q18..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddControlForm(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer"
                  >
                    Enregistrer le contrôle
                  </button>
                </div>
              </form>
            )}

            {/* Controls List */}
            {filteredControls.length === 0 ? (
              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2">
                <ClipboardCheck className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  Aucun contrôle réglementaire enregistré sur ce périmètre.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Centralisez vos VGP levage, rapports thermographiques Q18, étalonnages métrologiques et suivez chaque levée de réserve avec traçabilité vers vos DI correctives.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredControls.map(({ control, status, daysRemaining, openReservesCount }) => (
                  <div
                    key={control.id}
                    data-testid={`regulatory-control-card-${control.id}`}
                    className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-xs space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {renderRegStatusBadge(status)}
                          <span className="px-2 py-0.5 rounded-lg text-[10.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {CONTROL_TYPE_LABELS[control.controlType]}
                          </span>
                          <span className="font-mono text-[11px] font-bold text-blue-700 dark:text-blue-400">
                            {control.machineCode}
                          </span>
                          {control.certificateNumber && (
                            <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                              PV #{control.certificateNumber}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                          {control.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-slate-500 dark:text-slate-400">
                          <span>
                            Organisme : <strong className="text-slate-700 dark:text-slate-200">{control.organism}</strong>
                          </span>
                          <span>
                            Dernier contrôle : <strong className="font-mono">{control.lastControlDate}</strong>
                          </span>
                          <span>
                            Échéance :{' '}
                            <strong
                              className={`font-mono ${
                                daysRemaining !== null && daysRemaining < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : daysRemaining !== null && daysRemaining <= 30
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {control.nextDueDate}
                              {daysRemaining !== null &&
                                (daysRemaining < 0
                                  ? ` (Dépassé de ${Math.abs(daysRemaining)}j)`
                                  : ` (J-${daysRemaining})`)}
                            </strong>
                          </span>
                          <span>Périodicité : {control.periodicityMonths} mois</span>
                          {control.cost && control.cost > 0 && (
                            <span className="font-mono">
                              Coût : {control.cost.toLocaleString()} {symbol}
                            </span>
                          )}
                        </div>
                      </div>

                      {canManageCompliance && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setNewReserveTargetId(
                                newReserveTargetId === control.id ? null : control.id
                              )
                            }
                            className="px-3 py-1.5 rounded-xl text-[11px] font-bold border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/20 cursor-pointer transition"
                          >
                            + Ajouter réserve
                          </button>
                          <button
                            type="button"
                            aria-label={`Supprimer ${control.title}`}
                            onClick={() => {
                              handleDeleteRegulatoryControl(control.id);
                              showToast?.('Contrôle réglementaire supprimé.', 'info');
                            }}
                            className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Inline Add Reserve Form */}
                    {newReserveTargetId === control.id && canManageCompliance && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
                        <input
                          type="text"
                          value={newReserveText}
                          onChange={(e) => setNewReserveText(e.target.value)}
                          placeholder="Décrire la réserve constatée par l'organisme..."
                          aria-label="Description de la nouvelle réserve"
                          className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                        <select
                          aria-label="Gravité de la réserve"
                          value={newReserveSeverity}
                          onChange={(e) =>
                            setNewReserveSeverity(e.target.value as RegulatoryReserveSeverity)
                          }
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        >
                          <option value="CRITIQUE">Critique</option>
                          <option value="MAJEURE">Majeure</option>
                          <option value="MINEURE">Mineure</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            if (!newReserveText.trim()) return;
                            handleAddRegulatoryReserve(control.id, {
                              description: newReserveText,
                              severity: newReserveSeverity,
                            });
                            setNewReserveText('');
                            setNewReserveTargetId(null);
                            showToast?.('Réserve ajoutée au contrôle réglementaire.', 'warning');
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                        >
                          Ajouter
                        </button>
                      </div>
                    )}

                    {/* Reserves Ledger */}
                    {Array.isArray(control.reserves) && control.reserves.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Suivi des réserves ({openReservesCount} ouverte(s) / {control.reserves.length})
                        </div>
                        <div className="space-y-2">
                          {control.reserves.map((res) => {
                            const isLifted = res.status === 'LEVEE';
                            return (
                              <div
                                key={res.id}
                                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border text-xs ${
                                  isLifted
                                    ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/70 dark:border-emerald-800/40'
                                    : 'bg-slate-50/80 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/80'
                                }`}
                              >
                                <div className="space-y-0.5 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-black font-mono ${
                                        res.severity === 'CRITIQUE'
                                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                          : res.severity === 'MAJEURE'
                                            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                            : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                                      }`}
                                    >
                                      {res.severity}
                                    </span>
                                    <span
                                      className={`font-semibold ${
                                        isLifted
                                          ? 'line-through text-slate-500 dark:text-slate-400'
                                          : 'text-slate-800 dark:text-slate-100'
                                      }`}
                                    >
                                      {res.description}
                                    </span>
                                    {res.linkedDiRef && (
                                      <span className="px-2 py-0.5 rounded-md font-mono text-[10px] font-bold bg-blue-500/15 text-blue-700 dark:text-blue-300">
                                        Liée à {res.linkedDiRef}
                                      </span>
                                    )}
                                  </div>
                                  {isLifted && res.liftedAt && (
                                    <p className="text-[10.5px] text-emerald-700 dark:text-emerald-400">
                                      Levée le {res.liftedAt.slice(0, 10)} par {res.liftedBy || 'Superviseur'}
                                    </p>
                                  )}
                                </div>

                                {!isLifted && (
                                  <div className="flex items-center gap-2 shrink-0">
                                    {!res.linkedDiRef && canCreateDI && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onConvertReserveToDI(
                                            control.id,
                                            res.id,
                                            control.machineCode,
                                            control.machineName,
                                            control.zoneId,
                                            control.title,
                                            res.description,
                                            res.severity
                                          )
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer transition"
                                      >
                                        <Wrench className="w-3 h-3" />
                                        <span>Créer DI</span>
                                      </button>
                                    )}
                                    {canManageCompliance && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          handleLiftRegulatoryReserve(control.id, res.id);
                                          showToast?.('Réserve marquée comme levée.', 'success');
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer transition"
                                      >
                                        <CheckCircle2 className="w-3 h-3" />
                                        <span>Lever</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================================================================== */}
        {/* SUB-TAB 2: SUPPLIERS & MAINTENANCE SLA CONTRACTS                     */}
        {/* ==================================================================== */}
        {subTab === 'suppliers' && (
          <div className="space-y-5">
            <GmaoKpiGrid columns={4}>
              <GmaoKpiCard
                title="Contrats Actifs"
                value={supSummary.activeCount + supSummary.expiringSoonCount}
                footerLabel={`Sur ${supSummary.total} prestataire(s) référencés`}
                icon={Building2}
                color="blue"
              />
              <GmaoKpiCard
                title="Renouvellements ≤60j"
                value={supSummary.expiringSoonCount}
                footerLabel="Renégociation contractuelle à anticiper"
                icon={CalendarClock}
                color={supSummary.expiringSoonCount > 0 ? 'amber' : 'emerald'}
              />
              <GmaoKpiCard
                title="Contrats Expirés"
                value={supSummary.expiredCount}
                footerLabel="Couverture SLA échue"
                icon={ShieldAlert}
                color={supSummary.expiredCount > 0 ? 'rose' : 'slate'}
              />
              <GmaoKpiCard
                title="Engagement Annuel Actif"
                value={`${supSummary.annualCommitmentTotal.toLocaleString()} ${symbol}`}
                footerLabel="Cumul des contrats SLA en cours"
                icon={FileCheck2}
                color="emerald"
              />
            </GmaoKpiGrid>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900/90 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher prestataire, contrat, contact..."
                  aria-label="Rechercher un fournisseur ou contrat SLA"
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100"
                />
              </div>

              {canManageCompliance && (
                <button
                  type="button"
                  onClick={() => setShowAddSupplierForm((v) => !v)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>{showAddSupplierForm ? 'Fermer le formulaire' : 'Nouveau Contrat SLA'}</span>
                </button>
              )}
            </div>

            {showAddSupplierForm && canManageCompliance && (
              <form
                onSubmit={onSubmitSupplier}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-blue-200/80 dark:border-blue-800/60 p-5 shadow-sm space-y-4"
              >
                <h2 className="text-sm font-black text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-800 pb-3">
                  Référencer un Fournisseur / Contrat de Maintenance SLA
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="sup-name" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Raison sociale / Prestataire *
                    </label>
                    <input
                      id="sup-name"
                      required
                      type="text"
                      value={supForm.supplierName}
                      onChange={(e) => setSupForm({ ...supForm, supplierName: e.target.value })}
                      placeholder="Ex: Atlas Compresseurs"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="sup-cat" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Catégorie
                    </label>
                    <select
                      id="sup-cat"
                      value={supForm.category}
                      onChange={(e) =>
                        setSupForm({ ...supForm, category: e.target.value as SupplierCategory })
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {Object.entries(SUPPLIER_CATEGORY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sup-type" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Type de contrat
                    </label>
                    <select
                      id="sup-type"
                      value={supForm.contractType}
                      onChange={(e) =>
                        setSupForm({ ...supForm, contractType: e.target.value as ContractType })
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {Object.entries(CONTRACT_TYPE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sup-start" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Date début
                    </label>
                    <input
                      id="sup-start"
                      type="date"
                      value={supForm.startDate}
                      onChange={(e) => setSupForm({ ...supForm, startDate: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="sup-end" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Date échéance *
                    </label>
                    <input
                      id="sup-end"
                      required
                      type="date"
                      value={supForm.endDate}
                      onChange={(e) => setSupForm({ ...supForm, endDate: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="sup-cost" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Coût annuel ({symbol})
                    </label>
                    <input
                      id="sup-cost"
                      type="number"
                      min={0}
                      value={supForm.annualCost}
                      onChange={(e) => setSupForm({ ...supForm, annualCost: e.target.value })}
                      placeholder="Ex: 48000"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="sup-sla-resp" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      SLA Intervention / Réponse (heures)
                    </label>
                    <input
                      id="sup-sla-resp"
                      type="number"
                      min={0}
                      value={supForm.slaResponseHours}
                      onChange={(e) =>
                        setSupForm({ ...supForm, slaResponseHours: Number(e.target.value) || 0 })
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="sup-sla-res" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      SLA Rétablissement / Résolution (heures)
                    </label>
                    <input
                      id="sup-sla-res"
                      type="number"
                      min={0}
                      value={supForm.slaResolutionHours}
                      onChange={(e) =>
                        setSupForm({ ...supForm, slaResolutionHours: Number(e.target.value) || 0 })
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="sup-contact" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Contact & Téléphone astreinte
                    </label>
                    <input
                      id="sup-contact"
                      type="text"
                      value={supForm.contactPhone}
                      onChange={(e) => setSupForm({ ...supForm, contactPhone: e.target.value })}
                      placeholder="Ex: +212 6 00 00 00 00"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddSupplierForm(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer"
                  >
                    Enregistrer le contrat
                  </button>
                </div>
              </form>
            )}

            {filteredSuppliers.length === 0 ? (
              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2">
                <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  Aucun contrat fournisseur / SLA enregistré.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Suivez vos engagements SLA de temps de réponse et de rétablissement, anticipez les échéances contractuelles et mesurez la conformité réelle sur vos BT externes.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {filteredSuppliers.map((item) => (
                  <div
                    key={item.contract.id}
                    className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                              item.status === 'EXPIRE'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                                : item.status === 'A_RENOUVELER'
                                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30'
                                  : item.status === 'INACTIF'
                                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
                                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                            }`}
                          >
                            {item.status === 'A_RENOUVELER'
                              ? `À renouveler (J-${item.daysRemaining})`
                              : item.status === 'EXPIRE'
                                ? `Expiré (${Math.abs(item.daysRemaining || 0)}j)`
                                : item.status === 'INACTIF'
                                  ? 'Inactif'
                                  : 'Actif'}
                          </span>
                          <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                            {SUPPLIER_CATEGORY_LABELS[item.contract.category]}
                          </span>
                        </div>
                        <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                          {item.contract.supplierName}
                        </h3>
                        <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                          {CONTRACT_TYPE_LABELS[item.contract.contractType]}
                          {item.contract.contactPhone ? ` · ${item.contract.contactPhone}` : ''}
                        </p>
                      </div>

                      {canManageCompliance && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleSupplierContractActive(item.contract.id)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {item.contract.isActive ? 'Suspendre' : 'Réactiver'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Supprimer le contrat ${item.contract.supplierName}`}
                            onClick={() => {
                              handleDeleteSupplierContract(item.contract.id);
                              showToast?.('Contrat prestataire supprimé.', 'info');
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div className="bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl">
                        <div className="text-[10px] font-bold uppercase text-slate-400">SLA Réponse</div>
                        <div className="font-mono font-black text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-blue-500" />
                          {item.contract.slaResponseHours}h
                        </div>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl">
                        <div className="text-[10px] font-bold uppercase text-slate-400">SLA Résolution</div>
                        <div className="font-mono font-black text-slate-900 dark:text-slate-100 mt-0.5">
                          {item.contract.slaResolutionHours}h
                        </div>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl">
                        <div className="text-[10px] font-bold uppercase text-slate-400">Budget / An</div>
                        <div className="font-mono font-black text-slate-900 dark:text-slate-100 mt-0.5">
                          {item.contract.annualCost
                            ? `${item.contract.annualCost.toLocaleString()} ${symbol}`
                            : '—'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                      <span className="font-mono">
                        Période : {item.contract.startDate} → {item.contract.endDate}
                      </span>
                      {item.slaCompliancePct !== null ? (
                        <span
                          className={`font-mono font-bold ${
                            item.slaCompliancePct >= 85
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          Respect SLA mesuré : {item.slaCompliancePct}% ({item.slaRespectedCount}/
                          {item.slaMeasuredCount} interventions)
                        </span>
                      ) : (
                        <span>
                          {item.linkedWorkOrdersCount + item.linkedSortiesExterneCount} intervention(s) liée(s)
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================================================================== */}
        {/* SUB-TAB 3: MACHINE WARRANTY EXPIRATION RADAR                         */}
        {/* ==================================================================== */}
        {subTab === 'warranties' && (
          <div className="space-y-5">
            <GmaoKpiGrid columns={4}>
              <GmaoKpiCard
                title="Sous Garantie Active"
                value={warrantySummary.activeWarrantyCount}
                footerLabel={`Sur ${warrantySummary.totalActiveMachines} machines actives`}
                icon={ShieldCheck}
                color="emerald"
              />
              <GmaoKpiCard
                title="Fin de Garantie ≤90j"
                value={warrantySummary.expiringSoonCount}
                footerLabel="Contrôle fin de garantie à planifier"
                icon={AlertTriangle}
                color={warrantySummary.expiringSoonCount > 0 ? 'amber' : 'blue'}
              />
              <GmaoKpiCard
                title="Garanties Expirées"
                value={warrantySummary.expiredCount}
                footerLabel="Hors couverture constructeur"
                icon={CalendarClock}
                color="slate"
              />
              <GmaoKpiCard
                title="Non Renseignées"
                value={warrantySummary.untrackedCount}
                footerLabel="Dates de fin de garantie à compléter"
                icon={FileCheck2}
                color="slate"
              />
            </GmaoKpiGrid>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900/90 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher code machine, désignation, zone, fournisseur..."
                  aria-label="Rechercher une garantie machine"
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100"
                />
              </div>
              <select
                aria-label="Filtrer par statut de garantie"
                value={warrantyFilter}
                onChange={(e) => setWarrantyFilter(e.target.value)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">Toutes les machines ({warrantySummary.totalActiveMachines})</option>
                <option value="EXPIRING_SOON">Échéance ≤90j ({warrantySummary.expiringSoonCount})</option>
                <option value="ACTIVE">Sous garantie ({warrantySummary.activeWarrantyCount})</option>
                <option value="EXPIRED">Expirées ({warrantySummary.expiredCount})</option>
                <option value="UNTRACKED">Non renseignées ({warrantySummary.untrackedCount})</option>
              </select>
            </div>

            <div className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-x-auto shadow-xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Machine</th>
                    <th className="px-4 py-3">Zone</th>
                    <th className="px-4 py-3">Fin de garantie</th>
                    <th className="px-4 py-3">Fournisseur / OEM</th>
                    <th className="px-4 py-3">Statut</th>
                    {canManageCompliance && <th className="px-4 py-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredWarranties.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        Aucune machine active correspondante.
                      </td>
                    </tr>
                  ) : (
                    filteredWarranties.map((w) => {
                      const isEditing = editingWarrantyMachine === w.machineCode;
                      return (
                        <tr
                          key={w.machineCode}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="px-4 py-3">
                            <div className="font-mono font-bold text-blue-700 dark:text-blue-400">
                              {w.machineCode}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">
                              {w.machineName}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{w.zoneId}</td>
                          <td className="px-4 py-3 font-mono">
                            {isEditing ? (
                              <input
                                type="date"
                                aria-label={`Date fin de garantie ${w.machineCode}`}
                                value={warrantyEditDate}
                                onChange={(e) => setWarrantyEditDate(e.target.value)}
                                className="px-2 py-1 text-xs rounded-lg border border-blue-400 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                              />
                            ) : (
                              <span className="text-slate-800 dark:text-slate-200">
                                {w.warrantyEndDate || '—'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {isEditing ? (
                              <input
                                type="text"
                                aria-label={`Fournisseur garantie ${w.machineCode}`}
                                value={warrantyEditSupplier}
                                onChange={(e) => setWarrantyEditSupplier(e.target.value)}
                                placeholder="Constructeur / OEM"
                                className="px-2 py-1 text-xs rounded-lg border border-blue-400 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                              />
                            ) : (
                              <span className="text-slate-600 dark:text-slate-300">
                                {w.warrantySupplier || '—'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {w.status === 'ACTIVE' && (
                              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                                Active (J-{w.daysRemaining})
                              </span>
                            )}
                            {w.status === 'EXPIRING_SOON' && (
                              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                                Échéance proche (J-{w.daysRemaining})
                              </span>
                            )}
                            {w.status === 'EXPIRED' && (
                              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                Expirée
                              </span>
                            )}
                            {w.status === 'UNTRACKED' && (
                              <span className="text-[11px] text-slate-400">Non renseignée</span>
                            )}
                          </td>
                          {canManageCompliance && (
                            <td className="px-4 py-3 text-right">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-label={`Valider garantie ${w.machineCode}`}
                                    onClick={() => {
                                      handleUpdateMachineWarranty(w.machineCode, {
                                        date_fin_garantie: warrantyEditDate || null,
                                        fournisseur_garantie: warrantyEditSupplier || null,
                                      });
                                      setEditingWarrantyMachine(null);
                                      showToast?.(`Garantie mise à jour pour ${w.machineCode}.`, 'success');
                                    }}
                                    className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label="Annuler édition garantie"
                                    onClick={() => setEditingWarrantyMachine(null)}
                                    className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingWarrantyMachine(w.machineCode);
                                    setWarrantyEditDate(w.warrantyEndDate || '');
                                    setWarrantyEditSupplier(w.warrantySupplier || '');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Éditer</span>
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* SUB-TAB 4: HABILITATIONS HSE OVERVIEW (LINKS TO UTILISATEURS)        */}
        {/* ==================================================================== */}
        {subTab === 'habilitations' && (
          <div className="space-y-5">
            <GmaoKpiGrid columns={4}>
              <GmaoKpiCard
                title="Habilitations Valides"
                value={habSummary.validCount}
                footerLabel={`Sur ${habSummary.total} titres enregistrés`}
                icon={Award}
                color="emerald"
              />
              <GmaoKpiCard
                title="Recyclage ≤30j"
                value={habSummary.expiringSoonCount}
                footerLabel="Formations à planifier"
                icon={CalendarClock}
                color={habSummary.expiringSoonCount > 0 ? 'amber' : 'blue'}
              />
              <GmaoKpiCard
                title="Titres Expirés"
                value={habSummary.expiredCount}
                footerLabel="Interdiction d'intervention à risque"
                icon={ShieldAlert}
                color={habSummary.expiredCount > 0 ? 'rose' : 'emerald'}
              />
              <GmaoKpiCard
                title="Techniciens Couverts"
                value={`${habSummary.coveredTechniciansCount}/${habSummary.activeTechniciansCount}`}
                footerLabel="Au moins 1 habilitation valide"
                icon={ShieldCheck}
                color="blue"
              />
            </GmaoKpiGrid>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900/95 p-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs">
              <div>
                <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
                  Synthèse des Habilitations Sécurité (Électrique, CACES, SST, Hauteur, ATEX)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Les titres sont administrés par technicien directement dans le module « Utilisateurs & Équipes ».
                </p>
              </div>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('utilisateurs')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer shrink-0"
                >
                  <span>Gérer dans Utilisateurs & Équipes</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {habSummary.items.length === 0 ? (
              <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Aucune habilitation technicien enregistrée pour le moment. Cliquez sur « Gérer dans Utilisateurs & Équipes » pour ajouter les titres B2V/BR, CACES ou SST de votre équipe.
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-x-auto shadow-xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Technicien</th>
                      <th className="px-4 py-3">Catégorie</th>
                      <th className="px-4 py-3">Titre / Code</th>
                      <th className="px-4 py-3">Expiration</th>
                      <th className="px-4 py-3">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {habSummary.items.map(({ habilitation, status, daysRemaining }) => (
                      <tr key={habilitation.id}>
                        <td className="px-4 py-3 font-bold text-slate-900 dark:text-slate-100">
                          {habilitation.technicianName || habilitation.technicianId}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {habilitation.category}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-slate-800 dark:text-slate-100">
                            {habilitation.code}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 ml-1.5">
                            — {habilitation.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                          {habilitation.expiryDate}
                        </td>
                        <td className="px-4 py-3">
                          {status === 'EXPIRE' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300">
                              Expirée ({Math.abs(daysRemaining || 0)}j)
                            </span>
                          ) : status === 'A_RENOUVELER' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300">
                              Recyclage (J-{daysRemaining})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                              Valide (J-{daysRemaining})
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {subTab === 'scorecard' && (
          <VendorScorecardTab
            replenishmentOrders={replenishmentOrders || []}
            sortiesExterne={sortiesExterne || []}
            supplierContracts={supplierContracts || []}
            showToast={showToast}
          />
        )}
      </div>
    </AnimatedPage>
  );
}
