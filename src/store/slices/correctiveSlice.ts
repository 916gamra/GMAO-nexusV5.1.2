import { normalizeIso14224CustomCodes } from '../../domain/corrective/iso14224FailureCatalog';
import type { IWorkshopOrder } from '../../domain/corrective/workshopOrderService';
import type { INeedRequest } from '../../domain/corrective/needRequestService';
import type {
  CorrectiveIntervenantEntry,
  CorrectiveInterventionItem,
} from '../../types/store';
import { getInitialCorrective } from './storeBootstrapSlice';
import {
  type CorrectiveSliceKeys,
  type StoreGet,
  type StoreSet,
} from './corrective/correctiveHelpers';
import { createCorrectiveCatalogActions } from './corrective/correctiveCatalogActions';
import { createCorrectiveIntakeActions } from './corrective/correctiveIntakeActions';
import { createCorrectiveClosureActions } from './corrective/correctiveClosureActions';
import { createCorrectiveBridgeActions } from './corrective/correctiveBridgeActions';
import { createCorrectiveGovernanceActions } from './corrective/correctiveGovernanceActions';

export type { CorrectiveSliceKeys };

/**
 * Corrective Maintenance Zustand Slice orchestrator.
 * Composes five focused domain action modules with zero circular dependencies:
 * - `correctiveCatalogActions`: state setters, ISO 14224 custom codes, fault/action/work catalogs
 * - `correctiveIntakeActions`: DI intake, DI->BT conversion, live start, update, guarded delete, seed reset
 * - `correctiveClosureActions`: field submission, Maker-Checker SoD validation, direct BT closure & stock/TCO sync
 * - `correctiveBridgeActions`: Workshop Orders (BR/RECT) & Need Requests (DB + Fast-Track) bridge
 * - `correctiveGovernanceActions`: LOTO permits, RCA reports, Work Order Stream, SLA escalation & KPI/Pareto selectors
 */
export function createCorrectiveSlice(set: StoreSet, get: StoreGet): CorrectiveSliceKeys {
  const initialCorrective = getInitialCorrective();

  return {
    correctiveInterventions: initialCorrective.interventions as CorrectiveInterventionItem[],
    correctiveActionsByPanne: initialCorrective.actionsByPanne as Record<string, string[]>,
    correctivePanneCategories: initialCorrective.panneCategories as Record<string, string[]>,
    correctiveTravauxAFaire: initialCorrective.travauxAFaire as string[],
    correctiveIntervenants: initialCorrective.intervenants as CorrectiveIntervenantEntry[],
    iso14224CustomCodes: normalizeIso14224CustomCodes(initialCorrective.iso14224CustomCodes),
    activeLiveInterventionId: initialCorrective.activeLiveId as string | number | null,
    workshopOrders: initialCorrective.workshopOrders as IWorkshopOrder[],
    needRequests: initialCorrective.needRequests as INeedRequest[],

    ...createCorrectiveCatalogActions(set, get),
    ...createCorrectiveIntakeActions(get),
    ...createCorrectiveClosureActions(get),
    ...createCorrectiveBridgeActions(get),
    ...createCorrectiveGovernanceActions(get),
  };
}
