import { useState, useRef } from 'react';
import { storageService } from '../../../../utils/storageService';
import { STORAGE_KEYS } from '../../../../infrastructure/persistence/storageKeys';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { confirmAction } from '../../../../utils/confirmAction';
import { executeDemoModeToggle } from '../utils/settingsDemoToggleLogic';

export interface UseSettingsInjectionHandlersParams {
  canManageSettings: boolean;
  onLoadDemoData?: () => Promise<unknown> | void;
  onClearAllForRealFactory?: () => Promise<unknown> | void;
  onLoadDemoSection?: (section: string) => Promise<unknown> | void;
  onClearDemoSection?: (section: string) => Promise<unknown> | void;
  showToast?: (message: string, type?: string) => void;
}

/**
 * Pure helper ensuring saving directory/sync settings in Real Factory Mode
 * (`START_MODE === 'custom'`, `isDemoMode === false`) never clobbers `'custom'` back to `'empty'`.
 */
export function resolveStartModeOnSettingsSave(
  isDemoMode: boolean,
  currentStartMode: unknown
): 'demo' | 'custom' | 'empty' {
  if (isDemoMode) return 'demo';
  return currentStartMode === 'custom' ? 'custom' : 'empty';
}

const DEMO_GROUP_LABELS: Record<string, string> = {
  stock: 'Groupes PDR, Types, Stock & Désignations',
  parc: 'Parc Machines, Familles, Modèles & Plans',
  entrepot: 'Entrepôt, Organes & Pièces Détachées',
  zones: 'Zones & Équipes Techniques',
  mouvements: 'Mouvements & Sorties Externes',
  preventive: 'Planning & Référentiel Préventif',
  corrective: 'Interventions Correctives & Catalogue Pannes',
};

