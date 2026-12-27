import { useState, type Dispatch, type SetStateAction } from 'react';
import { CheckCircle2, Layers, Package, Plus, Trash2 } from 'lucide-react';
import {
  ISO14224_SUBSYSTEMS,
  type Iso14224SubsystemCode,
} from '../../../../domain/corrective/iso14224FailureCatalog';
import { useWorkspaceProfile } from '../../../../core/workspace/workspaceProfile';
import type {
  LiveInterventionFormState,
  LivePieceUsedItem,
  LiveRankedStockItem,
} from '../hooks/useInterventionLiveController';

interface InterventionLivePdrStepProps {
  formState: LiveInterventionFormState;
  setFormState: Dispatch<SetStateAction<LiveInterventionFormState>>;
  pdrSearch: string;
  setPdrSearch: Dispatch<SetStateAction<string>>;
  showPdrList: boolean;
  setShowPdrList: Dispatch<SetStateAction<boolean>>;
  matchedStockItems: LiveRankedStockItem[];
  handleSelectPdr: (item: LiveRankedStockItem) => void;
  handleAddPieceToList: () => void;
  handleRemovePieceFromList: (refToRemove: string) => void;
  machineCode?: string;
  canCaptureBomInLive?: boolean;
  activeMachineBomRefs?: Set<string>;
  onCapturePdrToBom?: (piece: {
    ref: string;
    designation?: string;
    quantite?: number;
    unite?: string;
    subsystem_code?: Iso14224SubsystemCode | '';
  }) => boolean;
}

