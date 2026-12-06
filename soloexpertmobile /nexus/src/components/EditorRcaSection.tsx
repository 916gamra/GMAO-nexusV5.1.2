import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Layers,
  PackagePlus,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CriticalityClass,
  Machine,
  MachineSubSystemCode,
  RcaRow,
  SparePartCatalogueItem,
  SparePartDomainPrefix,
} from '../domain/types';
import {
  ASSEMBLY_TEMPLATES,
  buildCanonicalShortDescription,
  ISO_FAILURE_CAUSES,
  ISO_FAILURE_MODES,
  ISO_MAINTENANCE_ACTIONS,
  MACHINE_SUBSYSTEMS,
} from '../domain/isoCatalog';
import { OneUISelect, SelectOption } from './OneUISelect';

interface EditorRcaSectionProps {
  rca: RcaRow[];
  machine?: Machine;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  isOpen: boolean;
  onToggle: () => void;
  onAddRow: () => void;
  onPatchRow: (id: string, patch: Partial<Omit<RcaRow, 'id'>>) => void;
  onRemoveRow: (id: string) => void;
  onAddSparePart: (draft: {
    domainPrefix: SparePartDomainPrefix;
    groupNoun: string;
    typeModifier: string;
    designationSpecs: string;
    oemStandard?: string;
    criticality?: CriticalityClass;
    linkedMachineTag?: string;
  }) => SparePartCatalogueItem;
}

const SUBSYSTEM_OPTIONS: SelectOption<MachineSubSystemCode>[] = (
  Object.keys(MACHINE_SUBSYSTEMS) as MachineSubSystemCode[]
).map((key) => ({
  value: key,
  badge: MACHINE_SUBSYSTEMS[key].shortCode,
  label: MACHINE_SUBSYSTEMS[key].label,
  subtitle: MACHINE_SUBSYSTEMS[key].description,
}));

const SPARE_DOMAIN_OPTIONS: SelectOption<SparePartDomainPrefix>[] = [
  { value: '10', badge: '10-xx', label: 'Mécanique' },
  { value: '20', badge: '20-xx', label: 'Électrique / Auto' },
  { value: '30', badge: '30-xx', label: 'Hydraulique / Pneum.' },
];