export function useSettingsInjectionHandlers({
  canManageSettings,
  onLoadDemoData,
  onClearAllForRealFactory,
  onLoadDemoSection,
  onClearDemoSection,
  showToast,
}: UseSettingsInjectionHandlersParams) {
  // Empty by default so operators never mistake a pre-filled Z:\ path for an active OS mount.
  const [sharedFolderPath, setSharedFolderPath] = useState(() => {
    const saved = storageService.getItem(STORAGE_KEYS.SHARED_FOLDER_PATH);
    return typeof saved === 'string' ? saved : '';
  });

  const [autoWriteExcel, setAutoWriteExcel] = useState(() => {
    const raw = storageService.getItem(STORAGE_KEYS.AUTO_WRITE_EXCEL);
    return raw !== false && raw !== 'false';
  });

  const [pollingInterval, setPollingInterval] = useState(() => {
    return (storageService.getItem(STORAGE_KEYS.POLLING_INTERVAL) as string) || '10s';
  });

  const [isDemoMode, setIsDemoMode] = useState(() => {
    const demoFlag = storageService.getItem(STORAGE_KEYS.DEMO_MODE);
    const startMode = storageService.getItem(STORAGE_KEYS.START_MODE);
    return (demoFlag === true || demoFlag === 'true') && startMode !== 'empty';
  });

  const inFlightRef = useRef(false);

  const handleSaveSettings = () => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return;
    }
    const currentStartMode = storageService.getItem(STORAGE_KEYS.START_MODE);
    const resolvedStartMode = resolveStartModeOnSettingsSave(isDemoMode, currentStartMode);
    storageService.setItem(STORAGE_KEYS.SHARED_FOLDER_PATH, sharedFolderPath);
    storageService.setItem(STORAGE_KEYS.AUTO_WRITE_EXCEL, String(autoWriteExcel));
    storageService.setItem(STORAGE_KEYS.POLLING_INTERVAL, pollingInterval);
    storageService.setItem(STORAGE_KEYS.START_MODE, resolvedStartMode);
    storageService.setItem(STORAGE_KEYS.DEMO_MODE, isDemoMode);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('gmao:sync_settings_updated', {
          detail: { sharedFolderPath, autoWriteExcel, pollingInterval },
        })
      );
    }
    showToast?.('Paramètres système et synchronisation réseau mis à jour !', 'success');
  };

  const handleResetToZero = async (): Promise<boolean> => {
    if (!canManageSettings) {
      showToast?.(
        'Accès refusé : privilèges Administrateur requis pour réinitialiser l’usine.',
        'error'
      );
      return false;
    }
    if (inFlightRef.current) return false;
    inFlightRef.current = true;
    try {
      const confirmed = await confirmAction({
        title: 'Réinitialisation Mode Usine Réelle',
        message:
          'Êtes-vous sûr de vouloir TOUT effacer ? Cette action videra toutes les tables locales de stockage (Mode Usine Réelle).',
        variant: 'danger',
      });
      if (!confirmed) return false;

      if (typeof onClearAllForRealFactory === 'function') {
        await onClearAllForRealFactory();
      } else {
        await useGmaoStore.getState().handleClearAllForRealFactory();
      }
      setIsDemoMode(false);
      storageService.setItem(STORAGE_KEYS.DEMO_MODE, false);
      storageService.setItem(STORAGE_KEYS.START_MODE, 'empty');
      showToast?.('Base de données vidée (Mode Usine Réelle actif) !', 'info');
      return true;
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Échec de la réinitialisation vers le Mode Usine Réelle.';
      showToast?.(msg, 'error');
      return false;
    } finally {
      inFlightRef.current = false;
    }
  };

  const handleInjectGroup = async (group: string): Promise<boolean> => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return false;
    }
    if (inFlightRef.current) return false;
    inFlightRef.current = true;
    try {
      const label = DEMO_GROUP_LABELS[group] || group;
      const confirmed = await confirmAction({
        title: `Injecter les données Démo (${label})`,
        message: `Cette action va injecter les données de démonstration dans la section « ${label} » et peut écraser des enregistrements existants. Confirmer ?`,
        confirmText: 'Injecter',
        variant: 'warning',
      });
      if (!confirmed) return false;
      if (typeof onLoadDemoSection === 'function') {
        await onLoadDemoSection(group);
      } else {
        await useGmaoStore.getState().handleLoadDemoSection(group);
      }
      showToast?.(`Données Démo injectées avec succès pour : ${label}.`, 'success');
      return true;
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : `Échec de l'injection Démo pour la section « ${group} ».`;
      showToast?.(msg, 'error');
      return false;
    } finally {
      inFlightRef.current = false;
    }
  };

  const handleClearGroup = async (group: string): Promise<boolean> => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return false;
    }
    if (!group || group === 'all') {
      return handleResetToZero();
    }
    if (inFlightRef.current) return false;
    inFlightRef.current = true;
    try {
      const confirmed = await confirmAction({
        title: `Vider la section « ${group} »`,
        message: `Êtes-vous sûr de vouloir supprimer définitivement tous les enregistrements de la section « ${group} » ?`,
        confirmText: 'Vider la section',
        variant: 'danger',
      });
      if (!confirmed) return false;
      if (typeof onClearDemoSection === 'function') {
        await onClearDemoSection(group);
      } else {
        await useGmaoStore.getState().handleClearDemoSection(group);
      }
      showToast?.(`La section "${group}" a été vidée avec succès.`, 'info');
      return true;
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : `Échec du vidage de la section « ${group} ».`;
      showToast?.(msg, 'error');
      return false;
    } finally {
      inFlightRef.current = false;
    }
  };

  const handleInjectAll = async (): Promise<boolean> => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return false;
    }
    if (inFlightRef.current) return false;
    inFlightRef.current = true;
    try {
      const confirmed = await confirmAction({
        title: 'Injecter le jeu de données Démo complet',
        message:
          "Attention : cette action va charger les données de démonstration dans toute l'usine (Parc, Stock, Mouvements, Préventif, Correctif). Confirmer ?",
        confirmText: 'Injecter toute la démo',
        variant: 'warning',
      });
      if (!confirmed) return false;
      if (typeof onLoadDemoData === 'function') {
        await onLoadDemoData();
      } else {
        await useGmaoStore.getState().handleLoadDemoData();
      }
      setIsDemoMode(true);
      storageService.setItem(STORAGE_KEYS.DEMO_MODE, true);
      storageService.setItem(STORAGE_KEYS.START_MODE, 'demo');
      showToast?.(
        "Injection globale de toute l'usine (Données Démo SSOT) terminée avec succès.",
        'success'
      );
      return true;
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Échec de l'injection des données Démo.";
      showToast?.(msg, 'error');
      return false;
    } finally {
      inFlightRef.current = false;
    }
  };

  const handleToggleDemoMode = async (
    nextActive: boolean,
    targetSection = 'all'
  ): Promise<boolean> => {
    const result = await executeDemoModeToggle({
      nextActive,
      targetSection,
      canManageSettings,
      onForbidden: () => showToast?.('Accès refusé : privilèges Administrateur requis.', 'error'),
      injectAll: handleInjectAll,
      resetToZero: handleResetToZero,
      injectGroup: handleInjectGroup,
      clearGroup: handleClearGroup,
    });
    return result.committed;
  };

  return {
    sharedFolderPath,
    setSharedFolderPath,
    autoWriteExcel,
    setAutoWriteExcel,
    pollingInterval,
    setPollingInterval,
    isDemoMode,
    handleSaveSettings,
    handleResetToZero,
    handleInjectGroup,
    handleClearGroup,
    handleInjectAll,
    handleToggleDemoMode,
  };
}
