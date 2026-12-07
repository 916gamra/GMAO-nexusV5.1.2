import React from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Edit3,
  FilePlus2,
  FolderOpen,
  Gauge,
  Trash2,
} from 'lucide-react';
import { Machine, RecordStatus } from '../domain/types';
import { AssetHealthBand, HEALTH_BAND_META } from '../domain/industrialCognition';
import { RECORD_STATUS_COLORS, RECORD_STATUS_TEXT_CLASSES } from '../domain/recordMeta';
import { TranslationDictionary } from '../i18n/translations';

interface MachineCardProps {
  machine: Machine;
  recordsCount: number;
  lastDate: string | null;
  latestStatus?: RecordStatus;
  overduePmCount?: number;
  healthScore?: number;
  healthBand?: AssetHealthBand;
  index?: number;
  t?: (key: keyof TranslationDictionary) => string;
  onOpenDossier: (machineId: string) => void;
  onNewRecord: (machineId: string) => void;
  onOpenMeter?: (machine: Machine) => void;
  onEdit: (machine: Machine) => void;
  onDelete: (machine: Machine) => void;
}

export const MachineCard: React.FC<MachineCardProps> = ({
  machine,
  recordsCount,
  lastDate,
  latestStatus = 'Opérationnel',
  overduePmCount = 0,
  healthScore,
  healthBand,
  index = 0,
  t,
  onOpenDossier,
  onNewRecord,
  onOpenMeter,
  onEdit,
  onDelete,
}) => {
  const staggerDelay = Math.min(index * 0.04, 0.24);
  const statusDot = RECORD_STATUS_COLORS[latestStatus] || '#047857';
  const statusTextClass =
    RECORD_STATUS_TEXT_CLASSES[latestStatus] ||
    RECORD_STATUS_TEXT_CLASSES['Opérationnel'];
  const classACount = (machine.bomNodes || []).filter((n) => n.criticality === 'A').length;
  const healthMeta = healthBand ? HEALTH_BAND_META[healthBand] : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.26,
        delay: staggerDelay,
        ease: [0.22, 1, 0.36, 1],
      }}
      className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.08)] space-y-2.5"
    >
      {/* Top clickable identity block */}
      <button
        type="button"
        onClick={() => onOpenDossier(machine.id)}
        className="w-full text-left cursor-pointer group focus:outline-none space-y-1"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: statusDot }}
              aria-hidden="true"
            />
            <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded-md bg-[#E0F2FE] text-[#0369A1] shrink-0">
              {machine.code}
            </span>
            <span className={`text-[10.5px] font-bold truncate ${statusTextClass}`}>
              {latestStatus}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {typeof healthScore === 'number' && healthMeta && (
              <span
                title={`Indice santé machine : ${healthScore}/100 (${healthMeta.label})`}
                className={`font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-full border tabular-nums ${healthMeta.badgeClass}`}
              >
                {healthScore}/100
              </span>
            )}
            {overduePmCount > 0 && (
              <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-100 text-[#BE123C] inline-flex items-center gap-0.5">
                <AlertTriangle className="w-2.5 h-2.5" />
                {overduePmCount} PM
              </span>
            )}
            {classACount > 0 && overduePmCount === 0 && (
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-[#B45309] border border-amber-200/80">
                Cl.A:{classACount}
              </span>
            )}
          </div>
        </div>

        <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-[#0369A1] transition-colors leading-snug">
          {machine.name}
        </h3>

        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
          <span className="truncate">
            {machine.family}
            {machine.zone ? ` · ${machine.zone}` : ''}
          </span>
          <span className="font-mono text-[10.5px] text-slate-600 tabular-nums shrink-0">
            {recordsCount} fiche(s)
            {typeof machine.operatingHours === 'number'
              ? ` · ${machine.operatingHours}h`
              : ''}
            {lastDate ? ` · ${lastDate}` : ''}
          </span>
        </div>
      </button>

      {/* Quick Field Actions Row (All >= 44px touch targets) */}
      <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onOpenDossier(machine.id)}
          className="flex-1 min-h-[44px] px-2.5 rounded-full bg-[#0369A1] hover:bg-[#0284C7] active:scale-[0.97] text-white text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1 transition-all cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {t ? t('machinesQuickDossier') : 'BOM'} ({(machine.bomNodes || []).length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNewRecord(machine.id)}
          className="flex-1 min-h-[44px] px-2.5 rounded-full bg-[#E0F2FE] hover:bg-[#BAE6FD] active:scale-[0.97] text-[#0369A1] text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1 transition-all cursor-pointer"
        >
          <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t ? t('machinesQuickReport') : '+ Rapport'}</span>
        </button>

        {onOpenMeter && (
          <button
            type="button"
            onClick={() => onOpenMeter(machine)}
            aria-label={`Compteur heures ${machine.code}`}
            title="Mettre à jour compteur heures"
            className="min-h-[44px] min-w-[44px] rounded-full bg-[#F2F4F7] hover:bg-slate-200/80 text-slate-700 inline-flex items-center justify-center active:scale-[0.95] transition-all cursor-pointer shrink-0"
          >
            <Gauge className="w-4 h-4 text-[#0369A1]" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onEdit(machine)}
          aria-label={`Modifier la machine ${machine.code}`}
          className="min-h-[44px] min-w-[44px] rounded-full bg-[#F2F4F7] hover:bg-slate-200/80 text-slate-700 inline-flex items-center justify-center active:scale-[0.95] transition-all cursor-pointer shrink-0"
        >
          <Edit3 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onDelete(machine)}
          aria-label={`Supprimer la machine ${machine.code}`}
          className="min-h-[44px] min-w-[44px] rounded-full bg-rose-50 hover:bg-rose-100 text-[#BE123C] inline-flex items-center justify-center active:scale-[0.95] transition-all cursor-pointer shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </motion.div>
  );
};
