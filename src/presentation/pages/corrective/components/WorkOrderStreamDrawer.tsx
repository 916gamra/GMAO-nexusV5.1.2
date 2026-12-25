import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cloud,
  CloudOff,
  Image as ImageIcon,
  MessageSquare,
  PackageCheck,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useModalDialogA11y } from '../../../hooks/useModalDialogA11y';
import type { CorrectiveInterventionItem } from '../../../../types/store';
import type {
  AppendWorkOrderStreamInput,
  AppendWorkOrderStreamResult,
  WorkOrderStreamEntry,
  WorkOrderStreamEntryType,
} from '../../../../types/workOrderStream';
import {
  resolveWorkOrderMediaObjectUrl,
  saveAndSyncWorkOrderPhoto,
} from '../../../../services/workOrderMediaClient';

export interface WorkOrderStreamDrawerProps {
  bt: CorrectiveInterventionItem | null;
  canWrite: boolean;
  onClose: () => void;
  onAppendEntry: (
    btId: string | number,
    input: AppendWorkOrderStreamInput
  ) => AppendWorkOrderStreamResult;
  showToast?: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

function formatStreamDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} · ${hh}:${min}`;
}

function StreamPhotoThumb({
  entry,
  onOpenLightbox,
}: {
  entry: WorkOrderStreamEntry;
  onOpenLightbox: (url: string, label: string) => void;
}) {
  const attachment = entry.attachment;
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    if (!attachment?.mediaId) return undefined;

    setLoadFailed(false);
    resolveWorkOrderMediaObjectUrl(attachment.mediaId, attachment.mimeType)
      .then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setObjectUrl(url);
        if (!url) setLoadFailed(true);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [attachment?.mediaId, attachment?.mimeType]);

  if (!attachment) return null;

  const photoKindLabel = entry.type === 'PHOTO_BEFORE' ? 'Photo Avant' : 'Photo Après';
  const kb = Math.max(1, Math.round((attachment.sizeBytes || 0) / 1024));

  if (loadFailed || !objectUrl) {
    return (
      <div className="mt-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-3 flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
        <ImageIcon className="w-4 h-4 shrink-0 text-slate-400" />
        <div className="min-w-0">
          <div className="font-semibold text-slate-700 dark:text-slate-200">
            {photoKindLabel} ({kb} Ko)
          </div>
          <div className="text-[11px] truncate">
            {loadFailed
              ? 'Aperçu local indisponible hors-ligne sur cet appareil'
              : 'Chargement depuis le coffre local…'}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-1">
      <button
        type="button"
        onClick={() => onOpenLightbox(objectUrl, `${photoKindLabel} — ${entry.body || ''}`)}
        className="group relative block w-full max-w-[260px] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
      >
        <img
          src={objectUrl}
          alt={entry.attachment.caption || photoKindLabel}
          referrerPolicy="no-referrer"
          onError={() => setLoadFailed(true)}
          className="w-full h-36 object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent px-2.5 py-1.5 flex items-center justify-between text-[10.5px] font-semibold text-white">
          <span>{photoKindLabel}</span>
          <span className="font-mono tabular-nums opacity-90">{kb} Ko</span>
        </div>
      </button>
      <div className="flex items-center gap-2 text-[10.5px] text-slate-500 dark:text-slate-400">
        {attachment.uploadedToLan ? (
          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
            <Cloud className="w-3 h-3" />
            <span>Synchronisée LAN</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
            <CloudOff className="w-3 h-3" />
            <span>Coffre local IndexedDB</span>
          </span>
        )}
        {attachment.width && attachment.height ? (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {attachment.width}×{attachment.height}
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}

export default function WorkOrderStreamDrawer({
  bt,
  canWrite,
  onClose,
  onAppendEntry,
  showToast,
}: WorkOrderStreamDrawerProps) {
  const drawerRef = useRef<HTMLDivElement>(null);
  const beforeInputRef = useRef<HTMLInputElement>(null);
  const afterInputRef = useRef<HTMLInputElement>(null);

  useModalDialogA11y({
    open: Boolean(bt),
    onClose,
    dialogRef: drawerRef,
  });

  const [commentText, setCommentText] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; label: string } | null>(null);

  useEffect(() => {
    setCommentText('');
    setUploadError(null);
    setLightbox(null);
  }, [bt?.id]);

  if (!bt) return null;

  const btId = String(bt.id || bt.num_bt || '');
  const btCode = String(bt.num_bt || bt.id || 'BT');
  const entries: WorkOrderStreamEntry[] = Array.isArray(bt.work_order_stream)
    ? [...bt.work_order_stream].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
    : [];

  const handleSubmitComment = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || !canWrite) return;
    const res = onAppendEntry(btId, {
      type: 'COMMENT',
      body: trimmed,
    });
    if (res.valid) {
      setCommentText('');
      showToast?.(`Note ajoutée au journal de ${btCode}`, 'success');
    } else if (res.reason) {
      showToast?.(res.reason, 'warning');
    }
  };

  const handlePhotoSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
    entryType: Extract<WorkOrderStreamEntryType, 'PHOTO_BEFORE' | 'PHOTO_AFTER'>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !canWrite) return;

    setIsUploading(true);
    setUploadError(null);
    try {
      const defaultCaption =
        entryType === 'PHOTO_BEFORE'
          ? 'Photo constat avant intervention'
          : 'Photo résultat après intervention';
      const customCaption = commentText.trim() || defaultCaption;

      const saved = await saveAndSyncWorkOrderPhoto(file, customCaption);
      if (saved.localObjectUrl) {
        URL.revokeObjectURL(saved.localObjectUrl);
      }

      const res = onAppendEntry(btId, {
        type: entryType,
        body: customCaption,
        attachment: saved.attachment,
      });

      if (res.valid) {
        setCommentText('');
        showToast?.(
          `${entryType === 'PHOTO_BEFORE' ? 'Photo Avant' : 'Photo Après'} enregistrée (${Math.max(
            1,
            Math.round(saved.attachment.sizeBytes / 1024)
          )} Ko WebP).`,
          'success'
        );
      } else if (res.reason) {
        setUploadError(res.reason);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erreur lors de l'ajout de la photo.";
      setUploadError(msg);
      showToast?.(msg, 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const renderEntryIcon = (type: WorkOrderStreamEntryType) => {
    if (type === 'PDR_UNBLOCKED') {
      return <PackageCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
    }
    if (type === 'WARRANTY_NOTE') {
      return <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
    }
    if (type === 'PHOTO_BEFORE' || type === 'PHOTO_AFTER') {
      return <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
    }
    if (type === 'STATUS_CHANGE') {
      return <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
    }
    return <MessageSquare className="w-4 h-4 text-slate-600 dark:text-slate-300" />;
  };

  const entryTypeLabel = (type: WorkOrderStreamEntryType): string => {
    switch (type) {
      case 'PDR_UNBLOCKED':
        return 'Déblocage PDR';
      case 'PHOTO_BEFORE':
        return 'Photo Avant';
      case 'PHOTO_AFTER':
        return 'Photo Après';
      case 'WARRANTY_NOTE':
        return 'Garantie / SAV';
      case 'STATUS_CHANGE':
        return 'Changement de statut';
      default:
        return 'Note atelier';
    }
  };

  return (
    <div
      ref={drawerRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Journal & Photos — ${btCode}`}
      data-testid="work-order-stream-drawer"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Fermer le journal du Bon de Travail"
        onClick={onClose}
        className="flex-1 bg-transparent border-0 p-0 m-0 cursor-default"
      />

      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl h-full flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                Journal &amp; Photos — {btCode}
              </h3>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {bt.code_machine || 'Machine'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{bt.anomalie || 'Intervention corrective'}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Fermer le tiroir Journal & Photos"
            onClick={onClose}
            className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Chronological Timeline */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {entries.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <div className="nexus-icon-box w-11 h-11 rounded-2xl mx-auto flex items-center justify-center">
                <Camera className="w-5 h-5 text-slate-400" />
              </div>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Aucune note ou photo sur ce Bon de Travail
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                Ajoutez une observation terrain ou des photos Avant / Après (compressées automatiquement en WebP hors-ligne).
              </p>
            </div>
          ) : (
            <ol className="divide-y divide-slate-200/80 dark:divide-slate-800">
              {entries.map((entry) => (
                <li
                  key={entry.id}
                  data-testid={`work-order-stream-entry-${entry.type}`}
                  className="py-3.5 first:pt-0 last:pb-0 flex items-start gap-3"
                >
                  <div className="nexus-icon-box w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5">
                    {renderEntryIcon(entry.type)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {entry.authorName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {entryTypeLabel(entry.type)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatStreamDate(entry.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                      {entry.body}
                    </p>
                    {entry.attachment && (
                      <StreamPhotoThumb
                        entry={entry}
                        onOpenLightbox={(url, label) => setLightbox({ url, label })}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Composer + Before/After WebP Uploader */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 space-y-3 shrink-0">
          {!canWrite ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-1">
              Profil en lecture seule — ajout de commentaires et photos désactivé.
            </p>
          ) : (
            <>
              {uploadError && (
                <div
                  role="alert"
                  className="px-3 py-2 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 font-medium"
                >
                  {uploadError}
                </div>
              )}

              <form onSubmit={handleSubmitComment} className="space-y-2.5">
                <textarea
                  rows={2}
                  data-testid="work-order-stream-comment-input"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Observation atelier, pièce inspectée, ou légende photo..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-hidden focus:border-blue-500 resize-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      ref={beforeInputRef}
                      type="file"
                      accept="image/webp,image/jpeg,image/png"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handlePhotoSelected(e, 'PHOTO_BEFORE')}
                    />
                    <input
                      ref={afterInputRef}
                      type="file"
                      accept="image/webp,image/jpeg,image/png"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handlePhotoSelected(e, 'PHOTO_AFTER')}
                    />
                    <button
                      type="button"
                      disabled={isUploading}
                      data-testid="work-order-stream-photo-before-btn"
                      onClick={() => beforeInputRef.current?.click()}
                      className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Camera className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Photo Avant</span>
                    </button>
                    <button
                      type="button"
                      disabled={isUploading}
                      data-testid="work-order-stream-photo-after-btn"
                      onClick={() => afterInputRef.current?.click()}
                      className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Camera className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Photo Après</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={isUploading || !commentText.trim()}
                    data-testid="work-order-stream-send-btn"
                    className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isUploading ? 'Compression…' : 'Publier'}</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Photo Lightbox */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.label}
          className="fixed inset-0 z-60 bg-slate-950/90 flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="Fermer l'aperçu photo"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightbox.url}
            alt={lightbox.label}
            referrerPolicy="no-referrer"
            className="max-h-[82vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
          <p className="mt-3 text-xs text-slate-200 font-medium text-center max-w-xl">
            {lightbox.label}
          </p>
        </div>
      )}
    </div>
  );
}