export const EditorRcaSection: React.FC<EditorRcaSectionProps> = ({
  rca,
  machine,
  spareParts,
  isOpen,
  onToggle,
  onAddRow,
  onPatchRow,
  onRemoveRow,
  onAddSparePart,
}) => {
  // Track which RCA row has the inline 4-Layer eCl@ss Spare Part Quick-Creator open
  const [quickSpareRowId, setQuickSpareRowId] = useState<string | null>(null);
  const [spDomain, setSpDomain] = useState<SparePartDomainPrefix>('20');
  const [spGroupNoun, setSpGroupNoun] = useState('FUSIBLE');
  const [spTypeModifier, setSpTypeModifier] = useState('');
  const [spDesignation, setSpDesignation] = useState('');
  const [spOem, setSpOem] = useState('');
  const [spCrit, setSpCrit] = useState<CriticalityClass>('A');

  const bomNodes = useMemo(() => machine?.bomNodes || [], [machine]);

  const failureModeOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: '— Choisir le mode de défaillance ISO 14224 —' },
      ...ISO_FAILURE_MODES.map((fm) => ({
        value: fm.code,
        badge: fm.code,
        label: fm.label,
        subtitle: `Catégorie ${fm.category} · Criticité ${fm.defaultCriticality}`,
      })),
    ],
    []
  );

  const actionOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: '— Choisir l’action corrective ISO 14224 —' },
      ...ISO_MAINTENANCE_ACTIONS.map((act) => ({
        value: act.code,
        badge: act.code,
        label: act.label,
      })),
    ],
    []
  );

  const sparePartOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: '— Aucune pièce remplacée (Réglage / Réparation) —' },
      ...spareParts.map((sp) => ({
        value: sp.sku,
        badge: sp.sku,
        label: `${sp.groupNoun} · ${sp.typeModifier} (${sp.designationSpecs})`,
        subtitle: `${sp.warehouseBin} · Stock: ${sp.stockQty} · Crit. ${sp.criticality}`,
      })),
    ],
    [spareParts]
  );

  const handleOpenQuickSpareCreator = (row: RcaRow) => {
    setQuickSpareRowId(row.id);
    if (row.subSystem === 'SYS-MECH') {
      setSpDomain('10');
      setSpGroupNoun('ROULEMENT');
    } else if (row.subSystem === 'SYS-CTRL') {
      setSpDomain('20');
      setSpGroupNoun('RELAIS');
    } else {
      setSpDomain('20');
      setSpGroupNoun('FUSIBLE');
    }
    setSpTypeModifier('');
    setSpDesignation('');
    setSpOem('');
    setSpCrit('A');
  };

  const handleSaveQuickSparePart = (row: RcaRow) => {
    if (!spGroupNoun.trim() || !spTypeModifier.trim() || !spDesignation.trim()) {
      return;
    }
    const created = onAddSparePart({
      domainPrefix: spDomain,
      groupNoun: spGroupNoun,
      typeModifier: spTypeModifier,
      designationSpecs: spDesignation,
      oemStandard: spOem || 'ISO / DIN STD',
      criticality: spCrit,
      linkedMachineTag: row.bomNodeTag || (machine ? `${machine.code}-PWR` : undefined),
    });

    onPatchRow(row.id, {
      sparePartSku: created.sku,
      sparePartQty: row.sparePartQty || 1,
      maintenanceActionCode: row.maintenanceActionCode || 'RPL',
    });
    setQuickSpareRowId(null);
  };

  return (
    <div className="bg-white border border-slate-900/[0.06] rounded-[24px] p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 mb-3">
        <button
          type="button"
          onClick={onToggle}
          className="flex items-center gap-2 text-left text-xs font-bold text-[#BE123C] uppercase tracking-wider cursor-pointer"
        >
          <span>02. Matrice ISO 14224 &amp; Causes Racines (RCA — 4 Questions)</span>
          <span className="font-mono text-xs text-slate-500">({rca.length})</span>
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onAddRow}
          className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-rose-50 border border-rose-200 text-[#BE123C] text-xs font-bold hover:bg-rose-100 active:scale-[0.97] inline-flex items-center gap-1.5 transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Ajouter ligne RCA ISO 14224</span>
        </button>
      </div>

      {isOpen && (
        <div className="space-y-3.5">
          <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 px-3.5 py-2.5 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#0369A1] shrink-0" />
              <span>
                <strong>Codification ISO 14224 &amp; Rétro-Ingénierie BOM :</strong> Sélectionnez{' '}
                <em>1. Où (IEC 81346)</em> → <em>2. Comment (Mode)</em> → <em>3. Pourquoi (Cause)</em> →{' '}
                <em>4. Quoi (Action &amp; Pièce SKU eCl@ss)</em>. Tout nouvel organe saisi enrichit
                automatiquement l’arbre BOM de la machine.
              </span>
            </div>
          </div>

          {rca.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              Aucune ligne RCA. Cliquez sur « Ajouter ligne RCA ISO 14224 » pour documenter un
              organe défaillant.
            </p>
          ) : (
            rca.map((row, index) => {
              const activeSubSystem: MachineSubSystemCode = row.subSystem || 'SYS-PWR';
              const filteredBomNodes = bomNodes.filter(
                (n) => !row.subSystem || n.subSystem === row.subSystem
              );
              const selectedBomNode = bomNodes.find((n) => n.tag === row.bomNodeTag);
              const matchedTemplate = selectedBomNode?.templateId
                ? ASSEMBLY_TEMPLATES.find((t) => t.id === selectedBomNode.templateId)
                : undefined;
              const allowedFmeaModes = matchedTemplate?.allowedFailureModeCodes || [];
              const selectedFailureMode = ISO_FAILURE_MODES.find(
                (m) => m.code === row.failureModeCode
              );

              const rowFailureModeOptions: SelectOption[] =
                allowedFmeaModes.length > 0
                  ? [
                      {
                        value: '',
                        label: '— Choisir le mode de défaillance ISO 14224 —',
                      },
                      ...ISO_FAILURE_MODES.filter((fm) =>
                        allowedFmeaModes.includes(fm.code)
                      ).map((fm) => ({
                        value: fm.code,
                        badge: fm.code,
                        label: `★ ${fm.label}`,
                        subtitle: `FMEA recommandé (${matchedTemplate?.name}) · Crit. ${fm.defaultCriticality}`,
                      })),
                      ...ISO_FAILURE_MODES.filter(
                        (fm) => !allowedFmeaModes.includes(fm.code)
                      ).map((fm) => ({
                        value: fm.code,
                        badge: fm.code,
                        label: fm.label,
                        subtitle: `Catégorie ${fm.category} · Criticité ${fm.defaultCriticality}`,
                      })),
                    ]
                  : failureModeOptions;

              const bomNodeOptions: SelectOption[] = [
                {
                  value: '',
                  label: '⚡ Nouvel organe (Découverte Rétro-Ingénierie CM)',
                  subtitle: 'Saisissez le nom ci-dessous pour l’ajouter à l’arbre BOM IEC 81346',
                },
                ...filteredBomNodes.map((n) => ({
                  value: n.tag,
                  badge: n.tag,
                  label: `${n.name} [Classe ${n.criticality}]`,
                  subtitle: n.subUnits.join(' · '),
                })),
              ];

              const causeOptions: SelectOption[] = [
                { value: '', label: '— Choisir la cause racine ISO 14224 —' },
                ...ISO_FAILURE_CAUSES.map((c) => {
                  const isSuggested = selectedFailureMode?.suggestedCauseCodes.includes(c.code);
                  return {
                    value: c.code,
                    badge: c.code,
                    label: isSuggested ? `★ ${c.label}` : c.label,
                    subtitle: isSuggested
                      ? 'Cause racine fréquente pour ce mode de défaillance'
                      : undefined,
                  };
                }),
              ];

              return (
                <div
                  key={row.id}
                  className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 sm:p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-[#BE123C]">
                        Diagnostic RCA #{index + 1}
                      </span>
                      {row.bomNodeTag && (
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#E0F2FE] text-[#0369A1]">
                          Tag IEC : {row.bomNodeTag}
                        </span>
                      )}
                      {row.failureModeCode && (
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-[#BE123C]">
                          Mode : {row.failureModeCode}
                        </span>
                      )}
                      {row.failureCauseCode && (
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-[#B45309]">
                          Cause : {row.failureCauseCode}
                        </span>
                      )}
                      {row.maintenanceActionCode && (
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-[#047857]">
                          Action : {row.maintenanceActionCode}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveRow(row.id)}
                      aria-label={`Supprimer la ligne RCA ${index + 1}`}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-100 inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Retirer</span>
                    </button>
                  </div>

                  {/* ISO 14224 4-Question Cascading Matrix */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-white p-3 rounded-xl border border-slate-200/80">
                    {/* Question 1: Où ? (Sous-système IEC 81346 & Functional Location Tag) */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-extrabold text-[#0369A1] uppercase tracking-wider">
                        1. Où ? (Système IEC 81346)
                      </label>
                      <OneUISelect
                        id={`rca-subsys-${row.id}`}
                        ariaLabel="Sous-système fonctionnel IEC 81346"
                        sheetTitle="1. Où ? Sous-système IEC 81346"
                        value={activeSubSystem}
                        options={SUBSYSTEM_OPTIONS}
                        onChange={(val) => {
                          const matchingNode = bomNodes.find((n) => n.subSystem === val);
                          onPatchRow(row.id, {
                            subSystem: val,
                            bomNodeTag: matchingNode ? matchingNode.tag : '',
                          });
                        }}
                        size="sm"
                      />
                      <OneUISelect
                        id={`rca-bomtag-${row.id}`}
                        ariaLabel="Tag Assemblage BOM IEC 81346"
                        sheetTitle="Assemblage BOM rattaché"
                        value={row.bomNodeTag || ''}
                        options={bomNodeOptions}
                        onChange={(tagVal) => {
                          const node = bomNodes.find((n) => n.tag === tagVal);
                          onPatchRow(row.id, {
                            bomNodeTag: tagVal || undefined,
                            subSystem: node?.subSystem || activeSubSystem,
                            comp:
                              !row.comp && node
                                ? node.subUnits[0] || node.name
                                : row.comp,
                          });
                        }}
                        size="sm"
                      />
                    </div>

                    {/* Question 2: Comment ? (Failure Mode ISO 14224) */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-extrabold text-[#BE123C] uppercase tracking-wider">
                        2. Comment ? (Failure Mode)
                      </label>
                      <OneUISelect
                        id={`rca-fm-${row.id}`}
                        ariaLabel="Mode de défaillance ISO 14224"
                        sheetTitle="2. Comment ? Mode de défaillance ISO 14224"
                        value={row.failureModeCode || ''}
                        options={rowFailureModeOptions}
                        onChange={(fmCode) => {
                          const fm = ISO_FAILURE_MODES.find((m) => m.code === fmCode);
                          const patch: Partial<Omit<RcaRow, 'id'>> = {
                            failureModeCode: fmCode || undefined,
                          };
                          if (fm && !row.impact.trim()) {
                            patch.impact = fm.label;
                          }
                          if (
                            fm &&
                            !row.failureCauseCode &&
                            fm.suggestedCauseCodes.length > 0
                          ) {
                            const suggested = ISO_FAILURE_CAUSES.find(
                              (c) => c.code === fm.suggestedCauseCodes[0]
                            );
                            if (suggested) {
                              patch.failureCauseCode = suggested.code;
                            }
                          }
                          onPatchRow(row.id, patch);
                        }}
                        size="sm"
                      />
                      {selectedBomNode && selectedBomNode.subUnits.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="text-[10px] font-semibold text-slate-500">
                            Sous-organes :
                          </span>
                          {selectedBomNode.subUnits.slice(0, 3).map((su) => (
                            <button
                              key={su}
                              type="button"
                              onClick={() => onPatchRow(row.id, { comp: su })}
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 hover:bg-[#E0F2FE] text-slate-700 hover:text-[#0369A1] transition-colors cursor-pointer truncate max-w-[170px]"
                              title={`Utiliser « ${su} » comme composant`}
                            >
                              {su}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Question 3: Pourquoi ? (Failure Cause ISO 14224) */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-extrabold text-[#B45309] uppercase tracking-wider">
                        3. Pourquoi ? (Failure Cause)
                      </label>
                      <OneUISelect
                        id={`rca-fc-${row.id}`}
                        ariaLabel="Cause racine ISO 14224"
                        sheetTitle="3. Pourquoi ? Cause racine ISO 14224"
                        value={row.failureCauseCode || ''}
                        options={causeOptions}
                        onChange={(fcCode) => {
                          const fc = ISO_FAILURE_CAUSES.find((c) => c.code === fcCode);
                          const patch: Partial<Omit<RcaRow, 'id'>> = {
                            failureCauseCode: fcCode || undefined,
                          };
                          if (fc && !row.constat.trim()) {
                            patch.constat = fc.label;
                          }
                          if (
                            fc &&
                            !row.maintenanceActionCode &&
                            fc.suggestedActionCodes.length > 0
                          ) {
                            const suggestedAct = ISO_MAINTENANCE_ACTIONS.find(
                              (a) => a.code === fc.suggestedActionCodes[0]
                            );
                            if (suggestedAct) {
                              patch.maintenanceActionCode = suggestedAct.code;
                            }
                          }
                          onPatchRow(row.id, patch);
                        }}
                        size="sm"
                      />
                      <p className="text-[10px] text-slate-500 leading-snug">
                        Les causes marquées ★ sont corrélées au mode sélectionné selon ISO 14224.
                      </p>
                    </div>

                    {/* Question 4: Quoi ? (Action Corrective & Pièce de Rechange SKU eCl@ss) */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-extrabold text-[#047857] uppercase tracking-wider">
                        4. Quoi ? (Action &amp; Pièce SKU)
                      </label>
                      <OneUISelect
                        id={`rca-act-${row.id}`}
                        ariaLabel="Action corrective ISO 14224"
                        sheetTitle="4. Quoi ? Action corrective ISO 14224"
                        value={row.maintenanceActionCode || ''}
                        options={actionOptions}
                        onChange={(actCode) =>
                          onPatchRow(row.id, { maintenanceActionCode: actCode || undefined })
                        }
                        size="sm"
                      />

                      <div className="flex items-center gap-1.5">
                        <div className="flex-1 min-w-0">
                          <OneUISelect
                            id={`rca-sku-${row.id}`}
                            ariaLabel="Pièce de rechange SKU eCl@ss"
                            sheetTitle="Pièce de rechange Magasin (Noun-Modifier)"
                            value={row.sparePartSku || ''}
                            options={sparePartOptions}
                            onChange={(skuVal) =>
                              onPatchRow(row.id, {
                                sparePartSku: skuVal || undefined,
                                sparePartQty: skuVal ? row.sparePartQty || 1 : undefined,
                              })
                            }
                            size="sm"
                          />
                        </div>
                        {row.sparePartSku && (
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={row.sparePartQty || 1}
                            onChange={(e) =>
                              onPatchRow(row.id, {
                                sparePartQty: Math.max(1, parseInt(e.target.value, 10) || 1),
                              })
                            }
                            aria-label="Quantité de pièces consommées"
                            title="Quantité consommée"
                            className="w-14 min-h-[38px] rounded-xl border border-slate-300 bg-white px-2 text-center font-mono text-xs font-bold text-slate-900"
                          />
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          quickSpareRowId === row.id
                            ? setQuickSpareRowId(null)
                            : handleOpenQuickSpareCreator(row)
                        }
                        className="w-full min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#047857] text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                        <span>+ Créer Pièce eCl@ss (4 couches)</span>
                      </button>
                    </div>
                  </div>

                  {/* Inline 4-Layer eCl@ss / ISO 8000 Spare Part Quick-Creator */}
                  {quickSpareRowId === row.id && (
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#047857]">
                          <Layers className="w-4 h-4" />
                          <span>
                            Nouvelle Pièce de Rechange Standardisée (eCl@ss / ISO 8000 : Groupe →
                            Type → Désignation)
                          </span>
                        </div>
                        <span className="font-mono text-[11px] font-bold text-emerald-800">
                          Aperçu :{' '}
                          {buildCanonicalShortDescription(
                            spGroupNoun || 'GROUPE',
                            spTypeModifier || 'TYPE',
                            spDesignation || 'SPECS',
                            spOem
                          )}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                            Domaine Magasin
                          </label>
                          <OneUISelect<SparePartDomainPrefix>
                            id={`quick-spare-domain-${row.id}`}
                            ariaLabel="Domaine magasin eCl@ss"
                            sheetTitle="Domaine Magasin eCl@ss"
                            value={spDomain}
                            options={SPARE_DOMAIN_OPTIONS}
                            onChange={setSpDomain}
                            size="sm"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                            1. Groupe (Noun)
                          </label>
                          <input
                            type="text"
                            value={spGroupNoun}
                            onChange={(e) => setSpGroupNoun(e.target.value.toUpperCase())}
                            placeholder="COURROIE, FUSIBLE..."
                            className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                            2. Type (Modifier)
                          </label>
                          <input
                            type="text"
                            value={spTypeModifier}
                            onChange={(e) => setSpTypeModifier(e.target.value.toUpperCase())}
                            placeholder="TRAPEZOIDALE, DC FORME U..."
                            className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                            3. Désignation (Specs)
                          </label>
                          <input
                            type="text"
                            value={spDesignation}
                            onChange={(e) => setSpDesignation(e.target.value)}
                            placeholder="A37 - 13x940mm / 30A 80V..."
                            className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                            4. Réf. OEM / Norme DIN
                          </label>
                          <input
                            type="text"
                            value={spOem}
                            onChange={(e) => setSpOem(e.target.value)}
                            placeholder="GATES A37 / SKF / DIN..."
                            className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setQuickSpareRowId(null)}
                          className="min-h-[34px] px-3 py-1 rounded-full bg-white border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveQuickSparePart(row)}
                          className="min-h-[34px] px-4 py-1 rounded-full bg-[#047857] hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Générer Code SKU &amp; Rattacher</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Detailed Engineering Text Fields (Backward & A4 Print Compatible) */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Composant / Sous-ensemble exact
                      </label>
                      <input
                        type="text"
                        value={row.comp}
                        onChange={(e) => onPatchRow(row.id, { comp: e.target.value })}
                        placeholder="Ex: Câbles de puissance / Système BFS"
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#0284C7] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Constat Technique sur Site (Pourquoi)
                      </label>
                      <input
                        type="text"
                        value={row.constat}
                        onChange={(e) => onPatchRow(row.id, { constat: e.target.value })}
                        placeholder="Ex: Isolant cisaillé sous capot / Bouchon cassé"
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0284C7] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Impact Électrique / Mécanique (Comment)
                      </label>
                      <input
                        type="text"
                        value={row.impact}
                        onChange={(e) => onPatchRow(row.id, { impact: e.target.value })}
                        placeholder="Ex: Court-circuit franc châssis / Fusion fusibles"
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0284C7] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
