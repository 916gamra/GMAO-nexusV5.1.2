import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  HardDrive,
  History,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw,
  Server,
  Share2,
  ShieldCheck,
  Smartphone,
  Upload,
  Vibrate,
} from 'lucide-react';
import {
  AuditLogEntry,
  EngineeringRecord,
  Machine,
  PlantZone,
  SparePartCatalogueItem,
  StockMovementEntry,
  TechKnowledgeNote,
  TechnicianProfile,
  WorkShiftLog,
} from '../domain/types';
import { formatDateTimeFR, parseAndValidateBackupJson } from '../domain/ledgerLogic';
import { PersistentStorageDiagnostics, StorageBackendType } from '../storage/db';
import {
  canUseNativeFileShare,
  downloadEncryptedLedgerBackupJson,
  downloadLedgerBackupJson,
  formatBytes,
  shareLedgerBackupJson,
} from '../utils/fileTransfer';
import {
  exportLedgerToExcelFile,
  generateFleetSummaryPdfFile,
  parseExcelOrCsvImportFile,
} from '../utils/documentEngine';
import {
  shareFilesOrTextNative,
  triggerDirectFileDownload,
} from '../platform/nativeBridge';
import {
  decryptBackupPayloadJson,
  isEncryptedBackupJson,
  MIN_PASSPHRASE_LENGTH,
} from '../utils/backupCrypto';
import {
  isHapticsEnabled,
  isHapticsSupported,
  setHapticsEnabled,
  triggerHaptic,
} from '../utils/nativeHardware';
import {
  dispatchSystemNotification,
  getNotificationStatus,
  requestGmaoNotificationPermission,
} from '../utils/nativeNotifications';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { usePWAInstall } from '../pwa/usePWAInstall';

interface BackupViewProps {
  machines: Machine[];
  records: EngineeringRecord[];
  auditLogs: AuditLogEntry[];
  spareParts: SparePartCatalogueItem[];
  stockMovements?: StockMovementEntry[];
  zones?: PlantZone[];
  techNotes?: TechKnowledgeNote[];
  workLogs?: WorkShiftLog[];
  profile?: TechnicianProfile;
  overduePmCount: number;
  storageBackend: StorageBackendType;
  storageDiagnostics: PersistentStorageDiagnostics;
  nexusLanConnected?: boolean;
  isNexusManaged?: boolean;
  nexusLanActorLabel?: string;
  nexusLanHostUrl?: string;
  nexusLanPendingCount?: number;
  nexusLanConflictCount?: number;
  onOpenLanSyncSheet?: () => void;
  onRequestPersistentStorage: () => Promise<void>;
  onOpenQrScanner: () => void;
  onImportData: (
    importedMachines: Machine[],
    importedRecords: EngineeringRecord[],
    mode: 'merge' | 'replace',
    importedAuditLogs?: AuditLogEntry[],
    importedSpareParts?: SparePartCatalogueItem[],
    extras?: {
      stockMovements?: StockMovementEntry[];
      zones?: PlantZone[];
      techNotes?: TechKnowledgeNote[];
      workLogs?: WorkShiftLog[];
      profile?: TechnicianProfile;
    }
  ) => void;
  onImportExcelBatch?: (batch: {
    machines: Machine[];
    spareParts: SparePartCatalogueItem[];
    zones: PlantZone[];
  }) => Promise<void>;
  onRestoreSeedData: () => void;
  onClearEmptyFactory?: () => Promise<void> | void;
}

