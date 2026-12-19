import { lazy, Suspense, useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Wrench,
  Play,
  FileText,
  BarChart3,
  Flame,
  RefreshCw,
  FileSpreadsheet,
  Hammer,
  Package,
} from 'lucide-react';
import DemandesInterventionTab from './DemandesInterventionTab';
import LiveStoppedMachinesBoard from './components/LiveStoppedMachinesBoard';
import Action3DButton from '../../components/common/Action3DButton';
import FormulasModalButton from '../../components/common/FormulasModalButton';
import PageHeaderIcon from '../../components/common/PageHeaderIcon';
import { useI18n } from '../../../i18n/I18nContext';
import { useAuth } from '../../../context/AuthContext';
import { Logger } from '../../../core/logger/LoggerService';
import { AuthorizationService } from '../../../core/security/AuthorizationService';
import {
  isTechnicianRole,
  matchesTechnicianRecord,
  getTechnicianBadgeLabel,
} from '../../../core/security/technicianScope';
import { useGmaoStore } from '../../../store/useGmaoStore';
import { storageService } from '../../../utils/storageService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { confirmAction } from '../../../utils/confirmAction';
import { isWorkshopOrderActive } from '../../../domain/corrective/workshopOrderService';
import { isNeedRequestActive } from '../../../domain/corrective/needRequestService';
import { exportTypeBWorkbook } from '../../../utils/safeExcelExport';
import { useWorkspaceProfile } from '../../../core/workspace/workspaceProfile';
import { computeCorrectiveTabBadges } from '../../../domain/corrective/correctiveLookupIndex';

const BonsTravailTab = lazy(() => import('./BonsTravailTab'));
const InterventionLiveTab = lazy(() => import('./InterventionLiveTab'));
const ClotureRapportsTab = lazy(() => import('./ClotureRapportsTab'));
const AnalyseCorrectiveTab = lazy(() => import('./AnalyseCorrectiveTab'));
const AtelierFabricationTab = lazy(() => import('./AtelierFabricationTab'));
const BesoinsMainCouranteTab = lazy(() => import('./BesoinsMainCouranteTab'));
const CorrectiveFormulasModal = lazy(() => import('./CorrectiveFormulasModal'));

function CorrectiveSubTabSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-white dark:bg-zinc-900/90 rounded-2xl border border-slate-200/90 dark:border-zinc-800 p-8 shadow-xs animate-pulse space-y-4"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="h-5 w-52 rounded-lg bg-slate-200/80 dark:bg-zinc-800" />
        <div className="h-8 w-32 rounded-xl bg-slate-100 dark:bg-zinc-800/80" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="h-20 rounded-xl bg-slate-100/90 dark:bg-zinc-800/60" />
        <div className="h-20 rounded-xl bg-slate-100/90 dark:bg-zinc-800/60" />
        <div className="h-20 rounded-xl bg-slate-100/90 dark:bg-zinc-800/60" />
      </div>
      <div className="h-44 rounded-xl bg-slate-100/70 dark:bg-zinc-800/40" />
    </div>
  );
}

export interface CorrectiveViewProps {
  subTab?: string;
  onSubTabChange?: (tabId: string) => void;
  interventions?: any[];
  activeLiveId?: string | number | null;
  setActiveLiveId?: (id: string | number | null) => void;
  kpis?: Record<string, unknown>;
  paretoAnomalies?: any[];
  paretoMachines?: any[];
  preventiveRecommendations?: any[];
  onAddDemande?: (...args: any[]) => any;
  onConvertToBt?: (...args: any[]) => any;
  onStartLive?: (...args: any[]) => any;
  onSubmitForValidation?: (...args: any[]) => any;
  onReviewValidation?: (...args: any[]) => any;
  onClotureIntervention?: (...args: any[]) => any;
  onUpdateIntervention?: (...args: any[]) => any;
  onDeleteIntervention?: (...args: any[]) => any;
  onResetToSeed?: (...args: any[]) => any;
  actionsByPanne?: Record<string, string[]>;
  panneCategories?: Record<string, string[]>;
  travauxAFaire?: string[];
  intervenants?: any[];
  getActionsForPanne?: (anomalie: string) => string[];
  onAddActionForPanne?: (...args: any[]) => any;
  onResetActionsToSeed?: () => any;
  onForceSyncSeed?: () => any;
  machines?: any[];
  blueprints?: any[];
  technicians?: any[];
  stockItems?: any[];
  warehouseItems?: any[];
  onAddMouvement?: (...args: any[]) => any;
  onAddPreventiveTask?: (...args: any[]) => any;
  showToast?: (message: string, type?: string) => void;
  onNavigateToTab?: (tabId: string) => void;
}

