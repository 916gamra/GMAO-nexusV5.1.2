import { useMemo } from 'react';
import {
  Tag,
  Hash,
  Copy,
  Package,
  Boxes,
  Layers as LayersIcon,
  MapPin,
  Warehouse,
  Factory,
  User,
  Activity,
  TrendingUp,
  Wrench,
  MoreVertical,
  CheckCircle2,
  Plus,
  Scale,
  Info,
  Edit2,
  Trash2,
} from 'lucide-react';
import GmaoIndustrialDataGrid from '../../../components/common/GmaoIndustrialDataGrid';
import { EntrepotItem } from '../../../../core/domain';
import { useTranslation } from '../../../../i18n/I18nContext';
import { getEffectivePolicyTags } from '../../../../domain/corrective/needRequestService';
import { getGroupId, getGroupRecordId } from '../../../../domain/stock/pdrHierarchyService';
import type { ReactNode } from 'react';
import { useWorkspaceProfile } from '../../../../core/workspace/workspaceProfile';
import { buildEntrepotCatalogMaps } from '../../../../domain/warehouse/entrepotLookupIndex';

export interface PartsTableProps {
  displayedData?: any[];
  rawLength?: number;
  isTableReady?: boolean;
  startIndex?: number;
  sortField?: string;
  sortOrder?: 'asc' | 'desc';
  handleSort?: (field: string) => void;
  renderSortIcon?: (field: string) => ReactNode;
  partGroups?: any[];
  types?: any[];
  diagnostics?: any[];
  zones?: any[];
  machines?: any[];
  activeActionMenuId?: string | number | null;
  setActiveActionMenuId?: (id: string | number | null) => void;
  handleOpenQuickModal?: (item: any, flow: string, action: string) => void;
  setSelectedDetails?: (item: any) => void;
  handleOpenEditModal?: (item: any) => void;
  setToDelete?: (item: any) => void;
  canCreateMovement?: boolean;
  canEditStock?: boolean;
  canDeleteStock?: boolean;
  onNavigateToPartGroups?: (groupId: string) => void;
  onNavigateToType?: (typeId: string) => void;
  onNavigateToPartTypes?: (typeId: string) => void;
  onNavigateToDiag?: (typeId: string) => void;
  onNavigateToMachine?: (machineId: string) => void;
  onNavigateToZone?: (zoneId: string) => void;
  handleOpenAddModal?: () => void;
}

