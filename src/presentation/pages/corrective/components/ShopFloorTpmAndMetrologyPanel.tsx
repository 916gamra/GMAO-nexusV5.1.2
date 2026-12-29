import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Gauge, Ruler, ShieldAlert, Tag } from 'lucide-react';
import {
  computeShopFloorTpmKpis,
  ShopFloorTpmAndMetrologyAdapter,
  type MetrologyInstrumentRecord,
  type MetrologyMeasurementLogRecord,
} from '../../../../application/services/workshop/ShopFloorTpmAndMetrologyAdapter';
import type { MeasuringInstrument } from '../../../../domain/metrology/CalibrationMetrologyGate';
import type {
  AnomalyCategory,
  FuguaiTagColor,
  FuguaiTagRecord,
} from '../../../../domain/tpm/TpmFuguaiTagEngine';
import type { IMachine } from '../../../../types/domain';
import type { CorrectiveInterventionItem, GmaoStoreState } from '../../../../types/store';
import { GmaoKpiCard, GmaoKpiGrid } from '../../../components/common/GmaoKpiCard';
import { FuguaiTagsSection } from './FuguaiTagsSection';
import { MetrologyGateSection } from './MetrologyGateSection';

export interface ShopFloorTpmAndMetrologyPanelProps {
  readonly activeMachines: readonly IMachine[];
  readonly machineLookup: ReadonlyMap<string, string>;
  readonly openBts: readonly CorrectiveInterventionItem[];
  readonly currentUserId: string;
  readonly currentUserName: string;
  readonly currentUserRole: string;
  readonly canCreate: boolean;
  readonly canManage: boolean;
  readonly canCreateCorrectiveDi: boolean;
  readonly onCreateEscalatedDi?: (params: {
    codeMachine: string;
    anomalie: string;
    category: AnomalyCategory;
    tagId: string;
  }) => string | null;
  readonly onNavigateToBt?: (btKey: string) => void;
  readonly onAppendAuditEvent?: (
    event: Parameters<GmaoStoreState['appendAuditEvent']>[0]
  ) => unknown;
  readonly showToast?: (message: string, type?: string) => void;
}

