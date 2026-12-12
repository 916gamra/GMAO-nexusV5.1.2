import { useMemo, useRef, useState } from 'react';
import {
  buildPlantLayout2DNodes,
  clampPlantPosition,
  type PlantLayout2DNode,
} from '../../../domain/plant/plantLayout2DService';
import { useGmaoStore } from '../../../store/useGmaoStore';
import { usePermission } from '../common/PermissionGate';
import MachinePassport360Modal from '../../pages/machines/components/MachinePassport360Modal';
import {
  Move,
  Lock,
  RotateCcw,
  Search,
  Wrench,
  Calendar,
  Factory,
  AlertTriangle,
  CheckCircle2,
  Map as MapIcon,
} from 'lucide-react';
import type { IMachine } from '../../../types/domain';

interface PlantLayout2DProps {
  zones: any[];
  machines: any[];
  correctiveInterventions: any[];
  preventiveTasks: any[];
  showToast?: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export default function PlantLayout2D({
  zones = [],
  machines = [],
  correctiveInterventions = [],
  preventiveTasks = [],
  showToast,
}: PlantLayout2DProps) {
  const canEditLayout = usePermission('zone.edit');
  const plantLayout2D = useGmaoStore((s) => s.plantLayout2D);
  const handleSaveMachinePlantPosition = useGmaoStore((s) => s.handleSaveMachinePlantPosition);
  const handleResetPlantLayout2D = useGmaoStore((s) => s.handleResetPlantLayout2D);

  const [editMode, setEditMode] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'RUNNING' | 'MAINTENANCE' | 'STOPPED'>('ALL');
  const [selectedMachine, setSelectedMachine] = useState<IMachine | null>(null);
  const [draggingCode, setDraggingCode] = useState<string | null>(null);
  const [draftPos, setDraftPos] = useState<{ xPct: number; yPct: number } | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragMovedRef = useRef(false);

  const snapshot = useMemo(
    () =>
      buildPlantLayout2DNodes({
        machines,
        zones,
        correctiveInterventions,
        preventiveTasks,
        layoutConfig: plantLayout2D,
      }),
    [machines, zones, correctiveInterventions, preventiveTasks, plantLayout2D]
  );

  const filteredNodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.nodes.filter((n) => {
      if (statusFilter !== 'ALL' && n.liveStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        n.machineCode.toLowerCase().includes(q) ||
        n.machineName.toLowerCase().includes(q) ||
        n.zoneLabel.toLowerCase().includes(q)
      );
    });
  }, [snapshot.nodes, search, statusFilter]);

  const computePctFromEvent = (e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const rawX = ((e.clientX - rect.left) / rect.width) * 100;
    const rawY = ((e.clientY - rect.top) / rect.height) * 100;
    return clampPlantPosition(rawX, rawY);
  };

  const handleNodePointerDown = (e: React.PointerEvent, node: PlantLayout2DNode) => {
    if (!editMode || !canEditLayout) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragMovedRef.current = false;
    setDraggingCode(node.machineCode);
    setDraftPos({ xPct: node.xPct, yPct: node.yPct });
  };

  const handleNodePointerMove = (e: React.PointerEvent) => {
    if (!draggingCode || !editMode) return;
    const next = computePctFromEvent(e);
    if (!next) return;
    dragMovedRef.current = true;
    setDraftPos(next);
  };

  const handleNodePointerUp = (e: React.PointerEvent, node: PlantLayout2DNode) => {
    if (!draggingCode || draggingCode !== node.machineCode) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if not captured
    }
    if (dragMovedRef.current && draftPos) {
      handleSaveMachinePlantPosition(node.machineCode, draftPos.xPct, draftPos.yPct, node.zoneKey);
      showToast?.(`Position de ${node.machineCode} enregistrée sur le Plan 2D.`, 'success');
    }
    setDraggingCode(null);
    setDraftPos(null);
  };

  const statusPillStyle = (status: PlantLayout2DNode['liveStatus']) => {
    if (status === 'STOPPED') {
      return {
        ring: 'border-rose-500 bg-rose-50/95 dark:bg-rose-950/90 text-rose-900 dark:text-rose-100 shadow-rose-500/20',
        dot: 'bg-rose-500 animate-pulse',
        label: 'Arrêt critique',
      };
    }
    if (status === 'MAINTENANCE') {
      return {
        ring: 'border-amber-500 bg-amber-50/95 dark:bg-amber-950/90 text-amber-900 dark:text-amber-100 shadow-amber-500/20',
        dot: 'bg-amber-500',
        label: 'BT Ouvert',
      };
    }
    return {
      ring: 'border-emerald-500/80 bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-slate-100 shadow-emerald-500/10',
      dot: 'bg-emerald-500',
      label: 'En service',
    };
  };

  return (
    <div className="space-y-3.5">
      {/* Control & Legend Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
              statusFilter === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
            }`}
          >
            <Factory className="w-3.5 h-3.5" />
            <span>Actives : {snapshot.summary.totalActive}</span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'RUNNING' ? 'ALL' : 'RUNNING')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
              statusFilter === 'RUNNING'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>En service : {snapshot.summary.runningCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'MAINTENANCE' ? 'ALL' : 'MAINTENANCE')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
              statusFilter === 'MAINTENANCE'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Maintenance : {snapshot.summary.maintenanceCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'STOPPED' ? 'ALL' : 'STOPPED')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
              statusFilter === 'STOPPED'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Arrêt critique : {snapshot.summary.stoppedCount}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Localiser une machine..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 w-44 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            />
          </div>

          {canEditLayout && (
            <>
              <button
                type="button"
                onClick={() => setEditMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  editMode
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                }`}
              >
                {editMode ? <Move className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                <span>{editMode ? 'Mode Édition Actif (Glisser)' : 'Positionner les machines'}</span>
              </button>

              {Object.keys(plantLayout2D?.positions || {}).length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    handleResetPlantLayout2D();
                    showToast?.('Plan 2D réinitialisé en disposition automatique par zone.', 'info');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                  title="Réinitialiser les positions personnalisées"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Auto-Grille</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* 2D Interactive Architectural Floorplan Canvas */}
      {snapshot.nodes.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-12 text-center space-y-2">
          <MapIcon className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-black text-slate-800 dark:text-slate-100">
            Aucune machine active à cartographier
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Enregistrez des machines actives et affectez-les à vos zones pour activer la cartographie 2D en temps réel.
          </p>
        </div>
      ) : (
        <div
          ref={canvasRef}
          data-testid="plant-layout-2d-canvas"
          className="relative w-full h-[540px] sm:h-[600px] rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50 dark:bg-[#0d121c] overflow-hidden select-none shadow-inner"
          style={{
            backgroundImage:
              'radial-gradient(circle, rgba(148,163,184,0.28) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        >
          {/* Zone Architectural Frames */}
          {snapshot.zoneFrames.map((frame) => (
            <div
              key={frame.zoneKey}
              className="absolute rounded-2xl border border-dashed border-slate-300/90 dark:border-slate-700/80 bg-white/45 dark:bg-slate-900/40 pointer-events-none"
              style={{
                left: `${frame.xPct}%`,
                top: `${frame.yPct}%`,
                width: `${frame.wPct}%`,
                height: `${frame.hPct}%`,
              }}
            >
              <div className="px-3 py-1.5 flex items-center justify-between gap-2 border-b border-slate-200/60 dark:border-slate-800/70">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate">
                  {frame.zoneLabel}
                </span>
                <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 shrink-0">
                  {frame.machineCount} éq.
                  {frame.stoppedCount > 0 ? ` • ${frame.stoppedCount} arrêt` : ''}
                </span>
              </div>
            </div>
          ))}

          {/* Interactive Machine Nodes */}
          {filteredNodes.map((node) => {
            const isDragging = draggingCode === node.machineCode;
            const posX = isDragging && draftPos ? draftPos.xPct : node.xPct;
            const posY = isDragging && draftPos ? draftPos.yPct : node.yPct;
            const style = statusPillStyle(node.liveStatus);

            return (
              <button
                key={node.machineCode}
                type="button"
                aria-label={`Machine ${node.machineCode} — ${node.machineName} (${style.label})`}
                onPointerDown={(e) => handleNodePointerDown(e, node)}
                onPointerMove={handleNodePointerMove}
                onPointerUp={(e) => handleNodePointerUp(e, node)}
                onClick={() => {
                  if (editMode) return;
                  setSelectedMachine(node.machineRaw as IMachine);
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 px-2.5 py-1.5 text-left transition-shadow min-w-[120px] max-w-[165px] shadow-sm ${
                  style.ring
                } ${
                  editMode
                    ? isDragging
                      ? 'cursor-grabbing z-30 scale-105 shadow-lg ring-2 ring-blue-500'
                      : 'cursor-grab z-20 hover:ring-2 hover:ring-blue-400'
                    : 'cursor-pointer z-10 hover:scale-[1.03] hover:shadow-md'
                }`}
                style={{
                  left: `${posX}%`,
                  top: `${posY}%`,
                  touchAction: editMode ? 'none' : 'auto',
                }}
                title={
                  editMode
                    ? `Glisser pour repositionner ${node.machineCode}`
                    : `Cliquer pour ouvrir le Passeport 360° de ${node.machineCode}`
                }
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
                    <span className="font-mono text-[11px] font-black truncate">
                      {node.machineCode}
                    </span>
                  </div>
                  {editMode && <Move className="w-3 h-3 text-blue-500 shrink-0" />}
                </div>
                <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 truncate mt-0.5">
                  {node.machineName}
                </div>
                {(node.openCorrectiveCount > 0 || node.overduePreventiveCount > 0) && (
                  <div className="flex items-center gap-1 mt-1">
                    {node.openCorrectiveCount > 0 && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black font-mono">
                        <Wrench className="w-2.5 h-2.5" />
                        {node.openCorrectiveCount} BT
                      </span>
                    )}
                    {node.overduePreventiveCount > 0 && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-black font-mono">
                        <Calendar className="w-2.5 h-2.5" />
                        {node.overduePreventiveCount} PM
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })}

          {/* Subtle Helper Caption */}
          <div className="absolute bottom-2.5 right-3 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700 text-[10px] font-semibold text-slate-500 dark:text-slate-400 pointer-events-none">
            {editMode
              ? 'Glissez-déposez les équipements — sauvegarde automatique SSOT'
              : 'Cliquez sur une machine pour ouvrir son Passeport 360°'}
          </div>
        </div>
      )}

      {/* Machine Passport 360° Modal opened directly from 2D Map */}
      {selectedMachine && (
        <MachinePassport360Modal
          machine={selectedMachine}
          onClose={() => setSelectedMachine(null)}
        />
      )}
    </div>
  );
}