export default function CorrectiveView({
  subTab = 'corrective_di',
  onSubTabChange,
  interventions = [],
  activeLiveId,
  setActiveLiveId,
  kpis = {},
  paretoAnomalies = [],
  paretoMachines = [],
  preventiveRecommendations = [],
  onAddDemande,
  onConvertToBt,
  onStartLive,
  onSubmitForValidation,
  onReviewValidation,
  onClotureIntervention,
  onUpdateIntervention,
  onDeleteIntervention: _onDeleteIntervention,
  onResetToSeed,
  actionsByPanne = {},
  panneCategories = {},
  travauxAFaire = [],
  intervenants = [],
  getActionsForPanne,
  onAddActionForPanne,
  onResetActionsToSeed,
  onForceSyncSeed: _onForceSyncSeed,
  machines = [],
  blueprints = [],
  technicians = [],
  stockItems = [],
  warehouseItems = [],
  onAddMouvement,
  onAddPreventiveTask,
  showToast,
  onNavigateToTab: _onNavigateToTab,
}: CorrectiveViewProps) {
  const { t } = useI18n();
  const { user } = useAuth();
  const workspaceProfile = useWorkspaceProfile();
  const isTechUser = isTechnicianRole(user);
  const workshopOrders = useGmaoStore((s) => s.workshopOrders || []);
  const needRequests = useGmaoStore((s) => s.needRequests || []);

  // Local active tab fallback if not controlled from router
  const [activeTab, setActiveTab] = useState(subTab || 'corrective_di');
  const [showFormulasModal, setShowFormulasModal] = useState(false);
  const [triggerCreateDiModal, setTriggerCreateDiModal] = useState(false);
  const [diPresetData, setDiPresetData] = useState(null);
  const [lastClosedBtId, setLastClosedBtId] = useState<string | number | null>(null);

  useEffect(() => {
    if (subTab) {
      setActiveTab(subTab);
    }
    try {
      const pendingPreset = storageService.getItem(STORAGE_KEYS.CORRECTIVE_DI_PRESET);
      if (pendingPreset && typeof pendingPreset === 'object') {
        storageService.removeItem(STORAGE_KEYS.CORRECTIVE_DI_PRESET);
        setDiPresetData(pendingPreset);
        setActiveTab('corrective_di');
        setTriggerCreateDiModal(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [subTab]);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId);
    if (typeof onSubTabChange === 'function') {
      onSubTabChange(tabId);
    }
  };

  const handleAddDemandeWithPreset = (preset: any) => {
    setDiPresetData(preset);
    handleTabChange('corrective_di');
    setTriggerCreateDiModal(true);
  };

  // Badge counts (scoped to technician for BTs & closed reports when role is TECHNICIEN)
  const techScopedInterventions = useMemo(() => {
    if (!isTechUser) return interventions;
    return interventions.filter((i) => matchesTechnicianRecord(i, user, technicians));
  }, [interventions, isTechUser, user, technicians]);

  const canCreateDi = Boolean(user) && AuthorizationService.hasPermission(user, 'corrective.execute');
  const canManageCorrective = Boolean(user) && AuthorizationService.hasPermission(user, 'corrective.manage');
  const demoFlag = storageService.getItem(STORAGE_KEYS.DEMO_MODE);
  const startMode = storageService.getItem(STORAGE_KEYS.START_MODE);
  const isExplicitDemoMode =
    (demoFlag === true || demoFlag === 'true') && startMode !== 'empty';

  // Quick export all corrective interventions to Excel (.xlsx)
  const handleExportAllCorrective = async () => {
    try {
      const headers = [
        'ID',
        'N° BT (B)',
        'Code Machine (A)',
        'Demandeur',
        'Date Demande (C)',
        'Heure Demande (C)',
        'Intervenant (D)',
        'Date Début (E)',
        'Heure Début (E)',
        'Date Fin (F)',
        'Heure Fin (F)',
        'Temps d\'intervention calculé (G)',
        'Arrêt Machine (H)',
        'Type Panne (I)',
        'Anomalie (J)',
        'Travail Réalisé (K)',
        'PDR Utilisée (L)',
        'Marque Pièce (M)',
        'État Pièce (N)',
        'Statut',
      ];

      const dataRows = (techScopedInterventions || []).map((item) => {
        const multiPdrText =
          Array.isArray(item.pieces_utilisees) && item.pieces_utilisees.length > 0
            ? item.pieces_utilisees
                .map(
                  (p) =>
                    `${p.ref}${p.designation ? ` - ${p.designation}` : ''} (x${p.quantite || 1})`
                )
                .join(' | ')
            : item.pdr || (item.pdr_ref ? `${item.pdr_ref} - ${item.pdr_designation || ''}` : '');

        return [
          item.id || '',
          item.num_bt || '',
          item.code_machine || '',
          item.demandeur || 'Production',
          item.date_demande || item.demande_date || item.date || '',
          item.heure_demande || item.demande_heure || item.heure || '',
          item.intervenant || '',
          item.date_debut || '',
          item.heure_debut || '',
          item.date_fin || '',
          item.heure_fin || '',
          item.temps_intervention_calc || item.temps_intervention || '',
          item.arret_machine ? 'OUI' : 'NON',
          item.type_panne || '',
          item.anomalie || '',
          item.action_realisee || item.travail_a_faire || '',
          multiPdrText,
          item.marque || '',
          item.etat_piece || 'Neuve',
          item.statut || '',
        ];
      });

      await exportTypeBWorkbook({
        filename: `GMAO_Correctif_Export_${new Date().toISOString().split('T')[0]}.xlsx`,
        screenName: 'Correctif Hub (Global)',
        sheets: [
          {
            name: 'Rapport_Correctif',
            headers,
            rows: dataRows,
          },
        ],
      });

      showToast?.('Export Excel du rapport correctif généré avec succès (.xlsx)', 'success');
    } catch (err) {
      Logger.error('Error exporting corrective data:', err);
      showToast?.('Erreur lors de l\'export Excel', 'error');
    }
  };

  const {
    pendingDiCount,
    inProgressBtCount,
    pendingValidationCount,
    needsClarificationCount,
    closedCount,
  } = useMemo(() => computeCorrectiveTabBadges(techScopedInterventions), [techScopedInterventions]);

  const activeWorkshopCount = useMemo(
    () => (workshopOrders || []).filter((o) => isWorkshopOrderActive(o.statut)).length,
    [workshopOrders]
  );
  const activeNeedRequestsCount = useMemo(
    () => (needRequests || []).filter((r) => isNeedRequestActive(r.statut)).length,
    [needRequests]
  );
  const isLiveRunning = Boolean(activeLiveId);

  const allTabs = [
    {
      id: 'corrective_di',
      label: t('corrective.tabs.di'),
      icon: Flame,
      badge: pendingDiCount,
      badgeColor: 'bg-amber-100 text-amber-900 border border-amber-300',
    },
    {
      id: 'corrective_bt',
      label: t('corrective.tabs.bt'),
      icon: Wrench,
      badge: inProgressBtCount,
      badgeColor: 'bg-blue-100 text-blue-900 border border-blue-300',
    },
    {
      id: 'corrective_live',
      label: t('corrective.tabs.live'),
      icon: Play,
      isPulsing: isLiveRunning,
    },
    {
      id: 'corrective_besoins',
      label: 'Besoins & Main Courante',
      icon: Package,
      badge: activeNeedRequestsCount,
      badgeColor: 'bg-purple-100 text-purple-900 border border-purple-300',
    },
    {
      id: 'corrective_atelier',
      label: 'Atelier Mécanique (BR/RECT)',
      icon: Hammer,
      badge: activeWorkshopCount,
      badgeColor: 'bg-amber-100 text-amber-900 border border-amber-300',
    },
    {
      id: 'corrective_cloture',
      label: t('corrective.tabs.cloture'),
      icon: FileText,
      badge: closedCount,
      badgeColor: 'bg-emerald-100 text-emerald-900 border border-emerald-300',
    },
    {
      id: 'corrective_analyse',
      label: t('corrective.tabs.analyse'),
      icon: BarChart3,
    },
  ];

  const tabs = allTabs.filter(
    (tab) => Boolean(user) && AuthorizationService.canAccessTab(user, tab.id)
  );

  return (
    <div className="space-y-6 select-none font-sans max-w-[2200px] mx-auto pb-12">
      {/* 1. Top Executive Banner & Action Buttons + Integrated Sub-Tabs (BDR Light GMAO Header Card Archetype) */}
      <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200/90 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out flex flex-col gap-4 relative overflow-hidden group/header">
        {/* Subtle Ambient Gradient Background Highlight */}
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-amber-500/5 rounded-full blur-2xl pointer-events-none group-hover/header:bg-amber-500/10 transition-colors duration-500" />

        {/* Top Row: Title, Icon & Description + 3D Circular Action Buttons */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100/90 pb-4 relative">
          {/* Left Column: Title, Icon & Description */}
          <div className="min-w-0 flex-1 flex items-start sm:items-center gap-3.5">
            <PageHeaderIcon icon={Wrench} colorClass="text-amber-700" />

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
                  <span>{t('corrective.title')}</span>
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 font-mono">
                  Feuilles Rapport & Base
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono tabular-nums">
                  {t('corrective.interventions_count', { count: techScopedInterventions.length.toLocaleString() })}
                </span>
                {workspaceProfile.preset === 'SOLO_EXPERT' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 font-mono">
                    Mode Solo Expert · Clôture Directe
                  </span>
                )}
                {isTechUser && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-800 border border-purple-200 font-mono">
                    Mes Interventions · {getTechnicianBadgeLabel(user, technicians)}
                  </span>
                )}
                {canManageCorrective && pendingValidationCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleTabChange('corrective_bt')}
                    className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 hover:bg-purple-200 text-purple-900 border border-purple-300 font-mono tabular-nums cursor-pointer transition animate-pulse"
                  >
                    À valider : {pendingValidationCount} BT
                  </button>
                )}
                {isTechUser && needsClarificationCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleTabChange('corrective_bt')}
                    className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 hover:bg-rose-200 text-rose-900 border border-rose-300 font-mono tabular-nums cursor-pointer transition animate-pulse"
                  >
                    À clarifier : {needsClarificationCount} BT
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1 max-w-3xl leading-relaxed">
                {t('corrective.subtitle')}
              </p>
            </div>
          </div>

          {/* Right Column: Iconic 3D Circular Action Buttons */}
          <div className="flex items-center justify-end gap-2 shrink-0">
            {/* 3D Formula Circular Trigger Button */}
            {!isTechUser && (
              <FormulasModalButton
                onClick={() => setShowFormulasModal(true)}
                title={t('corrective.buttons.formulas')}
              />
            )}

            {/* 3D Circular Nouvelle Demande DI Button */}
            {canCreateDi && (
              <Action3DButton
                variant="circle"
                color="amber"
                icon={Flame}
                showAddBadge={true}
                onClick={() => {
                  handleTabChange('corrective_di');
                  setTriggerCreateDiModal(true);
                }}
                title={t('corrective.buttons.new_di')}
                ariaLabel={t('corrective.buttons.new_di')}
              />
            )}

            {/* 3D Circular Exporter Excel Button (Type B) */}
            <Action3DButton
              variant="circle"
              color="emerald"
              icon={FileSpreadsheet}
              onClick={handleExportAllCorrective}
              title={`${t('corrective.buttons.export_excel')} — Type B : Export externe (non réimportable)`}
              ariaLabel="Exporter Excel (Type B)"
            />

            {/* 3D Circular Reset Seed Button (Strictly visible & active in Explicit Demo Mode only) */}
            {canManageCorrective && isExplicitDemoMode && (
              <Action3DButton
                variant="circle"
                color="slate"
                icon={RefreshCw}
                onClick={async () => {
                  const confirmed = await confirmAction({
                    title: 'Réinitialiser la Démo Corrective',
                    message:
                      'Voulez-vous restaurer les interventions correctives de démonstration ? Les modifications locales effectuées sur cette section démo seront réinitialisées.',
                    variant: 'warning',
                  });
                  if (!confirmed) return;
                  const result = await onResetToSeed?.({ machines });
                  if (result?.cancelled) return;
                  await onResetActionsToSeed?.();
                  showToast?.(
                    `Correctif Démo réinitialisé (${result?.restoredCount ?? (result?.items || []).length} interventions).` +
                      (result?.orphanCountAfter
                        ? ` ${result.orphanCountAfter} orpheline(s) possibles — Paramètres > Intégrité.`
                        : ''),
                    result?.orphanCountAfter ? 'warning' : 'success'
                  );
                }}
                title={`${t('corrective.buttons.reset_seed')} (Mode Démo uniquement)`}
                ariaLabel="Réinitialiser données Démo"
              />
            )}
          </div>
        </div>

        {/* Bottom Row: Navigation SubTabs Container (7 Operational Sub-Tabs) */}
        <div className="flex items-center overflow-x-auto max-w-full relative">
          <div className="inline-flex items-center p-1 bg-slate-100/90 rounded-2xl border border-slate-200/90 shadow-2xs select-none max-w-full overflow-x-auto">
            {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;

                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleTabChange(tab.id)}
                    className={`py-1.5 px-3 rounded-xl text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-500/60 ${
                      isActive
                        ? 'bg-white dark:bg-white/10 text-amber-950 dark:text-amber-300 shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-slate-200/60 dark:border-amber-400/30 font-black'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-200/50 dark:hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                        tab.isPulsing
                          ? 'animate-pulse text-amber-600 dark:text-amber-400'
                          : isActive
                          ? 'text-amber-600 dark:text-amber-400 scale-105'
                          : 'text-slate-500 dark:text-zinc-400'
                      }`}
                    />
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span
                        className={`text-[10px] font-mono tabular-nums font-extrabold px-1.5 py-0.2 rounded-full shadow-2xs ${
                          isActive
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : tab.badgeColor || 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                    {tab.isPulsing && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping inline-block" />
                    )}
                  </button>
                );
              })}
          </div>
        </div>
      </div>

      {/* 1b. Live Stopped Machines Board (Phase C — Owner & Maintenance Manager Real-Time Strip) */}
      <LiveStoppedMachinesBoard
        interventions={techScopedInterventions}
        machines={machines}
        onOpenLive={(item) => {
          setActiveLiveId?.(item.id);
          handleTabChange('corrective_live');
        }}
        onOpenDi={() => handleTabChange('corrective_di')}
      />

      {/* 2. Sub-Tab Dynamic Contents with Smooth Animated Transitions */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="w-full min-w-0"
        >
          {activeTab === 'corrective_di' && (
            <DemandesInterventionTab
              interventions={techScopedInterventions}
              allInterventions={interventions}
              onAddDemande={onAddDemande}
              onConvertToBt={onConvertToBt}
              onStartLive={onStartLive}
              machines={machines}
              blueprints={blueprints}
              technicians={technicians}
              stockItems={stockItems}
              warehouseItems={warehouseItems}
              actionsByPanne={actionsByPanne}
              panneCategories={panneCategories}
              travauxAFaire={travauxAFaire}
              intervenants={intervenants}
              getActionsForPanne={getActionsForPanne}
              onAddActionForPanne={onAddActionForPanne}
              showToast={showToast}
              onNavigateToTab={handleTabChange}
              onAddDemandeWithPreset={handleAddDemandeWithPreset}
              autoOpenCreate={triggerCreateDiModal}
              onResetAutoOpen={() => setTriggerCreateDiModal(false)}
              presetData={diPresetData}
              onClearPreset={() => setDiPresetData(null)}
            />
          )}

          <Suspense fallback={<CorrectiveSubTabSkeleton />}>
            {activeTab === 'corrective_bt' && (
              <BonsTravailTab
                interventions={techScopedInterventions}
                machines={machines}
                onStartLive={onStartLive}
                onUpdateIntervention={onUpdateIntervention}
                onReviewValidation={onReviewValidation}
                onClotureIntervention={onClotureIntervention}
                onAddMouvement={onAddMouvement}
                onNavigateToTab={handleTabChange}
                stockItems={stockItems}
                warehouseItems={warehouseItems}
                technicians={technicians}
                intervenants={intervenants}
                panneCategories={panneCategories}
                actionsByPanne={actionsByPanne}
                travauxAFaire={travauxAFaire}
                showToast={showToast}
              />
            )}

            {activeTab === 'corrective_live' && (
              <InterventionLiveTab
                interventions={techScopedInterventions}
                machines={machines}
                technicians={technicians}
                activeLiveId={activeLiveId}
                setActiveLiveId={setActiveLiveId}
                onSubmitForValidation={onSubmitForValidation}
                onClotureIntervention={onClotureIntervention}
                onBtClosedSuccess={(btId) => setLastClosedBtId(btId)}
                onUpdateIntervention={onUpdateIntervention}
                onNavigateToTab={handleTabChange}
                stockItems={stockItems}
                warehouseItems={warehouseItems}
                onAddMouvement={onAddMouvement}
                actionsByPanne={actionsByPanne}
                travauxAFaire={travauxAFaire}
                getActionsForPanne={getActionsForPanne}
                onAddActionForPanne={onAddActionForPanne}
                showToast={showToast}
              />
            )}

            {activeTab === 'corrective_besoins' && (
              <BesoinsMainCouranteTab
                onNavigateToTab={handleTabChange}
                showToast={showToast}
              />
            )}

            {activeTab === 'corrective_atelier' && (
              <AtelierFabricationTab
                onNavigateToBt={() => handleTabChange('corrective_bt')}
                showToast={showToast}
              />
            )}

            {activeTab === 'corrective_cloture' && (
              <ClotureRapportsTab
                interventions={techScopedInterventions}
                machines={machines}
                stockItems={stockItems}
                warehouseItems={warehouseItems}
                technicians={technicians}
                onUpdateIntervention={onUpdateIntervention}
                onNavigateToTab={handleTabChange}
                lastClosedBtId={lastClosedBtId}
                onClearLastClosedBt={() => setLastClosedBtId(null)}
                showToast={showToast}
              />
            )}

            {activeTab === 'corrective_analyse' && (
              <AnalyseCorrectiveTab
                interventions={techScopedInterventions}
                machines={machines}
                stockItems={stockItems}
                technicians={technicians}
                kpis={kpis}
                paretoAnomalies={paretoAnomalies}
                paretoMachines={paretoMachines}
                preventiveRecommendations={preventiveRecommendations}
                onNavigateToTab={handleTabChange}
                onAddPreventiveTask={onAddPreventiveTask}
                showToast={showToast}
              />
            )}
          </Suspense>
        </motion.div>
      </AnimatePresence>

      {/* Excel Formulas Documentation Modal (loaded on demand when opened) */}
      {showFormulasModal && (
        <Suspense fallback={null}>
          <CorrectiveFormulasModal
            isOpen={showFormulasModal}
            onClose={() => setShowFormulasModal(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
