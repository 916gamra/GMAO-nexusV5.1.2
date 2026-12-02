export { Zone } from './Zone';
export {
  StockItem,
  buildConsumablePdrInventory,
  type ConsumablePdrInventoryItem,
} from './StockItem';
export {
  Blueprint,
  applyBlueprintPlanToActiveMachines,
  doesTaskMatchBlueprint,
  filterTasksByBlueprint,
  getBlueprintCommonFailuresForMachine,
  rankStockItemsByMachineBom,
  buildUnifiedMachineNexusElements,
  buildLedgerEntriesFromBlueprint,
  applyReplacementMovementToLedger,
  matchesExactOrBoundaryToken,
  type BlueprintPreventivePlanItem,
  type BlueprintCommonFailureItem,
  type BlueprintPdrItem,
  type BlueprintTheoreticalElement,
} from './Blueprint';
export {
  calculateElementWearHours,
  resolveInstallationCounter,
  discoverUnregisteredMachinePdrs,
  countWorkshopMountedElements,
  resolveNexusWorkspaceProjection,
  resolveDefaultMachineTechnician,
  countCriticalUncoveredElements,
  collectMachinePreventiveRefs,
  computeFleetHealthRadar,
  buildBlueprintPromotionPatch,
  buildNexusHierarchyTree,
  buildNexusSubsystemTree,
  type NexusWearComputation,
  type DiscoveredMachinePdr,
  type NexusWorkspaceProjection,
  type NexusFleetElementGap,
  type NexusFleetOrphanParentGap,
  type NexusFleetWearAlert,
  type NexusFleetHistoryGap,
  type NexusFleetHealthRadar,
  type BlueprintPromotionResult,
  type NexusHierarchyGroup,
  type NexusHierarchyTree,
  type NexusSubsystemBucketCode,
  type NexusSubsystemGroup,
  type NexusSubsystemTree,
} from './NexusEngine';
export { Machine } from './Machine';
export { CompTemplate } from './CompTemplate';
export { Technician } from './Technician';
export { CompFamily } from './CompFamily';
export {
  EntrepotItem,
  isComponentNature,
  isPartNature,
  isWarehouseComponent,
  isWarehousePart,
  type EntrepotItemNature,
} from './EntrepotItem';
export { Mouvement } from './Mouvement';
export { Operation } from './Operation';
export { Diagnostic } from './Diagnostic';
export { PartType } from './PartType';
export { PartDesignation } from './PartDesignation';
export { ReactiveCalculationEngine } from './services/ReactiveCalculationEngine';
export { ExcelFormulaEngine } from './services/ExcelFormulaEngine';
export { StockCalculationService } from './services/StockCalculationService';
export { IncrementalStockIndex } from './services/IncrementalStockIndex';
export {
  reconcileExternalRepairs,
  computeExecutiveMaintenanceSummary,
  computeMachineHealthSummary,
  computeDashboardActivityMix,
  computeStockComplianceRate,
  formatRateDisplay,
  resolveValidationStatusUpper,
  computeFieldPriorities,
  computeRecentFieldActivities,
  resolveDashboardWorkspaceProjection,
  type DashboardExternalRepairItem,
  type ReconciledExternalRepairsResult,
  type ExecutiveMaintenanceSummary,
  type DashboardMachineHealthSummary,
  type DashboardActivityMix,
  type FieldPriorityPreventiveItem,
  type FieldPriorityCorrectiveItem,
  type DashboardFieldPriorities,
  type DashboardFieldActivityItem,
  type DashboardWorkspaceProjection,
} from './DashboardEngine';