export function ShopFloorTpmAndMetrologyPanel({
  activeMachines,
  machineLookup,
  openBts,
  currentUserId,
  currentUserName,
  currentUserRole,
  canCreate,
  canManage,
  canCreateCorrectiveDi,
  onCreateEscalatedDi,
  onNavigateToBt,
  onAppendAuditEvent,
  showToast,
}: Readonly<ShopFloorTpmAndMetrologyPanelProps>) {
  const [tags, setTags] = useState<FuguaiTagRecord[]>(() =>
    ShopFloorTpmAndMetrologyAdapter.loadFuguaiTags()
  );
  const [instruments, setInstruments] = useState<MetrologyInstrumentRecord[]>(() =>
    ShopFloorTpmAndMetrologyAdapter.loadInstruments()
  );
  const [measurements, setMeasurements] = useState<MetrologyMeasurementLogRecord[]>(() =>
    ShopFloorTpmAndMetrologyAdapter.loadMeasurements()
  );

  const reloadFromStorage = useCallback(() => {
    setTags(ShopFloorTpmAndMetrologyAdapter.loadFuguaiTags());
    setInstruments(ShopFloorTpmAndMetrologyAdapter.loadInstruments());
    setMeasurements(ShopFloorTpmAndMetrologyAdapter.loadMeasurements());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    window.addEventListener('gmao:tpm-metrology-reset', reloadFromStorage);
    return () => window.removeEventListener('gmao:tpm-metrology-reset', reloadFromStorage);
  }, [reloadFromStorage]);

  const kpis = useMemo(
    () => computeShopFloorTpmKpis(tags, instruments, measurements),
    [tags, instruments, measurements]
  );

  const emitAudit = useCallback(
    (actionType: string, entityType: string, entityId: string, after: Record<string, unknown>) => {
      onAppendAuditEvent?.({
        actorId: currentUserId || 'WORKSHOP',
        actorName: currentUserName || 'Atelier',
        actorRole: currentUserRole || 'TECHNICIEN',
        actionType,
        entityType,
        entityId,
        before: null,
        after,
      });
    },
    [onAppendAuditEvent, currentUserId, currentUserName, currentUserRole]
  );

  const handleCreateTag = useCallback(
    (input: {
      machineId: string;
      color: FuguaiTagColor;
      category: AnomalyCategory;
      description: string;
      reportedById: string;
    }) => {
      const res = ShopFloorTpmAndMetrologyAdapter.createFuguaiTag(input);
      if ('error' in res) return { ok: false, error: res.error };
      setTags(res.tags);
      emitAudit('TPM_FUGUAI_CREATED', 'TPM_FUGUAI', res.tag.tagId, {
        machineId: res.tag.machineId,
        color: res.tag.color,
        category: res.tag.category,
      });
      showToast?.(`Étiquette Fuguai ${res.tag.tagId} posée sur ${res.tag.machineId}.`, 'success');
      return { ok: true };
    },
    [emitAudit, showToast]
  );

  const handleEscalateTag = useCallback(
    (input: {
      tagId: string;
      linkedWorkOrderId: string;
      createNewDi: boolean;
      machineId: string;
      category: AnomalyCategory;
      description: string;
    }) => {
      let btKey = input.linkedWorkOrderId;
      if (input.createNewDi && onCreateEscalatedDi) {
        const createdId = onCreateEscalatedDi({
          codeMachine: input.machineId,
          anomalie: input.description,
          category: input.category,
          tagId: input.tagId,
        });
        if (createdId) {
          btKey = createdId;
        }
      }

      const res = ShopFloorTpmAndMetrologyAdapter.escalateFuguaiTagToRedBt({
        tagId: input.tagId,
        linkedWorkOrderId: btKey,
      });
      if ('error' in res) return { ok: false, error: res.error };
      setTags(res.tags);
      emitAudit('TPM_FUGUAI_ESCALATED', 'TPM_FUGUAI', res.tag.tagId, {
        linkedWorkOrderId: btKey,
      });
      showToast?.(`Étiquette ${res.tag.tagId} escaladée vers ${btKey} (Rouge).`, 'success');
      return { ok: true };
    },
    [emitAudit, onCreateEscalatedDi, showToast]
  );

  const handleResolveTag = useCallback(
    (tagId: string, rootCountermeasure: string) => {
      const res = ShopFloorTpmAndMetrologyAdapter.resolveFuguaiTag({
        tagId,
        resolvedById: currentUserName || currentUserId || 'Technicien',
        rootCountermeasure,
      });
      if ('error' in res) return { ok: false, error: res.error };
      setTags(res.tags);
      emitAudit('TPM_FUGUAI_RESOLVED', 'TPM_FUGUAI', res.tag.tagId, {
        rootCountermeasure,
      });
      showToast?.(`Étiquette Fuguai ${res.tag.tagId} clôturée avec contre-mesure.`, 'success');
      return { ok: true };
    },
    [currentUserId, currentUserName, emitAudit, showToast]
  );

  const handleSaveInstrument = useCallback(
    (input: {
      serialNumber: string;
      designation: string;
      unit: string;
      status: MeasuringInstrument['status'];
      calibrationExpiryEpochMs: number;
      expandedUncertainty: number;
    }) => {
      const res = ShopFloorTpmAndMetrologyAdapter.saveInstrument(input);
      if ('error' in res) return { ok: false, error: res.error };
      setInstruments(res.instruments);
      emitAudit('METROLOGY_INSTRUMENT_SAVED', 'METROLOGY_INSTRUMENT', res.instrument.instrumentId, {
        serialNumber: res.instrument.serialNumber,
        status: res.instrument.status,
      });
      showToast?.(`Instrument ${res.instrument.serialNumber} enregistré.`, 'success');
      return { ok: true };
    },
    [emitAudit, showToast]
  );

  const handleUpdateInstrumentStatus = useCallback(
    (
      instrumentId: string,
      status: MeasuringInstrument['status'],
      nextExpiryEpochMs?: number
    ) => {
      const res = ShopFloorTpmAndMetrologyAdapter.updateInstrumentStatus({
        instrumentId,
        status,
        calibrationExpiryEpochMs: nextExpiryEpochMs,
      });
      if ('error' in res) {
        showToast?.(res.error, 'error');
        return;
      }
      setInstruments(res.instruments);
      emitAudit('METROLOGY_INSTRUMENT_STATUS', 'METROLOGY_INSTRUMENT', res.instrument.instrumentId, {
        serialNumber: res.instrument.serialNumber,
        status,
      });
      showToast?.(`Statut instrument ${res.instrument.serialNumber} mis à jour.`, 'success');
    },
    [emitAudit, showToast]
  );

  const handleSubmitMeasurement = useCallback(
    (input: {
      instrumentId: string;
      measuredValue: number;
      lowerSpecLimit: number;
      upperSpecLimit: number;
      machineCode?: string;
      workOrderId?: string;
    }) => {
      const res = ShopFloorTpmAndMetrologyAdapter.evaluateAndRecordMeasurement({
        ...input,
        operatorName: currentUserName || currentUserId || 'Atelier',
      });
      if ('error' in res) return { ok: false, error: res.error };
      setMeasurements(res.measurements);
      emitAudit('METROLOGY_MEASUREMENT_EVALUATED', 'METROLOGY_MEASUREMENT', res.record.measurementId, {
        instrumentSerial: res.record.instrumentSerial,
        accepted: res.record.verdict.accepted,
      });
      if ('rejectionCode' in res.record.verdict) {
        showToast?.(`Mesure rejetée : ${res.record.verdict.rejectionCode}`, 'warning');
      } else {
        showToast?.('Mesure métrologique évaluée selon ISO 14253-1.', 'success');
      }
      return { ok: true, record: res.record };
    },
    [currentUserId, currentUserName, emitAudit, showToast]
  );

  return (
    <div data-testid="shopfloor-tpm-metrology-panel" className="space-y-6">
      <GmaoKpiGrid columns={4}>
        <GmaoKpiCard
          title="Étiquettes Fuguai Ouvertes"
          value={kpis.openTagsCount}
          unit="anomalies"
          icon={Tag}
          color={kpis.openRedTagsCount > 0 ? 'rose' : 'amber'}
          badgeText={`${kpis.openWhiteTagsCount} Blanches · ${kpis.openRedTagsCount} Rouges`}
          footerLabel="Escaladées BT :"
          footerValue={`${kpis.escalatedTagsCount} en cours`}
        />

        <GmaoKpiCard
          title="Fuguai Clôturées (TPM)"
          value={kpis.resolvedTagsCount}
          unit="résolues"
          icon={CheckCircle2}
          color="emerald"
          badgeText="Contre-mesure tracée"
          footerLabel="Total étiquettes :"
          footerValue={`${tags.length} posées`}
        />

        <GmaoKpiCard
          title="Calibres Actifs Valides"
          value={kpis.activeValidGaugesCount}
          unit={`/ ${kpis.totalGaugesCount}`}
          icon={Gauge}
          color={kpis.blockedOrExpiredGaugesCount > 0 ? 'amber' : 'cyan'}
          badgeText={`${kpis.blockedOrExpiredGaugesCount} expiré(s) / bloqué(s)`}
          footerLabel="Verrou métrologique :"
          footerValue="ISO 14253-1"
        />

        <GmaoKpiCard
          title="Contrôles Métrologiques"
          value={kpis.acceptedMeasurementsCount}
          unit="validés"
          icon={kpis.rejectedMeasurementsCount > 0 ? ShieldAlert : Ruler}
          color={kpis.guardBandWarningsCount > 0 ? 'amber' : 'blue'}
          badgeText={`${kpis.guardBandWarningsCount} Zone de Garde ±U · ${kpis.rejectedMeasurementsCount} rejeté(s)`}
          footerLabel="Alertes TUR < 4.0 :"
          footerValue={`${kpis.lowTurCount} alerte(s)`}
        />
      </GmaoKpiGrid>

      <FuguaiTagsSection
        tags={tags}
        activeMachines={activeMachines}
        machineLookup={machineLookup}
        openBts={openBts}
        currentUserName={currentUserName}
        canCreate={canCreate}
        canManage={canManage}
        canCreateCorrectiveDi={canCreateCorrectiveDi}
        onCreateTag={handleCreateTag}
        onEscalateTag={handleEscalateTag}
        onResolveTag={handleResolveTag}
        onNavigateToBt={onNavigateToBt}
      />

      <MetrologyGateSection
        instruments={instruments}
        measurements={measurements}
        activeMachines={activeMachines}
        openBts={openBts}
        canCreate={canCreate}
        canManage={canManage}
        onSaveInstrument={handleSaveInstrument}
        onUpdateInstrumentStatus={handleUpdateInstrumentStatus}
        onSubmitMeasurement={handleSubmitMeasurement}
      />
    </div>
  );
}

export default ShopFloorTpmAndMetrologyPanel;
