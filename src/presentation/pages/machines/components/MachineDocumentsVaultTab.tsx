import { useMemo, useRef, useState } from 'react';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { usePermission } from '../../../components/common/PermissionGate';
import {
  formatDocumentSize,
  validateMachineDocumentUpload,
} from '../../../../domain/documents/machineDocumentValidator';
import type {
  IMachineDocument,
  MachineDocumentCategory,
} from '../../../../types/operationalExcellence';
import {
  FileText,
  Upload,
  Trash2,
  Download,
  Eye,
  AlertTriangle,
  CheckCircle2,
  X,
  Image as ImageIcon,
} from 'lucide-react';

interface MachineDocumentsVaultTabProps {
  machineCode: string;
}

const CATEGORY_LABELS: Record<MachineDocumentCategory, string> = {
  NOTICE: 'Notice / Manuel',
  SCHEMA_ELEC: 'Schéma Électrique',
  HYDRAULIQUE: 'Hydraulique / Pneu.',
  CERTIFICAT: 'Certificat / Conformité',
  PROCEDURE: 'Mode Opératoire / LOTO',
  AUTRE: 'Autre Document',
};

export default function MachineDocumentsVaultTab({
  machineCode,
}: MachineDocumentsVaultTabProps) {
  const canEditMachine = usePermission('machine.edit');
  const canEditEquipment = usePermission('equipment.edit');
  const canDeleteMachine = usePermission('machine.delete');
  const canDeleteEquipment = usePermission('equipment.delete');
  const canUploadDocument = canEditMachine || canEditEquipment;
  const canDeleteDocument = canDeleteMachine || canDeleteEquipment;
  const machineDocuments = useGmaoStore((s) => s.machineDocuments) || [];
  const handleAddMachineDocument = useGmaoStore((s) => s.handleAddMachineDocument);
  const handleDeleteMachineDocument = useGmaoStore((s) => s.handleDeleteMachineDocument);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MachineDocumentCategory>('NOTICE');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<IMachineDocument | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const docsForMachine = useMemo(() => {
    const target = machineCode.trim().toUpperCase();
    return machineDocuments
      .filter((d) => String(d.machineCode || '').trim().toUpperCase() === target)
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
  }, [machineDocuments, machineCode]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const preCheck = validateMachineDocumentUpload({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        dataUrl,
        title,
      });
      if (!preCheck.valid) {
        setErrorMsg(preCheck.error || 'Fichier rejeté par la politique de sécurité.');
        return;
      }
      const res = handleAddMachineDocument({
        machineCode,
        title: title.trim() || preCheck.sanitizedTitle,
        category,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        dataUrl,
        notes: notes.trim() || undefined,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Impossible d’enregistrer ce document.');
      } else {
        setTitle('');
        setNotes('');
        setSuccessMsg(`Document "${res.document?.title}" archivé dans le coffre technique.`);
        setTimeout(() => setSuccessMsg(null), 4000);
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.onerror = () => {
      setErrorMsg('Erreur de lecture du fichier sélectionné.');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
            Coffre Technique — Notices, Schémas & Certificats ({docsForMachine.length})
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Stockage local sécurisé IndexedDB (PDF, PNG, JPEG, WEBP — max 3 Mo par fichier)
          </p>
        </div>
      </div>

      {/* Upload Panel */}
      {canUploadDocument && (
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Titre du document (optionnel)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex : Schéma électrique armoire principale"
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Catégorie technique
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MachineDocumentCategory)}
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              >
                {(Object.keys(CATEGORY_LABELS) as MachineDocumentCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Remarque / Indice révision
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex : Rév. B — 2026"
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              aria-label="Sélectionner un document technique PDF ou image"
              className="text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-600 file:text-white hover:file:bg-blue-700 file:cursor-pointer"
            />
            <span className="inline-flex items-center gap-1 text-[10.5px] text-slate-500">
              <Upload className="w-3.5 h-3.5" />
              Sélectionnez un fichier pour l’archiver immédiatement
            </span>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>
      )}

      {/* Inline Preview Pane */}
      {previewDoc && (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-500/40 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
          <div className="px-4 py-2.5 bg-blue-50/70 dark:bg-blue-950/40 border-b border-blue-200/70 dark:border-blue-500/30 flex items-center justify-between gap-2">
            <div className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate">
              Aperçu : {previewDoc.title} ({previewDoc.fileName})
            </div>
            <button
              type="button"
              onClick={() => setPreviewDoc(null)}
              className="p-1 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900 text-slate-600 dark:text-slate-300 cursor-pointer"
              aria-label="Fermer l'aperçu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-3 bg-slate-100/70 dark:bg-slate-950 flex items-center justify-center">
            {previewDoc.mimeType.startsWith('image/') ? (
              <img
                src={previewDoc.dataUrl}
                alt={previewDoc.title}
                className="max-h-[420px] rounded-xl object-contain shadow-xs"
              />
            ) : (
              <iframe
                title={previewDoc.title}
                src={previewDoc.dataUrl}
                className="w-full h-[420px] rounded-xl border border-slate-200 bg-white"
              />
            )}
          </div>
        </div>
      )}

      {/* Documents List */}
      {docsForMachine.length === 0 ? (
        <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-400">
          Aucun document technique archivé pour cette machine. Ajoutez vos notices PDF, schémas électriques ou certificats ci-dessus.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900 shadow-2xs">
          {docsForMachine.map((doc) => {
            const isPdf = doc.mimeType === 'application/pdf';
            return (
              <div
                key={doc.id}
                className="p-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                      isPdf
                        ? 'bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
                        : 'bg-sky-50 text-sky-600 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30'
                    }`}
                  >
                    {isPdf ? <FileText className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900 dark:text-slate-100 text-xs truncate">
                        {doc.title}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30">
                        {CATEGORY_LABELS[doc.category] || doc.category}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5 font-mono">
                      <span className="truncate max-w-[220px]">{doc.fileName}</span>
                      <span>•</span>
                      <span>{formatDocumentSize(doc.sizeBytes)}</span>
                      <span>•</span>
                      <span>{doc.uploadedAt.slice(0, 10)} ({doc.uploadedBy})</span>
                    </div>
                    {doc.notes && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{doc.notes}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(previewDoc?.id === doc.id ? null : doc)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Voir</span>
                  </button>
                  <a
                    href={doc.dataUrl}
                    download={doc.fileName}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 text-[11px] font-bold transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Télécharger</span>
                  </a>
                  {canDeleteDocument && (
                    <button
                      type="button"
                      aria-label={`Supprimer ${doc.title}`}
                      onClick={() => {
                        if (previewDoc?.id === doc.id) setPreviewDoc(null);
                        handleDeleteMachineDocument(doc.id);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
