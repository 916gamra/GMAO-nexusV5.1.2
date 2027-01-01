import React from 'react';
import { storageService } from '../../../../utils/storageService';
import type {
  IStockItem,
  IMouvement,
  IMachine,
  IZone,
  ITechnician,
  IOperation,
  StockType,
} from '../../../../types/domain';
import type { StateUpdater } from '../../../../types/store';
import BackupManagerModal from '../../../components/backup/BackupManagerModal';
import {
  AuditZoneModal,
  AuditUserModal,
  AuditArticleModal,
  AuditRelinkModal,
  BulkRelinkModal,
  type AuditZoneRecord,
  type AuditTechnicianRecord,
  type AuditOperationRecord,
  type AuditStockRecord,
  type AuditMachineRecord,
} from './AuditModals';
import type { useSettingsAuditMatching } from '../hooks/useSettingsAuditMatching';
import type { useSettingsDataLifecycle } from '../hooks/useSettingsDataLifecycle';

export interface SettingsModalsGroupProps {
  auditMatching: ReturnType<typeof useSettingsAuditMatching>;
  lifecycle: ReturnType<typeof useSettingsDataLifecycle>;
  canManageSettings?: boolean;
  canBackupSettings?: boolean;
  rawStock: IStockItem[];
  setRawStock?: (val: StateUpdater<IStockItem[]>) => void;
  mouvements: IMouvement[];
  machines: IMachine[];
  zones: IZone[];
  setZones?: (val: StateUpdater<IZone[]>) => void;
  technicians: ITechnician[];
  setTechnicians?: (val: StateUpdater<ITechnician[]>) => void;
  operations: IOperation[];
  setOperations?: (val: StateUpdater<IOperation[]>) => void;
  types: Array<StockType | string>;
  showToast?: (message: string, type?: string) => void;
}

/**
 * Mounted outside AnimatedPage to preserve fixed positioning for audit, relink, and backup modals.
 */
export default function SettingsModalsGroup({
  auditMatching,
  lifecycle,
  canManageSettings = false,
  canBackupSettings = false,
  rawStock,
  setRawStock,
  mouvements,
  machines,
  zones,
  setZones,
  technicians,
  setTechnicians,
  operations,
  setOperations,
  types,
  showToast,
}: SettingsModalsGroupProps) {
  const canOpenBackupManager = Boolean(canBackupSettings || canManageSettings);

  return (
    <>
      <AuditZoneModal
        isOpen={auditMatching.showAuditZoneModal}
        onClose={() => auditMatching.setShowAuditZoneModal(false)}
        auditZoneForm={auditMatching.auditZoneForm}
        setAuditZoneForm={auditMatching.setAuditZoneForm}
        getNextZoneId={auditMatching.getNextZoneId}
        setZones={(setZones || (() => {})) as unknown as React.Dispatch<React.SetStateAction<AuditZoneRecord[]>>}
        showToast={showToast}
      />

      <AuditUserModal
        isOpen={auditMatching.showAuditUserModal}
        onClose={() => auditMatching.setShowAuditUserModal(false)}
        auditUserForm={auditMatching.auditUserForm}
        setAuditUserForm={auditMatching.setAuditUserForm}
        getNextUserId={auditMatching.getNextUserId}
        zones={zones as unknown as AuditZoneRecord[]}
        setTechnicians={(setTechnicians || (() => {})) as unknown as React.Dispatch<React.SetStateAction<AuditTechnicianRecord[]>>}
        setOperations={(setOperations || (() => {})) as unknown as React.Dispatch<React.SetStateAction<AuditOperationRecord[]>>}
        showToast={showToast}
      />

      <AuditArticleModal
        isOpen={auditMatching.showAuditArticleModal}
        onClose={() => auditMatching.setShowAuditArticleModal(false)}
        auditArticleForm={auditMatching.auditArticleForm}
        setAuditArticleForm={auditMatching.setAuditArticleForm}
        types={types}
        setRawStock={setRawStock as unknown as React.Dispatch<React.SetStateAction<AuditStockRecord[]>>}
        rawStock={rawStock as unknown as AuditStockRecord[]}
        mouvements={mouvements as unknown as Array<Record<string, unknown>>}
        storageService={storageService as unknown as { saveArticles: (articles: AuditStockRecord[]) => void }}
        showToast={showToast}
      />

      <AuditRelinkModal
        isOpen={auditMatching.showRelinkModal}
        onClose={() => auditMatching.setShowRelinkModal(false)}
        relinkData={auditMatching.relinkData}
        setRelinkData={auditMatching.setRelinkData}
        machines={machines as unknown as AuditMachineRecord[]}
        rawStock={rawStock as unknown as AuditStockRecord[]}
        zones={zones as unknown as AuditZoneRecord[]}
        technicians={technicians as unknown as AuditTechnicianRecord[]}
        operations={operations as unknown as AuditOperationRecord[]}
        handleExecuteRelink={auditMatching.handleExecuteRelink}
      />

      <BulkRelinkModal
        modalState={auditMatching.bulkRelinkModal}
        setModalState={auditMatching.setBulkRelinkModal}
        machines={machines}
        onConfirm={auditMatching.handleConfirmBulkRelink}
      />

      {lifecycle.showBackupManagerModal && canOpenBackupManager && (
        <BackupManagerModal
          isOpen={lifecycle.showBackupManagerModal}
          onClose={() => lifecycle.setShowBackupManagerModal(false)}
          onDataRestored={() => {
            if (showToast) showToast('Données restaurées avec succès !', 'success');
            lifecycle.loadBackups();
            setTimeout(() => {
              window.location.reload();
            }, 700);
          }}
        />
      )}
    </>
  );
}
