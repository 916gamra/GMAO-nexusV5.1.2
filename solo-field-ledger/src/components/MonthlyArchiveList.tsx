import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Layers,
  Lock,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { EngineeringRecord, Machine } from '../domain/types';
import { groupRecordsByMonth } from '../domain/ledgerLogic';
import { computeLazyWindowState } from '../domain/lazyListLogic';
import { RecordCard } from './RecordCard';

const PAGE_BATCH_SIZE = 20;


interface MonthlyArchiveListProps {
  records: ReadonlyArray<EngineeringRecord>;
  machineMap: ReadonlyMap<string, Machine>;
  selectedMonth: string;
  onSelectMonthFilter: (monthKey: string) => void;
  onOpenPrintModal: (record: EngineeringRecord) => void;
  onEditRecord: (record: EngineeringRecord) => void;
  onDuplicateRecord: (record: EngineeringRecord) => void;
  onDeleteRecord: (record: EngineeringRecord) => void;
  onOpenMachineDossier: (machineId: string) => void;
  onApproveRecord?: (recordId: string) => void;
}

export const MonthlyArchiveList: React.FC<MonthlyArchiveListProps> = ({
  records,
  machineMap,
  selectedMonth,
  onSelectMonthFilter,
  onOpenPrintModal,
  onEditRecord,
  onDuplicateRecord,
  onDeleteRecord,
  onOpenMachineDossier,
  onApproveRecord,
}) => {
  // Windowed pagination limit (ListView.builder pattern) to protect DOM & RAM on 10,000+ reports
  const [visibleLimit, setVisibleLimit] = useState<number>(PAGE_BATCH_SIZE);
  const [collapsedMonths, setCollapsedMonths] = useState<Record<string, boolean>>({});
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Reset pagination window whenever the filtered record set or selected month changes
  useEffect(() => {
    setVisibleLimit(PAGE_BATCH_SIZE);
  }, [records.length, selectedMonth]);

  const windowState = useMemo(
    () =>
      computeLazyWindowState({
        totalItems: records.length,
        currentLimit: visibleLimit,
        batchSize: PAGE_BATCH_SIZE,
      }),
    [records.length, visibleLimit]
  );

  const windowedRecords = useMemo(
    () => records.slice(0, windowState.effectiveLimit),
    [records, windowState.effectiveLimit]
  );

  useEffect(() => {
    if (!windowState.hasMore) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisibleLimit((prev) => Math.min(records.length, prev + PAGE_BATCH_SIZE));
          }
        }
      },
      { root: null, rootMargin: '320px 0px', threshold: 0.01 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [windowState.hasMore, records.length]);

  const monthlyGroups = useMemo(
    () => groupRecordsByMonth(windowedRecords),
    [windowedRecords]
  );


  const fullMonthCountsMap = useMemo(() => {
    const fullGroups = groupRecordsByMonth(records);
    const map = new Map<
      string,
      {
        total: number;
        correctiveCount: number;
        preventiveCount: number;
        noteCount: number;
        approvedCount: number;
      }
    >();
    for (const g of fullGroups) {
      map.set(g.monthKey, {
        total: g.records.length,
        correctiveCount: g.correctiveCount,
        preventiveCount: g.preventiveCount,
        noteCount: g.noteCount,
        approvedCount: g.approvedCount,
      });
    }
    return map;
  }, [records]);

  const toggleMonthCollapse = (monthKey: string) => {
    setCollapsedMonths((prev) => ({
      ...prev,
      [monthKey]: !prev[monthKey],
    }));
  };

  return (

    <div className="space-y-5">
      {monthlyGroups.map((group) => {
        const isCollapsed = Boolean(collapsedMonths[group.monthKey]);
        const fullMeta = fullMonthCountsMap.get(group.monthKey) || {
          total: group.records.length,
          correctiveCount: group.correctiveCount,
          preventiveCount: group.preventiveCount,
          noteCount: group.noteCount,
          approvedCount: group.approvedCount,
        };

        return (
          <section
            key={group.monthKey}
            aria-label={`Archives ${group.label}`}
            className="space-y-3"
          >
            {/* Sticky/Glass Monthly Archive Divider Header */}
            <div className="rounded-[22px] px-4 py-3 bg-white/80 backdrop-blur-xl border border-white/95 ring-1 ring-slate-900/[0.07] shadow-[0_8px_20px_-6px_rgba(15,23,42,0.08)] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#E0F2FE] text-[#0369A1] flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight">
                      {group.label}
                    </h2>
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-full bg-slate-900/[0.06] text-slate-800 tabular-nums">
                      {fullMeta.total} rapport(s)
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-semibold text-slate-500 mt-0.5">
                    {fullMeta.correctiveCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-[#BE123C]">
                        <Wrench className="w-3 h-3" />
                        <span>{fullMeta.correctiveCount} curatif(s)</span>
                      </span>
                    )}
                    {fullMeta.preventiveCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-[#047857]">
                        <ShieldCheck className="w-3 h-3" />
                        <span>{fullMeta.preventiveCount} préventif(s)</span>
                      </span>
                    )}
                    {fullMeta.noteCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-[#B45309]">
                        <BookOpen className="w-3 h-3" />
                        <span>{fullMeta.noteCount} note(s)</span>
                      </span>
                    )}
                    {fullMeta.approvedCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <Lock className="w-3 h-3" />
                        <span>{fullMeta.approvedCount} approuvé(s)</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {selectedMonth === 'ALL' && fullMonthCountsMap.size > 1 && (
                  <button
                    type="button"
                    onClick={() => onSelectMonthFilter(group.monthKey)}
                    className="min-h-[34px] px-3 py-1 rounded-full bg-[#E0F2FE]/80 hover:bg-[#BAE6FD] text-[#0369A1] text-xs font-bold transition-colors cursor-pointer"
                  >
                    Isoler ce mois
                  </button>
                )}
                {selectedMonth !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => onSelectMonthFilter('ALL')}
                    className="min-h-[34px] px-3 py-1 rounded-full bg-slate-900/[0.05] hover:bg-slate-900/10 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Tous les mois
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => toggleMonthCollapse(group.monthKey)}
                  aria-expanded={!isCollapsed}
                  aria-label={
                    isCollapsed
                      ? `Déplier les rapports de ${group.label}`
                      : `Replier les rapports de ${group.label}`
                  }
                  className="min-h-[34px] px-3 py-1 rounded-full bg-white border border-slate-900/10 text-slate-700 hover:text-slate-900 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  {isCollapsed ? (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>Afficher ({fullMeta.total})</span>
                    </>
                  ) : (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Replier</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <AnimatePresence initial={false}>
              {!isCollapsed && (
                <motion.div
                  key={`records-${group.monthKey}`}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-3 overflow-hidden"
                >
                  {group.records.map((rec, idx) => (
                    <div key={rec.id} className="lazy-list-item">
                      <RecordCard
                        record={rec}
                        machine={machineMap.get(rec.machineId)}
                        index={idx}
                        onOpenPrintModal={onOpenPrintModal}
                        onEditRecord={onEditRecord}
                        onDuplicateRecord={onDuplicateRecord}
                        onDeleteRecord={onDeleteRecord}
                        onOpenMachineDossier={onOpenMachineDossier}
                        onApproveRecord={onApproveRecord}
                      />
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        );
      })}

      {/* IntersectionObserver Look-Ahead Sentinel (ListView.builder Auto-Loading) */}
      {windowState.hasMore && (
        <div ref={sentinelRef} aria-hidden="true" className="h-1 w-full" />
      )}

      {/* Windowed Pagination Footer to prevent DOM overload on 1,000+ records */}
      <div className="rounded-[22px] p-3.5 bg-white/80 border border-slate-900/[0.06] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-600 font-medium">
          <Layers className="w-4 h-4 text-[#0369A1]" />
          <span>
            Affichage Lazy Builder de{' '}
            <strong className="font-mono font-bold text-slate-900 tabular-nums">
              {windowedRecords.length}
            </strong>{' '}
            sur{' '}
            <strong className="font-mono font-bold text-slate-900 tabular-nums">
              {records.length}
            </strong>{' '}
            rapport(s) archivés ({windowState.progressPercent}%)
          </span>
        </div>

        {windowState.hasMore && (
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + PAGE_BATCH_SIZE)}
            className="min-h-[40px] px-5 py-2 rounded-full bg-[#0369A1] hover:bg-[#0284C7] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            Afficher plus de rapports (+{windowState.nextBatchCount})
          </button>
        )}
      </div>
    </div>
  );
};

