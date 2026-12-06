import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MachineDocumentMeta } from '../domain/types';
import { loadMachineDocumentRecordById } from '../storage/db';
import { renderPdfPageToCanvas } from '../utils/documentEngine';
import {
  shareFilesOrTextNative,
  triggerDirectFileDownload,
} from '../platform/nativeBridge';

interface PdfViewerModalProps {
  docMeta: MachineDocumentMeta | null;
  machineCode?: string;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

export const PdfViewerModal: React.FC<PdfViewerModalProps> = ({
  docMeta,
  machineCode,
  onClose,
  onNotify,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfBuffer, setPdfBuffer] = useState<ArrayBuffer | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [zoomScale, setZoomScale] = useState(1.25);
  const [isLoading, setIsLoading] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showExtractedText, setShowExtractedText] = useState(false);

  useEffect(() => {
    let active = true;
    if (!docMeta) {
      setPdfBuffer(null);
      setPdfBlob(null);
      return;
    }

    setIsLoading(true);
    setRenderError(null);
    setPageNumber(1);
    setTotalPages(Math.max(1, docMeta.pageCount || 1));

    loadMachineDocumentRecordById(docMeta.id)
      .then(async (record) => {
        if (!active) return;
        if (!record || !record.blob) {
          setRenderError('Fichier binaire PDF introuvable dans le stockage local IndexedDB.');
          setIsLoading(false);
          return;
        }
        setPdfBlob(record.blob);
        const ab = await record.blob.arrayBuffer();
        if (!active) return;
        setPdfBuffer(ab);
      })
      .catch((err) => {
        if (!active) return;
        setRenderError(
          err instanceof Error ? err.message : 'Erreur de lecture du PDF local.'
        );
        setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [docMeta]);

  useEffect(() => {
    let active = true;
    if (!pdfBuffer || !canvasRef.current) return;

    setIsLoading(true);
    setRenderError(null);

    renderPdfPageToCanvas(pdfBuffer.slice(0), pageNumber, canvasRef.current, zoomScale)
      .then((res) => {
        if (!active) return;
        setTotalPages(Math.max(1, res.totalPages));
        setIsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setRenderError(
          err instanceof Error
            ? err.message
            : 'Impossible de rendre cette page PDF sur le canevas.'
        );
        setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [pdfBuffer, pageNumber, zoomScale]);

  if (!docMeta) return null;

  const handleNativeShare = async () => {
    if (!pdfBlob) return;
    const file = new File([pdfBlob], docMeta.fileName || `${docMeta.title}.pdf`, {
      type: 'application/pdf',
    });
    const res = await shareFilesOrTextNative({
      title: `${machineCode ? `[${machineCode}] ` : ''}${docMeta.title}`,
      text: `Document technique PDF : ${docMeta.title} (${docMeta.category})`,
      files: [file],
    });
    if (res.method === 'WEB_SHARE_FILES' || res.method === 'WEB_SHARE_TEXT') {
      onNotify?.('Document PDF partagé via le système.');
    } else if (res.method === 'DOWNLOAD_FALLBACK') {
      onNotify?.('Fichier PDF téléchargé sur l’appareil.');
    }
  };

  const handleDownload = () => {
    if (!pdfBlob) return;
    const file = new File([pdfBlob], docMeta.fileName || `${docMeta.title}.pdf`, {
      type: 'application/pdf',
    });
    triggerDirectFileDownload(file);
    onNotify?.(`PDF « ${file.name} » téléchargé.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Lecteur PDF ${docMeta.title}`}
    >
      <div className="w-full max-w-[430px] h-[92dvh] bg-white rounded-t-[28px] border-t border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Top handle & header */}
        <div className="px-4 pt-3 pb-2.5 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-2.5" />
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                {machineCode && (
                  <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white font-mono text-[10px] font-bold">
                    {machineCode}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 text-[10px] font-bold">
                  {docMeta.category}
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  {Math.max(1, Math.round(docMeta.sizeBytes / 1024))} Ko
                </span>
              </div>
              <h3 className="text-sm font-extrabold text-slate-900 truncate mt-1">
                {docMeta.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-200/80 text-slate-700 flex items-center justify-center hover:bg-slate-300 shrink-0"
              aria-label="Fermer le lecteur PDF"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Toolbar: Page navigation + Zoom + Extracted Text toggle */}
          <div className="flex items-center justify-between gap-1.5 mt-2.5 pt-2 border-t border-slate-200/80">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={pageNumber <= 1}
                onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700 disabled:opacity-40"
                title="Page précédente"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-mono text-[11px] font-bold text-slate-800">
                P. {pageNumber} / {totalPages}
              </span>
              <button
                type="button"
                disabled={pageNumber >= totalPages}
                onClick={() => setPageNumber((p) => Math.min(totalPages, p + 1))}
                className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700 disabled:opacity-40"
                title="Page suivante"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoomScale((z) => Math.max(0.85, Number((z - 0.25).toFixed(2))))}
                className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700"
                title="Zoom -"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] font-mono font-bold text-slate-600 px-1">
                {Math.round(zoomScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoomScale((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700"
                title="Zoom +"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {docMeta.extractedSnippet && (
                <button
                  type="button"
                  onClick={() => setShowExtractedText((v) => !v)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 ${
                    showExtractedText
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  <FileText className="w-3 h-3" />
                  Texte
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Extracted text drawer if toggled */}
        {showExtractedText && docMeta.extractedSnippet && (
          <div className="px-4 py-2.5 bg-amber-50/90 border-b border-amber-200 text-xs text-slate-800 max-h-32 overflow-y-auto shrink-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 mb-1">
              Aperçu du texte indexé depuis le PDF :
            </div>
            <p className="text-[11px] leading-relaxed font-mono whitespace-pre-wrap">
              {docMeta.extractedSnippet}
            </p>
          </div>
        )}

        {/* Canvas viewport */}
        <div className="flex-1 overflow-auto bg-slate-900/95 p-3 flex items-start justify-center relative">
          {isLoading && (
            <div className="absolute inset-0 bg-slate-900/60 flex flex-col items-center justify-center gap-2 z-10 text-white">
              <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
              <span className="text-xs font-semibold">Rendu PDF en cours...</span>
            </div>
          )}
          {renderError ? (
            <div className="my-auto p-4 rounded-2xl bg-rose-950/90 border border-rose-700 text-rose-100 text-xs text-center max-w-xs">
              <p className="font-bold mb-1">Aperçu canevas indisponible</p>
              <p className="text-[11px] opacity-90">{renderError}</p>
              {docMeta.extractedSnippet && (
                <p className="mt-2 p-2 rounded-lg bg-slate-900 text-left font-mono text-[10px] text-slate-200">
                  {docMeta.extractedSnippet}
                </p>
              )}
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              className="max-w-full h-auto rounded-lg shadow-xl bg-white"
            />
          )}
        </div>

        {/* Bottom Android Share & Download bar */}
        <div className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleNativeShare}
            className="flex-1 py-2.5 px-3 rounded-xl bg-blue-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm hover:bg-blue-700 active:scale-[0.99]"
          >
            <Share2 className="w-4 h-4" />
            Partager PDF (Android / Drive / WhatsApp)
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="py-2.5 px-3 rounded-xl bg-slate-100 text-slate-800 border border-slate-200 font-bold text-xs flex items-center justify-center gap-1 hover:bg-slate-200"
          >
            <Download className="w-4 h-4" />
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
};