export default function PartsTable({
  displayedData = [],
  rawLength: _rawLength = 0,
  isTableReady = true,
  startIndex = 0,
  sortField: _sortField = 'id_warehouse_item',
  sortOrder: _sortOrder = 'asc',
  handleSort,
  renderSortIcon,
  partGroups = [],
  types = [],
  diagnostics = [],
  zones = [],
  machines = [],
  activeActionMenuId = null,
  setActiveActionMenuId,
  handleOpenQuickModal,
  setSelectedDetails,
  handleOpenEditModal,
  setToDelete,
  canCreateMovement = true,
  canEditStock = true,
  canDeleteStock = true,
  onNavigateToPartGroups,
  onNavigateToType,
  onNavigateToPartTypes,
  onNavigateToDiag,
  onNavigateToMachine,
  onNavigateToZone,
  handleOpenAddModal,
}: PartsTableProps) {
  const { t } = useTranslation();
  const workspaceProfile = useWorkspaceProfile();
  const showTeamUi = workspaceProfile.moduleVisibility.showTeamManagement;
  const showStockInventory = workspaceProfile.moduleVisibility.showStockInventory;
  const catalogMaps = useMemo(
    () => buildEntrepotCatalogMaps({ types, diagnostics, zones, machines }),
    [types, diagnostics, zones, machines]
  );
  const partGroupMap = useMemo(() => {
    const map: Record<string, any> = {};
    (partGroups || []).forEach((g: any) => {
      const gid = getGroupRecordId(g).toUpperCase();
      const gcode = String(g.code || getGroupRecordId(g)).trim().toUpperCase();
      if (gid) map[gid] = g;
      if (gcode) map[gcode] = g;
    });
    return map;
  }, [partGroups]);
  const columns = useMemo(
    () => [
      {
        key: 'id_warehouse_item',
        label: t('entrepot.columns.code_ref'),
        colLetter: 'A',
        icon: Tag,
        sortable: true,
        headerClassName: 'whitespace-nowrap',
      },
      {
        key: 'id_type',
        label: t('entrepot.columns.type_class'),
        colLetter: 'D',
        icon: LayersIcon,
        sortable: true,
        headerClassName: 'whitespace-nowrap',
      },
      {
        key: 'designation',
        label: t('entrepot.columns.designation'),
        colLetter: 'C',
        icon: Package,
        sortable: true,
        headerClassName: 'min-w-[220px]',
      },
      {
        key: 'rattachement_type',
        label: t('entrepot.columns.rattachement'),
        colLetter: 'E',
        icon: MapPin,
        sortable: true,
        headerClassName: 'whitespace-nowrap',
      },
      ...(showTeamUi
        ? [
            {
              key: 'technician',
              label: t('entrepot.columns.responsible'),
              colLetter: 'F',
              icon: User,
              sortable: true,
              headerClassName: 'whitespace-nowrap',
            },
          ]
        : []),
      {
        key: 'status',
        label: t('entrepot.columns.status'),
        colLetter: 'G',
        icon: Activity,
        sortable: true,
        headerClassName: 'whitespace-nowrap',
      },
      {
        key: 'stockActuel',
        label: t('entrepot.columns.stock'),
        colLetter: 'H',
        icon: TrendingUp,
        sortable: true,
        align: 'right',
        headerClassName: 'min-w-[130px]',
      },
      {
        key: 'actions',
        label: '•••',
        align: 'center',
        headerClassName: 'w-20 tracking-widest text-slate-400 font-bold',
      },
    ],
    [t, showTeamUi]
  );
  return (
    <GmaoIndustrialDataGrid
      title={t('entrepot.table.title')}
      icon={<LayersIcon className="w-4 h-4 text-indigo-600" />}
      excelMapping={
        showTeamUi
          ? 'id_warehouse_item (A) | nature: PART (B) | designation (C) | type/diag (D) | rattachement/magasin (E) | responsable (F) | statut (G) | stock (H)'
          : 'id_warehouse_item (A) | nature: PART (B) | designation (C) | type/diag (D) | rattachement/magasin (E) | statut (G) | stock (H)'
      }
      bannerColor="indigo"
      columns={columns}
      data={displayedData}
      isLoading={!isTableReady}
      loadingRowsCount={8}
      sortField={_sortField}
      sortOrder={_sortOrder}
      onSort={handleSort}
      renderSortIcon={renderSortIcon}
      startIndex={startIndex}
      showRowNumber={true}
      minWidth="min-w-[980px]"
      maxHeight="max-h-[62vh]"
      emptyIcon={<LayersIcon className="w-10 h-10 text-indigo-300 stroke-1" />}
      emptyMessage={t('entrepot.table.empty_msg')}
      emptyAction={
        handleOpenAddModal ? (
          <button
            onClick={handleOpenAddModal}
            className="mt-2 px-4 py-2 rounded-xl bg-indigo-50 text-indigo-700 font-bold hover:bg-indigo-100 border border-indigo-200 transition cursor-pointer"
          >
            {t('entrepot.buttons.add_part')}
          </button>
        ) : null
      }
      renderRow={(item, idx) => {
        const realIndex = startIndex + idx;
        const domainItem = new EntrepotItem(item);
                const typeObj = item.id_type ? catalogMaps.typeById.get(item.id_type) : undefined;
                const rawGroupKey = (getGroupId(item) || getGroupId(typeObj)).toUpperCase();
                const grpObj = rawGroupKey ? partGroupMap[rawGroupKey] : null;
                const diagObj = catalogMaps.resolveDiagnostic(item);
                const isActionOpen = activeActionMenuId === item.id_warehouse_item;

                return (
                  <tr
                    key={`part-row-${item.id || item.id_warehouse_item || 'p'}-${realIndex}`}
                    className="even:bg-slate-50/70 dark:even:bg-slate-800/40 odd:bg-white dark:odd:bg-slate-900 hover:bg-indigo-50/30 dark:hover:bg-indigo-950/30 transition-colors border-b border-slate-100 dark:border-slate-800"
                  >
                    {/* Row N° Column */}
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[10.5px] font-bold text-slate-400 dark:text-slate-500 bg-slate-100/30 dark:bg-slate-800/50 border-r border-slate-200/60 dark:border-slate-800 shrink-0">
                      {realIndex + 1}
                    </td>

                    {/* Col 1: Code Part & Réf Fabricant & Passport ID (A) */}
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono font-bold text-xs border shadow-2xs bg-indigo-50 text-indigo-900 border-indigo-200/90"
                            title={`Code Part: ${item.code || item.id_warehouse_item}`}
                          >
                            <Hash className="w-3 h-3 text-indigo-600 shrink-0" />
                            <span>{item.code || item.id_warehouse_item}</span>
                          </span>
                          {item.id && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                try {
                                  void navigator.clipboard?.writeText(String(item.id)).catch(() => {});
                                } catch {
                                  // Ignore clipboard errors in restricted contexts
                                }
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 font-mono text-[9.5px] border border-slate-200 transition cursor-pointer"
                              title={`Passport ID: ${item.id}\n(Cliquer pour copier)`}
                            >
                              <Copy className="w-2.5 h-2.5" />
                              <span>ID</span>
                            </button>
                          )}
                        </div>
                        {item.ref && (
                          <div
                            className="flex items-center gap-1 font-mono text-[10px] text-slate-500 font-medium"
                            title={`Réf Fabricant: ${item.ref}`}
                          >
                            <span className="text-slate-400 text-[9px] uppercase font-bold">Réf:</span>
                            <span className="font-semibold text-slate-700 truncate max-w-[140px]">{item.ref}</span>
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Col 2: Groupe (Niv 1), Type de Part (Niv 2) & Diagnostic / Diag (D / B) */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="space-y-1">
                        {grpObj && (
                          <div>
                            <button
                              type="button"
                              onClick={() => onNavigateToPartGroups && onNavigateToPartGroups(grpObj.id_group || grpObj.code)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-teal-50/90 hover:bg-teal-100 text-teal-800 border border-teal-200/80 font-mono font-bold text-[9.5px] transition cursor-pointer max-w-[190px] truncate"
                              title={`Groupe Part (Niv 1): ${grpObj.code || grpObj.id_group} — ${grpObj.libelle}`}
                            >
                              <Boxes className="w-2.5 h-2.5 text-teal-600 shrink-0" />
                              <span className="truncate">{grpObj.code || grpObj.id_group}</span>
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (onNavigateToPartTypes) onNavigateToPartTypes(item.id_type);
                            else if (onNavigateToType) onNavigateToType(item.id_type);
                          }}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-indigo-50/80 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/70 font-semibold text-[11px] transition cursor-pointer max-w-[190px] truncate"
                          title={`Type de Part: ${typeObj?.libelle || item.id_type}`}
                        >
                          <LayersIcon className="w-3 h-3 text-indigo-600 shrink-0" />
                          <span className="truncate">{typeObj?.libelle || item.id_type || 'Type'}</span>
                        </button>
                        {diagObj && (
                          <button
                            type="button"
                            onClick={() => onNavigateToDiag && onNavigateToDiag(item.id_type)}
                            className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-100/90 hover:bg-slate-200 text-slate-600 border border-slate-200/70 text-[10px] transition cursor-pointer max-w-[190px] truncate"
                            title={`Diagnostic / Désignation: ${diagObj.designation || diagObj.libelle || diagObj.ref || diagObj.id_part}`}
                          >
                            <Tag className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                            <span className="truncate">
                              {diagObj.designation || diagObj.libelle || diagObj.ref || diagObj.id_part}
                            </span>
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Col 3: Désignation & Emplacement & Remarques (C) */}
                    <td className="py-2.5 px-3.5 max-w-[320px]">
                      <div className="flex items-start gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0 border border-indigo-200/80 mt-0.5 shadow-2xs">
                          <Package className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-[12.5px] leading-snug" title={item.designation}>
                            {item.designation}
                          </div>

                          {/* Policy Tags (`POLICY-TAGS-P0`) & Spécifications Atelier (`P2`) */}
                          <div className="flex items-center gap-1 flex-wrap mt-0.5">
                            {getEffectivePolicyTags(item, 'PART').map((tag) => (
                              <span
                                key={tag}
                                className={`px-1.5 py-0.2 rounded font-mono text-[9px] font-bold border ${
                                  tag === 'MODIFYING'
                                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                                    : tag === 'REPAIRABLE'
                                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-300'
                                }`}
                                title={`Politique de Maintenance: ${tag}`}
                              >
                                {tag}
                              </span>
                            ))}
                            {(item.matiere_nuance || diagObj?.matiere_nuance) && (
                              <span
                                className="px-1.5 py-0.2 rounded font-mono text-[9px] font-bold bg-amber-50/90 text-amber-900 border border-amber-200"
                                title={`Matière / Nuance: ${item.matiere_nuance || diagObj?.matiere_nuance}`}
                              >
                                Matière: {item.matiere_nuance || diagObj?.matiere_nuance}
                              </span>
                            )}
                            {(item.ref_plan || diagObj?.ref_plan) && (
                              <span
                                className="px-1.5 py-0.2 rounded font-mono text-[9px] font-bold bg-sky-50 text-sky-800 border border-sky-200"
                                title={`Plan d'usinage: ${item.ref_plan || diagObj?.ref_plan}`}
                              >
                                Plan: {item.ref_plan || diagObj?.ref_plan}
                              </span>
                            )}
                            {(item.dimensions_brut || diagObj?.dimensions_brut) && (
                              <span
                                className="px-1.5 py-0.2 rounded font-mono text-[9px] font-semibold bg-slate-100 text-slate-700 border border-slate-200"
                                title={`Dimensions Brut: ${item.dimensions_brut || diagObj?.dimensions_brut}`}
                              >
                                Brut: {item.dimensions_brut || diagObj?.dimensions_brut}
                              </span>
                            )}
                            {(item.traitement_thermique || diagObj?.traitement_thermique) && (
                              <span
                                className="px-1.5 py-0.2 rounded font-mono text-[9px] font-bold bg-purple-50 text-purple-800 border border-purple-200"
                                title={`Traitement Thermique: ${item.traitement_thermique || diagObj?.traitement_thermique}`}
                              >
                                TT: {item.traitement_thermique || diagObj?.traitement_thermique}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 mt-0.5 text-[10.5px] text-slate-500 truncate">
                            {item.emplacement && (
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-600 bg-slate-100/90 px-1.5 py-0.5 rounded border border-slate-200/70 shrink-0">
                                <MapPin className="w-2.5 h-2.5 text-slate-400" />
                                {item.emplacement}
                              </span>
                            )}
                            {item.remarques ? (
                              <span className="truncate italic text-slate-400 text-[10px]" title={item.remarques}>
                                {item.remarques}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[10px]">Pièce de rechange gérée en PDR</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Col 4: Rattachement & Magasin (E) */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="space-y-1">
                        {item.rattachement_type === 'MACHINE' && (item.id_machine_registered || item.id_machine) ? (
                          <div className="space-y-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                onNavigateToMachine &&
                                onNavigateToMachine(item.id_machine_registered || item.id_machine)
                              }
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200/80 font-mono font-bold text-[11px] transition cursor-pointer"
                            >
                              <Factory className="w-3 h-3 text-purple-600 shrink-0" />
                              <span>{item.id_machine_registered || item.id_machine}</span>
                            </button>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 block truncate max-w-[180px]">
                              {catalogMaps.machineById.get(item.id_machine_registered || item.id_machine)?.designation || 'Dédié Machine'}
                            </span>
                          </div>
                        ) : item.rattachement_type === 'ZONE' && item.id_zone ? (
                          <div className="space-y-0.5">
                            <button
                              type="button"
                              onClick={() => onNavigateToZone && onNavigateToZone(item.id_zone)}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800 font-semibold text-[11px] transition cursor-pointer"
                            >
                              <MapPin className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                              <span>{item.id_zone}</span>
                            </button>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 block truncate max-w-[180px]">
                              {catalogMaps.zoneById.get(item.id_zone)?.libelle || 'Zone atelier'}
                            </span>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-[11px]">
                              <Warehouse className="w-3 h-3 text-slate-500 shrink-0" />
                              <span>Magasin Central PDR</span>
                            </span>
                            <span className="text-[10px] text-slate-400 block">Stock Général Pièces</span>
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Col 5: Responsable / Magasinier (F) */}
                    {showTeamUi && (
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center font-bold text-xs shrink-0">
                            <User className="w-3 h-3 text-indigo-600" />
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 text-xs block leading-tight">
                              {item.technician || 'Magasinier Central'}
                            </span>
                            <span className="text-[9.5px] text-slate-400 font-medium block">
                              {item.technician ? 'Responsable Stock' : 'Gestionnaire PDR'}
                            </span>
                          </div>
                        </div>
                      </td>
                    )}

                    {/* Col 6: Statut Stock (G) */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {(() => {
                        const st = String(item.status || (item as any).statut || item.etat || '').toLowerCase();
                        const inStock =
                          st.includes('stock') ||
                          st.includes('dispo') ||
                          st.includes('retourné') ||
                          st.includes('retourne') ||
                          st.includes('terminé atelier') ||
                          st.includes('termine atelier');
                        if (st.includes('service') || st === 'actif' || st.includes('monté') || st.includes('monte')) {
                          return (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                              <span>En service</span>
                            </span>
                          );
                        }
                        if (inStock) {
                          return (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200 shadow-2xs">
                              <span className="w-1.5 h-1.5 rounded-full bg-sky-500"></span>
                              <span>En stock</span>
                            </span>
                          );
                        }
                        if (
                          st.includes('rev') ||
                          st.includes('rév') ||
                          st.includes('ext') ||
                          st.includes('réparation') ||
                          st.includes('reparation') ||
                          st.includes('atelier')
                        ) {
                          return (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                              <span>En révision</span>
                            </span>
                          );
                        }
                        return (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                            <span>{item.status || 'Hors service'}</span>
                          </span>
                        );
                      })()}
                    </td>

                    {/* Col 7: Stock Actuel & Seuil (H) */}
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {(() => {
                        const stockVal = domainItem.getStockActuel();
                        const initVal = Number(item.stockInitial ?? 0);
                        const seuilVal = Number(item.seuil ?? 0);
                        return (
                          <div className="flex flex-col items-end">
                            <span
                              className={`px-2.5 py-0.5 rounded-lg font-mono tabular-nums font-bold text-xs ${
                                stockVal <= 0
                                  ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                                  : seuilVal > 0 && stockVal <= seuilVal
                                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                    : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800'
                              }`}
                            >
                              {stockVal} u
                            </span>
                            <span className="text-[9.5px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-0.5">
                              Init: {initVal} • Seuil: {seuilVal}
                            </span>
                          </div>
                        );
                      })()}
                    </td>

                    {/* Col 8: Action & Dropdown (•••) */}
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="relative inline-flex items-center justify-end action-menu-container">
                        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden">
                          {/* Primary Action Button */}
                          {canCreateMovement && (
                            <button
                              type="button"
                              onClick={() => handleOpenQuickModal?.(item, 'Sortie Interne', 'CORRECTIVE')}
                              className="px-2.5 py-1.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer border-r border-slate-200 dark:border-slate-700"
                              title="Sortie directe PDR"
                            >
                              <Wrench className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                              <span className="hidden sm:inline">Sortie</span>
                            </button>
                          )}

                          {/* Dropdown Toggle */}
                          <button
                            type="button"
                            aria-expanded={isActionOpen}
                            aria-label={`Options pour ${item.id_warehouse_item}`}
                            onClick={() =>
                              setActiveActionMenuId?.(isActionOpen ? null : item.id_warehouse_item)
                            }
                            className={`p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer ${
                              isActionOpen
                                ? 'bg-slate-100 dark:bg-slate-800 text-indigo-800 dark:text-indigo-300'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                            title="Options et Flux PDR"
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Popover Action Menu */}
                        {isActionOpen && (
                          <div className="absolute right-0 top-full mt-1.5 w-60 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-1.5 z-40 text-left animate-fadeIn">
                            <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 mb-1">
                              <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                                Actions Pièce PDR
                              </div>
                              <div className="font-mono font-bold text-xs text-slate-800 dark:text-slate-100 truncate">
                                {item.id_warehouse_item}
                              </div>
                            </div>

                            {canCreateMovement && (
                              <>
                                <div className="space-y-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenQuickModal?.(item, 'Sortie Interne', 'CORRECTIVE')}
                                    className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center gap-2 transition cursor-pointer"
                                  >
                                    <Wrench className="w-3.5 h-3.5 text-rose-500" />
                                    <span>Sortie PDR (Atelier / Machine)</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleOpenQuickModal?.(item, 'Entrée Interne', 'RETOUR')}
                                    className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-sky-300 hover:bg-blue-50 dark:hover:bg-sky-950/50 flex items-center gap-2 transition cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-500" />
                                    <span>Retour Atelier (Surplus / Récupération)</span>
                                  </button>

                                  {showStockInventory && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenQuickModal?.(item, 'Entrée Externe', 'REAPPRO')}
                                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 flex items-center gap-2 transition cursor-pointer"
                                      >
                                        <Plus className="w-3.5 h-3.5 text-emerald-500" />
                                        <span>Réapprovisionnement Fournisseur</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleOpenQuickModal?.(item, 'Ajustement', 'INVENTAIRE')}
                                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-amber-700 dark:hover:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/50 flex items-center gap-2 transition cursor-pointer"
                                      >
                                        <Scale className="w-3.5 h-3.5 text-amber-500" />
                                        <span>Ajustement Inventaire / Solde</span>
                                      </button>
                                    </>
                                  )}
                                </div>

                                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                              </>
                            )}

                            <div className="space-y-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDetails?.(item);
                                  setActiveActionMenuId?.(null);
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-indigo-700 dark:hover:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center gap-2 transition cursor-pointer"
                              >
                                <Info className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                <span>Fiche Technique & Détails</span>
                              </button>

                              {canEditStock && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditModal?.(item)}
                                  className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-indigo-700 dark:hover:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center gap-2 transition cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                  <span>Modifier les Paramètres</span>
                                </button>
                              )}

                              {canDeleteStock && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setToDelete?.(item);
                                    setActiveActionMenuId?.(null);
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center gap-2 transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                  <span>Supprimer de l'entrepôt</span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              }}
    />
  );
}