export const BackupView: React.FC<BackupViewProps> = ({
  machines,
  records,
  auditLogs,
  spareParts,
  stockMovements = [],
  zones = [],
  techNotes = [],
  workLogs = [],
  profile,
  overduePmCount,
  storageBackend,
  storageDiagnostics,
  nexusLanConnected = false,
  isNexusManaged = false,
  nexusLanActorLabel,
  nexusLanHostUrl,
  nexusLanPendingCount = 0,
  nexusLanConflictCount = 0,
  onOpenLanSyncSheet,
  onRequestPersistentStorage,
  onOpenQrScanner,
  onImportData,
  onImportExcelBatch,
  onRestoreSeedData,
  onClearEmptyFactory,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const { isInstalled } = usePWAInstall();
  const [hapticsOn, setHapticsOn] = useState<boolean>(() => isHapticsEnabled());
  const hapticsSupported = isHapticsSupported();
  const [notifStatus, setNotifStatus] = useState(() => getNotificationStatus());
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    machines: Machine[];
    records: EngineeringRecord[];
    auditLogs: AuditLogEntry[];
    spareParts: SparePartCatalogueItem[];
    stockMovements?: StockMovementEntry[];
    zones?: PlantZone[];
    techNotes?: TechKnowledgeNote[];
    workLogs?: WorkShiftLog[];
    profile?: TechnicianProfile;
  } | null>(null);

  const [pendingExcelImport, setPendingExcelImport] = useState<{
    fileName: string;
    machines: Machine[];
    spareParts: SparePartCatalogueItem[];
    zones: PlantZone[];
    summary: string;
    sheetNames: string[];
  } | null>(null);

  const [pendingEncryptedRaw, setPendingEncryptedRaw] = useState<{
    fileName: string;
    rawJson: string;
  } | null>(null);
  const [decryptPassword, setDecryptPassword] = useState('');

  const [exportPassword, setExportPassword] = useState('');
  const [isEncrypting, setIsEncrypting] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmSeedReset, setConfirmSeedReset] = useState(false);
  const [confirmEmptyFactory, setConfirmEmptyFactory] = useState(false);

  const canShareFiles = canUseNativeFileShare();

  const backupExtras = {
    stockMovements,
    zones,
    techNotes,
    workLogs,
    profile,
  };

  const handleExportExcel = async () => {
    setErrorMsg(null);
    try {
      const excelFile = await exportLedgerToExcelFile({
        machines,
        zones,
        records,
        spareParts,
        workLogs,
        profile,
      });
      triggerDirectFileDownload(excelFile);
      triggerHaptic('success');
      setSuccessMsg(
        `Classeur Excel (.xlsx — 6 feuilles) téléchargé : ${machines.length} machines, ${zones.length} zones, ${records.length} interventions, ${spareParts.length} SKUs eCl@ss.`
      );
    } catch (err) {
      setErrorMsg((err as Error)?.message || 'Erreur lors de la génération Excel.');
    }
  };

  const handleShareExcelAndroid = async () => {
    setErrorMsg(null);
    try {
      const excelFile = await exportLedgerToExcelFile({
        machines,
        zones,
        records,
        spareParts,
        workLogs,
        profile,
      });
      const outcome = await shareFilesOrTextNative({
        title: 'GMAO Field Ledger — Export Excel 6 Feuilles (.xlsx)',
        text: `Export GMAO multi-feuilles (${machines.length} machines, ${records.length} rapports, ${spareParts.length} SKUs).`,
        files: [excelFile],
      });
      if (outcome.status === 'shared' || outcome.status === 'downloaded_fallback') {
        triggerHaptic('success');
        setSuccessMsg(outcome.detail);
      } else if (outcome.status === 'error') {
        setErrorMsg(outcome.detail);
      }
    } catch (err) {
      setErrorMsg((err as Error)?.message || 'Erreur lors de la génération Excel.');
    }
  };

  const handleExportAndShareFleetPdf = async () => {
    setErrorMsg(null);
    const pdfFile = generateFleetSummaryPdfFile(
      machines,
      records,
      spareParts,
      zones,
      profile
    );
    const outcome = await shareFilesOrTextNative({
      title: 'Synthèse Parc GMAO (PDF A4)',
      text: `Synthèse officielle du parc machines (${machines.length} équipements, ${records.length} rapports).`,
      files: [pdfFile],
    });
    if (outcome.status === 'shared' || outcome.status === 'downloaded_fallback') {
      triggerHaptic('success');
      setSuccessMsg(outcome.detail);
    } else if (outcome.status === 'error') {
      setErrorMsg(outcome.detail);
    }
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const parsed = await parseExcelOrCsvImportFile(file, machines, spareParts, zones);
    e.target.value = '';
    if ('error' in parsed) {
      setErrorMsg(parsed.error);
      setPendingExcelImport(null);
      return;
    }

    setPendingExcelImport({
      fileName: file.name,
      machines: parsed.machines,
      spareParts: parsed.spareParts,
      zones: parsed.zones,
      summary: parsed.summary,
      sheetNames: parsed.sheetNames,
    });
  };

  const handleConfirmExcelImport = async () => {
    if (!pendingExcelImport || !onImportExcelBatch) return;
    await onImportExcelBatch({
      machines: pendingExcelImport.machines,
      spareParts: pendingExcelImport.spareParts,
      zones: pendingExcelImport.zones,
    });
    triggerHaptic('success');
    setSuccessMsg(
      `Import Excel/CSV validé : ${pendingExcelImport.machines.length} machine(s), ${pendingExcelImport.spareParts.length} SKU(s), ${pendingExcelImport.zones.length} zone(s) fusionnées.`
    );
    setPendingExcelImport(null);
  };

  const handleExportJson = () => {
    setErrorMsg(null);
    downloadLedgerBackupJson(machines, records, auditLogs, spareParts, backupExtras);
    setSuccessMsg(
      `Sauvegarde JSON v2.3 téléchargée (${machines.length} machine(s), ${records.length} entrée(s), ${spareParts.length} SKU(s), ${auditLogs.length} événement(s) d'audit).`
    );
  };

  const handleExportEncryptedJson = async () => {
    setErrorMsg(null);
    if (exportPassword.trim().length < MIN_PASSPHRASE_LENGTH) {
      setErrorMsg(
        `Veuillez saisir un mot de passe d’au moins ${MIN_PASSPHRASE_LENGTH} caractères pour chiffrer en AES-256-GCM.`
      );
      return;
    }
    setIsEncrypting(true);
    try {
      await downloadEncryptedLedgerBackupJson(
        machines,
        records,
        auditLogs,
        exportPassword,
        spareParts,
        backupExtras
      );
      setSuccessMsg(
        `Sauvegarde chiffrée AES-256-GCM (PBKDF2-SHA256) téléchargée avec succès.`
      );
      setExportPassword('');
    } catch (err) {
      setErrorMsg((err as Error)?.message || 'Erreur lors du chiffrement AES-256-GCM.');
    } finally {
      setIsEncrypting(false);
    }
  };

  const handleNativeAndroidShare = async () => {
    setErrorMsg(null);
    const outcome = await shareLedgerBackupJson(
      machines,
      records,
      auditLogs,
      spareParts,
      backupExtras
    );
    if (outcome === 'shared') {
      setSuccessMsg('Sauvegarde partagée via le menu natif de l’appareil.');
    } else if (outcome === 'fallback_downloaded') {
      setSuccessMsg(
        `Sauvegarde JSON téléchargée (${machines.length} machine(s), ${records.length} entrée(s), ${spareParts.length} SKU(s)).`
      );
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = String(evt.target?.result || '');
      if (isEncryptedBackupJson(content)) {
        setPendingEncryptedRaw({ fileName: file.name, rawJson: content });
        setPendingImport(null);
        setDecryptPassword('');
        return;
      }

      const result = parseAndValidateBackupJson(content);
      if ('error' in result) {
        setErrorMsg(result.error);
        setPendingImport(null);
      } else {
        setPendingEncryptedRaw(null);
        setPendingImport({
          fileName: file.name,
          machines: result.machines,
          records: result.records,
          auditLogs: result.auditLogs,
          spareParts: result.spareParts,
          stockMovements: result.stockMovements,
          zones: result.zones,
          techNotes: result.techNotes,
          workLogs: result.workLogs,
          profile: result.profile,
        });
      }
    };
    reader.onerror = () => {
      setErrorMsg('Impossible de lire le fichier sélectionné.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDecryptPendingFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncryptedRaw) return;
    setErrorMsg(null);
    try {
      const decryptedJson = await decryptBackupPayloadJson(
        pendingEncryptedRaw.rawJson,
        decryptPassword
      );
      const result = parseAndValidateBackupJson(decryptedJson);
      if ('error' in result) {
        setErrorMsg(result.error);
        return;
      }
      setPendingImport({
        fileName: `${pendingEncryptedRaw.fileName} (Déchiffré AES-256-GCM)`,
        machines: result.machines,
        records: result.records,
        auditLogs: result.auditLogs,
        spareParts: result.spareParts,
        stockMovements: result.stockMovements,
        zones: result.zones,
        techNotes: result.techNotes,
        workLogs: result.workLogs,
        profile: result.profile,
      });
      setPendingEncryptedRaw(null);
      setDecryptPassword('');
    } catch (err) {
      setErrorMsg((err as Error)?.message || 'Mot de passe incorrect.');
    }
  };

  const handleConfirmImport = (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    onImportData(
      pendingImport.machines,
      pendingImport.records,
      mode,
      pendingImport.auditLogs,
      pendingImport.spareParts,
      {
        stockMovements: pendingImport.stockMovements,
        zones: pendingImport.zones,
        techNotes: pendingImport.techNotes,
        workLogs: pendingImport.workLogs,
        profile: pendingImport.profile,
      }
    );
    setSuccessMsg(
      mode === 'replace'
        ? `Base locale remplacée avec succès (${pendingImport.machines.length} machines, ${pendingImport.records.length} entrées, ${pendingImport.spareParts.length} SKUs).`
        : `Fusion horodatée (Last-Write-Wins updatedAt) effectuée à partir de « ${pendingImport.fileName} ».`
    );
    setPendingImport(null);
  };

  const handleRequestPersistClick = async () => {
    await onRequestPersistentStorage();
    triggerHaptic('light');
    setSuccessMsg('Vérification des permissions de stockage persistant Android effectuée.');
  };

  const handleToggleHaptics = () => {
    const next = !hapticsOn;
    setHapticsOn(next);
    setHapticsEnabled(next);
    if (next) {
      triggerHaptic('success');
      setSuccessMsg('Retour haptique (vibration tactile) activé.');
    } else {
      setSuccessMsg('Retour haptique désactivé.');
    }
  };

  const handleRequestNotifications = async () => {
    setErrorMsg(null);
    const permission = await requestGmaoNotificationPermission();
    setNotifStatus(getNotificationStatus());
    if (permission === 'granted') {
      triggerHaptic('success');
      setSuccessMsg('Notifications système OS autorisées (Android / iOS / Desktop).');
    } else if (permission === 'denied') {
      setErrorMsg(
        'Notifications refusées par le navigateur. Réactivez-les dans les paramètres du site.'
      );
    } else if (permission === 'unsupported') {
      setErrorMsg('Ce navigateur ne prend pas en charge les notifications système.');
    }
  };

  const handleSendPmSystemNotification = async () => {
    setErrorMsg(null);
    const body =
      overduePmCount > 0
        ? `${overduePmCount} gamme(s) préventive(s) en retard ou dues aujourd’hui sur ${machines.length} machines.`
        : `Parc nominal (${machines.length} machines) — aucune gamme PM en retard aujourd’hui.`;
    const res = await dispatchSystemNotification({
      title:
        overduePmCount > 0
          ? `GMAO Alert — ${overduePmCount} PM à exécuter`
          : 'GMAO Field Ledger — Contrôle PM',
      body,
      tag: 'gmao-pm-digest',
      url: '/?tab=preventive',
    });
    if (res.ok) {
      triggerHaptic('success');
      setSuccessMsg('Alerte système OS envoyée via le Service Worker.');
    } else {
      setErrorMsg(res.reason || 'Impossible d’envoyer la notification.');
    }
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      {errorMsg && (
        <div
          role="alert"
          className="rounded-[24px] border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-[#BE123C] flex items-center gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-[24px] border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-[#047857] flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {pendingEncryptedRaw && (
        <form
          onSubmit={handleDecryptPendingFile}
          className="bg-white border-2 border-[#B45309] rounded-[26px] p-5 shadow-md space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#B45309]">
            <Lock className="w-4 h-4" />
            <span>Sauvegarde Chiffrée AES-256-GCM Détectée</span>
          </div>
          <p className="text-xs text-slate-700">
            Saisissez le mot de passe pour déchiffrer{' '}
            <strong className="font-mono">{pendingEncryptedRaw.fileName}</strong> :
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={decryptPassword}
              onChange={(e) => setDecryptPassword(e.target.value)}
              placeholder="Mot de passe de déchiffrement..."
              aria-label="Mot de passe de déchiffrement"
              className="flex-1 min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-[#0284C7] focus:outline-none"
              required
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0369A1] text-white text-xs font-bold cursor-pointer"
            >
              Déchiffrer &amp; Vérifier
            </button>
            <button
              type="button"
              onClick={() => setPendingEncryptedRaw(null)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
            >
              Annuler
            </button>
          </div>
        </form>
      )}

      {pendingImport && (
        <div className="bg-white border-2 border-[#0284C7] rounded-[26px] p-5 shadow-md">
          <div className="mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0369A1]">
              Validation du fichier JSON avant importation (Schéma v2.2)
            </span>
            <h3 className="text-base font-bold text-slate-900 mt-0.5">
              Fichier : <span className="font-mono">{pendingImport.fileName}</span>
            </h3>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed mb-4">
            Le fichier contient{' '}
            <strong className="font-mono text-slate-900 tabular-nums">
              {pendingImport.machines.length}
            </strong>{' '}
            machine(s),{' '}
            <strong className="font-mono text-slate-900 tabular-nums">
              {pendingImport.records.length}
            </strong>{' '}
            entrée(s) technique(s) et{' '}
            <strong className="font-mono text-slate-900 tabular-nums">
              {pendingImport.spareParts.length}
            </strong>{' '}
            SKU(s) eCl@ss (arborescence BOM, gammes PM et codes ISO 14224 inclus). La fusion
            compare automatiquement l’horodatage{' '}
            <code className="font-mono">updatedAt</code> pour conserver la version la plus récente.
          </p>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleConfirmImport('merge')}
              className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#0369A1] hover:bg-[#0284C7] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Fusionner (Selon updatedAt le plus récent)
            </button>

            <button
              type="button"
              onClick={() => handleConfirmImport('replace')}
              className="min-h-[46px] px-4 py-2.5 rounded-2xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[#BE123C] text-xs font-bold transition-colors cursor-pointer"
            >
              Remplacer la base locale
            </button>

            <button
              type="button"
              onClick={() => setPendingImport(null)}
              className="min-h-[46px] px-4 py-2.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {pendingExcelImport && (
        <div className="bg-white border-2 border-[#047857] rounded-[26px] p-5 shadow-md space-y-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#047857]">
              Validation du Classeur Excel / CSV avant fusion
            </span>
            <h3 className="text-base font-bold text-slate-900 mt-0.5">
              Fichier : <span className="font-mono">{pendingExcelImport.fileName}</span>
            </h3>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {pendingExcelImport.summary}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleConfirmExcelImport}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#047857] hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              Fusionner dans la Base Locale
            </button>
            <button
              type="button"
              onClick={() => setPendingExcelImport(null)}
              className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 bg-white text-slate-600 text-xs font-semibold cursor-pointer"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* One UI Grouped Block — Routeur LAN Nexus GMAO (Snapshot Pull & Outbox IndexedDB) */}
      {onOpenLanSyncSheet && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="bg-white border border-slate-900/[0.06] rounded-[26px] p-5 shadow-2xs space-y-3.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0369A1] uppercase tracking-wider">
                <Server className="w-4 h-4 shrink-0" />
                <span>Routeur LAN Nexus GMAO (Wi-Fi Atelier)</span>
              </div>
              <h2 className="text-base font-bold text-slate-900">
                Synchronisation Directe Serveur &amp; File Outbox
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Téléchargez le parc machines et le stock live depuis l’hôte Nexus LAN, puis
                transmettez vos rapports et mouvements terrain via une file IndexedDB idempotente.
              </p>
            </div>
            <span
              className={`font-mono text-[10px] font-extrabold px-2.5 py-1 rounded-full border shrink-0 ${
                nexusLanConflictCount > 0
                  ? 'bg-rose-50 text-[#BE123C] border-rose-200'
                  : nexusLanConnected
                  ? 'bg-emerald-50 text-[#047857] border-emerald-200'
                  : 'bg-sky-50 text-[#0369A1] border-sky-200'
              }`}
            >
              {nexusLanConflictCount > 0
                ? `${nexusLanConflictCount} conflit(s)`
                : nexusLanConnected
                ? 'CONNECTÉ'
                : 'HORS SESSION'}
            </span>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-[#F8FAFC] px-3.5 py-2.5 text-[11px] text-slate-600 font-mono flex flex-wrap items-center justify-between gap-2">
            <span className="truncate">{nexusLanHostUrl || 'Origine automatique'}</span>
            <span className="font-bold text-slate-700 tabular-nums">
              {nexusLanPendingCount > 0
                ? `${nexusLanPendingCount} enveloppe(s) en file`
                : nexusLanActorLabel || 'File Outbox vide'}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenLanSyncSheet}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#0369A1] hover:bg-[#0284C7] active:scale-[0.98] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Server className="w-4 h-4 shrink-0" />
            <span>Ouvrir le Centre Routeur LAN Nexus</span>
          </button>
        </motion.div>
      )}

      {/* One UI Grouped Block — Moteur Excel (.xlsx — 6 Feuilles) & Synthèse Parc PDF (Partage Natif Android) */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="bg-white border border-slate-900/[0.06] rounded-[26px] p-5 shadow-2xs space-y-4"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#047857] uppercase tracking-wider">
            <FileSpreadsheet className="w-4 h-4" />
            <span>Moteur Excel (.XLSX 6 Feuilles) &amp; PDF A4 + Partage Android</span>
          </div>
          <h2 className="text-base font-bold text-slate-900">
            Import / Export Excel Multi-Feuilles &amp; Synthèse Parc PDF
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Génère un classeur Excel natif à 6 feuilles (
            <code className="font-mono">Machines</code>,{' '}
            <code className="font-mono">Zones_Usine</code>,{' '}
            <code className="font-mono">Interventions</code>,{' '}
            <code className="font-mono">Stock_PDR_eClass</code>,{' '}
            <code className="font-mono">Gammes_PM</code>,{' '}
            <code className="font-mono">Pointage_Tech</code>) ou un rapport PDF A4 partageable
            directement via la feuille système Android (Drive, WhatsApp, Quick Share / Wi-Fi).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handleExportExcel}
            className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#047857] hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>Télécharger Excel (.xlsx — 6 feuilles)</span>
          </button>

          <button
            type="button"
            onClick={handleShareExcelAndroid}
            className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#0369A1] hover:bg-[#0284C7] active:scale-[0.98] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>Partager Excel (Android / Drive / WhatsApp)</span>
          </button>

          <button
            type="button"
            onClick={handleExportAndShareFleetPdf}
            className="min-h-[46px] px-4 py-2.5 rounded-2xl border border-sky-200 bg-sky-50 hover:bg-sky-100 active:scale-[0.98] text-[#0369A1] text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>Exporter &amp; Partager Synthèse Parc PDF (A4)</span>
          </button>

          <div>
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleExcelFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl border border-slate-300 bg-[#F2F4F7] hover:bg-slate-200/70 active:scale-[0.98] text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#047857] shrink-0" />
              <span>Importer Fichier Excel / CSV (.xlsx, .csv)</span>
            </button>
          </div>
        </div>
      </motion.div>

      {/* One UI Grouped Block 0: Native PWA Experience, Hardware Sensors & OS Notifications */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="bg-white border border-slate-900/[0.06] rounded-[26px] p-5 shadow-2xs space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0369A1] uppercase tracking-wider">
              <Smartphone className="w-4 h-4" />
              <span>Expérience Native PWA &amp; Capteurs</span>
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Installation, Alertes OS, Haptique &amp; QR
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Mode plein écran <code className="font-mono">standalone</code>, barre système
              synchronisée Light/Dark, vibrations tactiles et scanner caméra arrière.
            </p>
          </div>

          <div className="shrink-0">
            {isInstalled ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#047857] text-[11px] font-extrabold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>PWA Installée</span>
              </span>
            ) : (
              <PWAInstallButton />
            )}
          </div>
        </div>

        {/* Native Controls Grid */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          {/* Row 1: OS System Notifications */}
          <div className="rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-[#0369A1] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900">
                    Alertes Système OS (Service Worker)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {overduePmCount > 0
                      ? `${overduePmCount} gamme(s) PM due(s) prête(s) à notifier`
                      : 'Rappels PM & ordres de travail en barre système'}
                  </div>
                </div>
              </div>
              <span
                className={`font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${
                  notifStatus.permission === 'granted'
                    ? 'bg-emerald-50 text-[#047857] border border-emerald-200'
                    : notifStatus.permission === 'denied'
                    ? 'bg-rose-50 text-[#BE123C] border border-rose-200'
                    : 'bg-slate-200/80 text-slate-700'
                }`}
              >
                {notifStatus.permission === 'granted'
                  ? 'ACTIF'
                  : notifStatus.permission === 'denied'
                  ? 'BLOQUÉ'
                  : notifStatus.supported
                  ? 'INACTIF'
                  : 'N/A'}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {notifStatus.permission !== 'granted' ? (
                <button
                  type="button"
                  onClick={handleRequestNotifications}
                  className="flex-1 min-h-[42px] px-3.5 rounded-full bg-[#0369A1] hover:bg-[#0284C7] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Activer les alertes OS</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSendPmSystemNotification}
                  className="flex-1 min-h-[42px] px-3.5 rounded-full bg-[#047857] hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>
                    {overduePmCount > 0
                      ? `Notifier ${overduePmCount} PM due(s)`
                      : 'Tester notification OS'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Haptics & QR Machine Scanner */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleToggleHaptics}
              className={`min-h-[54px] px-3 py-2.5 rounded-2xl border text-left flex items-center justify-between gap-2 transition-all active:scale-[0.98] cursor-pointer ${
                hapticsOn
                  ? 'bg-sky-50/90 border-sky-200 text-[#0369A1]'
                  : 'bg-[#F8FAFC] border-slate-200 text-slate-600'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold truncate">Haptique</div>
                <div className="text-[10px] font-mono opacity-80 truncate">
                  {hapticsOn
                    ? hapticsSupported
                      ? 'Vibrations ON'
                      : 'Activé (Mobile)'
                    : 'Désactivé'}
                </div>
              </div>
              <Vibrate className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onOpenQrScanner();
              }}
              className="min-h-[54px] px-3 py-2.5 rounded-2xl border border-slate-200 bg-[#F8FAFC] hover:bg-sky-50 text-slate-800 hover:text-[#0369A1] text-left flex items-center justify-between gap-2 transition-all active:scale-[0.98] cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold truncate">Scanner QR</div>
                <div className="text-[10px] font-mono text-slate-500 truncate">
                  Plaque machine
                </div>
              </div>
              <QrCode className="w-4 h-4 text-[#0369A1] shrink-0" />
            </button>
          </div>
        </div>
      </motion.div>

      {/* One UI Grouped Block 1: Android Persistent Local Storage Permissions */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -2 }}
        transition={{ duration: 0.36, delay: 0, ease: [0.22, 1, 0.36, 1] }}
        className="bg-white border border-slate-900/[0.06] rounded-[26px] p-5 shadow-2xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0369A1] uppercase tracking-wider">
              <HardDrive className="w-4 h-4" />
              <span>Permissions &amp; Stockage Local Android / iOS</span>
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Persistance Hors-Ligne ({storageBackend} v4)
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {storageDiagnostics.persisted ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#047857]">
                  <ShieldCheck className="w-4 h-4" />
                  Stockage persistant protégé activé : le système ne supprimera pas vos données.
                </span>
              ) : (
                <span>
                  Stockage local atomique actif avec migration de schéma v1 → v2 → v3 → v4 (machines,
                  zones usine, fiches ISO 14224, magasin eCl@ss, PDF binaires, carnet savoir-faire,
                  pointage &amp; journal d’audit). L’autorisation persistante protège IndexedDB contre
                  l’éviction automatique par le navigateur mobile.
                </span>
              )}
            </p>
            {storageDiagnostics.quotaBytes > 0 && (
              <p className="font-mono text-[11px] text-slate-500 tabular-nums pt-0.5">
                Espace utilisé : {formatBytes(storageDiagnostics.usageBytes)} / Quota alloué :{' '}
                {formatBytes(storageDiagnostics.quotaBytes)}
              </p>
            )}
          </div>

          {!storageDiagnostics.persisted && storageDiagnostics.supported && (
            <button
              type="button"
              onClick={handleRequestPersistClick}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-sky-50 border border-sky-200 text-[#0369A1] text-xs font-bold hover:bg-sky-100 active:scale-[0.98] transition-all cursor-pointer"
            >
              Autoriser Stockage Persistant
            </button>
          )}
        </div>
      </motion.div>

      {/* One UI Grouped Block 2: Export (Plain + AES-256-GCM Encrypted) & Import JSON */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.36, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
          className="bg-white border border-slate-900/[0.06] rounded-[26px] p-5 shadow-2xs flex flex-col justify-between space-y-4"
        >
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span className="font-bold text-[#0369A1] uppercase tracking-wider">
                Sauvegarde &amp; Chiffrement AES-256-GCM
              </span>
              <Download className="w-4 h-4 text-[#0369A1]" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Exporter la Base Locale (.JSON)
            </h2>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Génère une sauvegarde intégrale v2.2 incluant vos{' '}
              <strong className="font-mono tabular-nums">{machines.length}</strong> machine(s) (BOM
              IEC 81346 &amp; gammes PM),{' '}
              <strong className="font-mono tabular-nums">{records.length}</strong> fiche(s) ISO
              14224, <strong className="font-mono tabular-nums">{spareParts.length}</strong> SKU(s)
              eCl@ss et le journal d’audit LOTO.
            </p>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#0369A1] hover:bg-[#0284C7] active:scale-[0.98] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Télécharger Sauvegarde JSON Standard</span>
            </button>

            <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3 space-y-2">
              <label
                htmlFor="backup-encrypt-password"
                className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#0369A1]" />
                <span>Optionnel : Chiffrement industriel AES-256-GCM (Web Crypto)</span>
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="backup-encrypt-password"
                  type="password"
                  value={exportPassword}
                  onChange={(e) => setExportPassword(e.target.value)}
                  placeholder={`Mot de passe (min. ${MIN_PASSPHRASE_LENGTH} caract.)...`}
                  className="flex-1 min-w-0 min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-[#0284C7] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={isEncrypting}
                  onClick={handleExportEncryptedJson}
                  className="min-h-[42px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Exporter Chiffré</span>
                </button>
              </div>
            </div>

            {canShareFiles && (
              <button
                type="button"
                onClick={handleNativeAndroidShare}
                className="w-full min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 bg-[#F2F4F7] hover:bg-slate-200/70 active:scale-[0.98] text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-[#0369A1]" />
                <span>Partager via Android (WhatsApp / Drive)</span>
              </button>
            )}
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.36, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="bg-white border border-slate-900/[0.06] rounded-[26px] p-5 shadow-2xs flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span className="font-bold text-[#047857] uppercase tracking-wider">
                Restauration &amp; Fusion Horodatée
              </span>
              <Upload className="w-4 h-4 text-[#047857]" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Importer un Fichier (.JSON / AES-256)
            </h2>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Accepte les sauvegardes JSON standard (v1.0, v2.0, v2.1, v2.2) ainsi que les
              enveloppes chiffrées AES-256-GCM avec fusion intelligente selon{' '}
              <code className="font-mono font-semibold">updatedAt</code>.
            </p>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border border-slate-300 bg-[#F2F4F7] hover:bg-slate-200/70 active:scale-[0.98] text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <FileJson className="w-4 h-4 text-[#0369A1]" />
              <span>Sélectionner un fichier JSON (Clair ou Chiffré)</span>
            </button>
          </div>
        </motion.div>
      </div>

      {/* One UI Grouped Block 3: Immutable Audit Trail (LOTO, Approvals, Revisions, Modifications) */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -2 }}
        transition={{ duration: 0.36, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
        className="bg-white border border-slate-900/[0.06] rounded-[26px] p-5 shadow-2xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#0369A1]" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Journal d’Audit Immuable (LOTO, Approbations &amp; Traçabilité)
            </h2>
          </div>
          <span className="font-mono text-xs font-bold text-slate-500 tabular-nums">
            {auditLogs.length} événement(s)
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-500">Aucun événement enregistré.</p>
        ) : (
          <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
            {auditLogs.slice(0, 30).map((entry) => (
              <div
                key={entry.id}
                className="rounded-2xl border border-slate-100 bg-[#F8FAFC] px-3.5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-extrabold text-[#0369A1]">
                      {entry.targetCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-800">{entry.actor}</span>
                  </div>
                  <p className="text-slate-600 leading-snug">{entry.summary}</p>
                </div>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                  {formatDateTimeFR(entry.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </motion.div>

      {/* Reference Data Reset Block — G8-L2: locked when mounted/connected to Nexus GMAO */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -2 }}
        transition={{ duration: 0.36, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="bg-white border border-slate-900/[0.06] rounded-[26px] p-5 shadow-2xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <Database className="w-4 h-4 text-[#0369A1]" />
              <span>Jeu de Données de Référence Industrielle</span>
            </div>
            <p className="text-xs text-slate-500">
              Inclut <span className="font-mono font-semibold text-slate-700">ELV-06 (11/11/2026)</span>,{' '}
              <span className="font-mono font-semibold text-slate-700">PRM-11</span> et{' '}
              <span className="font-mono font-semibold text-slate-700">POI-04</span>.
            </p>
          </div>

          {isNexusManaged || nexusLanConnected ? (
            <div
              data-testid="backup-nexus-managed-lock"
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold"
            >
              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <span>
                Géré par Nexus GMAO (mode connecté) — démo et réinitialisation usine verrouillées ici.
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {!confirmSeedReset ? (
                <button
                  type="button"
                  data-testid="btn-restore-seed"
                  onClick={() => setConfirmSeedReset(true)}
                  className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 bg-[#F2F4F7] hover:bg-slate-200/70 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Restaurer exemples (ELV-06)</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="btn-confirm-restore-seed"
                    onClick={() => {
                      onRestoreSeedData();
                      setConfirmSeedReset(false);
                      setSuccessMsg('Données de référence restaurées.');
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#BE123C] text-white text-xs font-bold cursor-pointer"
                  >
                    Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmSeedReset(false)}
                    className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 bg-white text-slate-600 text-xs font-semibold cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              )}

              {onClearEmptyFactory && !confirmEmptyFactory && (
                <button
                  type="button"
                  data-testid="btn-empty-factory"
                  onClick={() => setConfirmEmptyFactory(true)}
                  className="min-h-[44px] px-4 py-2 rounded-2xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[#BE123C] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>Base usine vide (0 données)</span>
                </button>
              )}

              {onClearEmptyFactory && confirmEmptyFactory && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="btn-confirm-empty-factory"
                    onClick={async () => {
                      await onClearEmptyFactory();
                      setConfirmEmptyFactory(false);
                      setSuccessMsg(
                        'Base usine vidée (0 machines, 0 fiches, 0 SKUs) — Aucune réinjection au rechargement.'
                      );
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#BE123C] text-white text-xs font-bold cursor-pointer"
                  >
                    Confirmer 0 données
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmEmptyFactory(false)}
                    className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 bg-white text-slate-600 text-xs font-semibold cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};