export function InterventionLivePdrStep({
  formState,
  setFormState,
  pdrSearch,
  setPdrSearch,
  showPdrList,
  setShowPdrList,
  matchedStockItems,
  handleSelectPdr,
  handleAddPieceToList,
  handleRemovePieceFromList,
  machineCode,
  canCaptureBomInLive = false,
  activeMachineBomRefs,
  onCapturePdrToBom,
}: InterventionLivePdrStepProps) {
  const workspaceProfile = useWorkspaceProfile();
  const showStockInventory = workspaceProfile.moduleVisibility.showStockInventory;
  const [bomSubsystemOverride, setBomSubsystemOverride] = useState<Iso14224SubsystemCode | ''>('');
  const effectiveBomSubsys = (bomSubsystemOverride || formState.subsystem_code || '') as
    | Iso14224SubsystemCode
    | '';

  const isRefInBom = (ref: string): boolean => {
    const clean = String(ref || '').trim().toUpperCase();
    return Boolean(clean && activeMachineBomRefs?.has(clean));
  };

  return (
    <div className="p-4 rounded-2xl bg-cyan-50/50 border border-cyan-200/80 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black uppercase tracking-wider text-cyan-950 flex items-center gap-1.5">
          <Package className="w-4 h-4 text-cyan-700" />
          Pièce de Rechange Utilisée (Col L) &amp; Sortie Magasin
        </span>
        <span className="text-[10px] font-mono text-cyan-800 bg-cyan-100 px-2 py-0.5 rounded-full font-bold">
          {showStockInventory ? 'Liaison Stock_Actuel' : 'Traçabilité PDR Terrain'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Search PDR in Stock */}
        <div className="relative sm:col-span-2">
          <label className="block text-[10.5px] font-bold text-slate-600 uppercase mb-1">
            Rechercher Article PDR au Magasin
          </label>
          <input
            type="text"
            value={pdrSearch}
            onChange={(e) => {
              setPdrSearch(e.target.value);
              setShowPdrList(true);
            }}
            onFocus={() => setShowPdrList(true)}
            placeholder="Ex: ROULEMENT, COURROIE, CAPTEUR..."
            className="w-full py-2 px-3 text-xs font-medium rounded-xl border border-cyan-200 bg-white focus:border-cyan-400 focus:outline-hidden transition"
          />

          {showPdrList && matchedStockItems.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 z-40 bg-white rounded-2xl border border-cyan-200 shadow-xl max-h-48 overflow-y-auto p-2 space-y-1">
              {matchedStockItems.map((item) => {
                const itemRef = String(item.ref || item.code_article || '');
                const itemDesig = String(item.designation || item.nom || '');
                const dispo = Number(item.stockActuel ?? item.stock_actuel ?? item.quantite ?? 0);
                return (
                  <button
                    key={itemRef}
                    type="button"
                    onClick={() => handleSelectPdr(item)}
                    className="w-full text-left p-2 text-xs rounded-lg hover:bg-cyan-50 text-slate-800 cursor-pointer font-medium transition flex items-center justify-between"
                  >
                    <div className="min-w-0 pr-2 flex items-center gap-1.5 flex-wrap">
                      {item.isBomRecommended && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-mono font-bold text-[10px] shrink-0">
                          ★ {item.bomSourceLabel || 'BOM'}
                        </span>
                      )}
                      <span className="font-mono font-bold text-cyan-900">{itemRef}</span>
                      <span className="text-slate-600 truncate">{itemDesig}</span>
                    </div>
                    {showStockInventory && (
                      <span
                        className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded border shrink-0 ${
                          dispo > 0
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            : 'text-rose-700 bg-rose-50 border-rose-200'
                        }`}
                      >
                        Dispo: {dispo}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Real-time Selected PDR Confirmation & Stock Badge + Wave 3 Bottom-Up BOM Capture */}
          {formState.pdr_ref && (
            <div className="mt-2 p-2.5 rounded-xl bg-cyan-50/70 border border-cyan-200 text-xs space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono font-bold text-cyan-950 bg-white px-2 py-0.5 rounded border border-cyan-300 shrink-0">
                    {formState.pdr_ref}
                  </span>
                  <span className="font-semibold text-slate-800 truncate">
                    {formState.pdr_designation}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {showStockInventory && (
                    <span
                      className={`font-mono font-bold text-[11px] px-2 py-0.5 rounded border ${
                        Number(formState.pdr_quantite) > Number(formState.pdr_stock_actuel)
                          ? 'bg-amber-100 text-amber-900 border-amber-300'
                          : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                      }`}
                    >
                      Stock: {formState.pdr_stock_actuel ?? 0}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setFormState((prev) => ({
                        ...prev,
                        pdr_ref: '',
                        pdr_designation: '',
                        pdr_stock_actuel: undefined,
                      }));
                      setPdrSearch('');
                    }}
                    className="text-[11px] text-slate-400 hover:text-rose-600 font-bold underline cursor-pointer"
                  >
                    Effacer
                  </button>
                </div>
              </div>

              {canCaptureBomInLive && typeof onCapturePdrToBom === 'function' && (
                <div
                  data-testid="live-bottomup-bom-bar"
                  className="pt-2 border-t border-cyan-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  {isRefInBom(formState.pdr_ref) ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Déjà référencée dans le BOM Nexus de {machineCode || 'la machine'}</span>
                    </span>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Layers className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                        <span className="text-[11px] font-semibold text-slate-700">
                          Hors BOM {machineCode || ''} · Sous-système IEC 81346 :
                        </span>
                        <select
                          data-testid="live-bom-subsystem-select"
                          value={effectiveBomSubsys}
                          onChange={(e) =>
                            setBomSubsystemOverride(e.target.value as Iso14224SubsystemCode | '')
                          }
                          className="py-1 px-2 rounded-lg border border-blue-200 bg-white font-mono text-[10.5px] font-bold text-slate-800 focus:outline-hidden focus:border-blue-500"
                        >
                          <option value="">Auto (Détection)</option>
                          {ISO14224_SUBSYSTEMS.map((sub) => (
                            <option key={sub.code} value={sub.code}>
                              {sub.code} — {sub.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        data-testid="live-capture-bom-btn"
                        onClick={() =>
                          onCapturePdrToBom({
                            ref: formState.pdr_ref,
                            designation: formState.pdr_designation,
                            quantite: formState.pdr_quantite,
                            unite: formState.pdr_unite,
                            subsystem_code: effectiveBomSubsys,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] transition cursor-pointer shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Lier au BOM Nexus (1 clic)</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Quantité Sortie + Bouton Ajouter Multi-PDR */}
        <div>
          <label className="block text-[10.5px] font-bold text-slate-600 uppercase mb-1">
            Quantité Utilisée
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              value={formState.pdr_quantite}
              onChange={(e) => setFormState({ ...formState, pdr_quantite: Number(e.target.value) })}
              className="w-full py-2 px-3 text-xs font-mono font-bold rounded-xl border border-cyan-200 bg-white focus:border-cyan-400 focus:outline-hidden"
            />
            <button
              type="button"
              onClick={handleAddPieceToList}
              disabled={!formState.pdr_ref}
              title="Ajouter cette pièce à la liste multi-PDR du Bon de Travail"
              className="px-3 py-2 rounded-xl bg-cyan-700 hover:bg-cyan-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-xs transition cursor-pointer shrink-0 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ajouter</span>
            </button>
          </div>
        </div>
      </div>

      {/* Multi-PDR Consumed List (pieces_utilisees) */}
      {Array.isArray(formState.pieces_utilisees) && formState.pieces_utilisees.length > 0 && (
        <div className="p-3 rounded-xl bg-white/90 border border-cyan-200 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold text-cyan-950">
            <span>
              Pièces sélectionnées pour sortie magasin ({formState.pieces_utilisees.length}) :
            </span>
            <span className="font-mono text-cyan-700">
              Total Qte:{' '}
              {formState.pieces_utilisees.reduce(
                (s: number, p: LivePieceUsedItem) => s + Number(p.quantite || 0),
                0
              )}
            </span>
          </div>
          <div className="space-y-1.5">
            {formState.pieces_utilisees.map((piece: LivePieceUsedItem) => {
              const inBom = isRefInBom(piece.ref);
              return (
                <div
                  key={piece.ref}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-cyan-50/70 border border-cyan-200/80 text-xs flex-wrap"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-cyan-950 bg-white px-2 py-0.5 rounded border border-cyan-300">
                      {piece.ref}
                    </span>
                    <span className="font-medium text-slate-700 truncate">{piece.designation}</span>
                    {inBom && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        BOM OK
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {canCaptureBomInLive &&
                      typeof onCapturePdrToBom === 'function' &&
                      !inBom && (
                        <button
                          type="button"
                          onClick={() =>
                            onCapturePdrToBom({
                              ref: piece.ref,
                              designation: piece.designation,
                              quantite: piece.quantite,
                              unite: String(piece.unite || piece.unit || 'U'),
                              subsystem_code: effectiveBomSubsys,
                            })
                          }
                          title="Ajouter cette PDR au BOM Nexus de la machine en 1 clic"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold transition cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>BOM</span>
                        </button>
                      )}
                    <span className="font-mono font-black text-cyan-900 bg-cyan-100 px-2 py-0.5 rounded">
                      × {piece.quantite} {String(piece.unite || piece.unit || 'Pièce')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemovePieceFromList(piece.ref)}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer transition"
                      title="Retirer de la liste"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
        <div>
          <label className="block text-[10.5px] font-bold text-slate-600 uppercase mb-1">
            Marque de la Pièce (Col M)
          </label>
          <input
            type="text"
            value={formState.marque}
            onChange={(e) => setFormState({ ...formState, marque: e.target.value })}
            placeholder="Ex: SKF, Schneider, Festo, Omron..."
            className="w-full py-2 px-3 text-xs font-medium rounded-xl border border-cyan-200 bg-white focus:border-cyan-400 focus:outline-hidden"
          />
        </div>

        <div>
          <label className="block text-[10.5px] font-bold text-slate-600 uppercase mb-1">
            État Pièce (Col N)
          </label>
          <select
            value={formState.etat_piece}
            onChange={(e) => setFormState({ ...formState, etat_piece: e.target.value })}
            className="w-full py-2 px-3 text-xs font-medium rounded-xl border border-cyan-200 bg-white focus:border-cyan-400 focus:outline-hidden"
          >
            <option value="Neuve">Neuve (Neuf usine)</option>
            <option value="Occasion">Occasion (Reconditionnée)</option>
            <option value="Réparée">Réparée sur place</option>
          </select>
        </div>

        <div>
          <label className="block text-[10.5px] font-bold text-slate-600 uppercase mb-1">
            N° Bon Magasin (Optionnel · Terrain)
          </label>
          <input
            type="text"
            value={formState.num_bon_saisi_par_tech || ''}
            onChange={(e) => setFormState({ ...formState, num_bon_saisi_par_tech: e.target.value })}
            placeholder="Ex: BS-2026-0412 (pour contrôle)"
            className="w-full py-2 px-3 text-xs font-mono font-medium rounded-xl border border-cyan-200 bg-white focus:border-cyan-400 focus:outline-hidden"
          />
        </div>
      </div>
    </div>
  );
}

