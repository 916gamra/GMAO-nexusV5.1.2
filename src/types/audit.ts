/**
 * Append-Only Enterprise Audit Event Types (AUDIT-LEDGER-P0)
 * Records immutable before/after snapshots for critical GMAO state mutations.
 */

export type AuditEntityType =
  | 'STOCK_ITEM'
  | 'MACHINE'
  | 'COMP_TEMPLATE'
  | 'WAREHOUSE_ITEM'
  | 'CORRECTIVE_BT'
  | 'PREVENTIVE_EXECUTION'
  | 'PREVENTIVE_PLAN'
  | 'SORTIE_DEMAND'
  | 'REPLENISHMENT_ORDER'
  | 'FINANCIAL_BUDGET'
  | 'CURRENCY_CONFIG'
  | 'BACKUP_RESTORE'
  | 'FIELD_LEDGER_ENVELOPE'
  | 'CYCLE_COUNT_SESSION'
  | 'SLA_POLICY';

export type AuditActionType =
  | 'STOCK_INITIAL_CHANGED'
  | 'STOCK_PRICE_CHANGED'
  | 'STOCK_INITIAL_AND_PRICE_CHANGED'
  | 'STOCK_INVENTORY_ADJUSTED'
  | 'STOCK_AUTO_CRITICALITY_UPGRADED'
  | 'INVENTORY_BATCH_ADJUSTED'
  | 'MACHINE_ARCHIVED'
  | 'MACHINE_RESTORED'
  | 'COMP_TEMPLATE_PM_MASTER_UPDATE'
  | 'COMP_TEMPLATE_PM_MOUNT_INHERITED'
  | 'PREVENTIVE_MTBF_PROPOSAL_ADOPTED'
  | 'ASSET_SWAP'
  | 'VALIDATION_APPROVED'
  | 'VALIDATION_REJECTED'
  | 'VALIDATION_NEEDS_CLARIFICATION'
  | 'PO_CREATED'
  | 'PO_STATUS_CHANGED'
  | 'PO_RECEIVED'
  | 'PO_CANCELLED'
  | 'BUDGET_UPDATED'
  | 'CURRENCY_CONFIG_UPDATED'
  | 'BACKUP_RESTORED'
  | 'WORKSPACE_PROFILE_UPDATED'
  | 'COORDINATOR_DIRECT_EXECUTION'
  | 'HSE_HABILITATION_OVERRIDE'
  | 'PROXY_UNLINKED_SORTIE'
  | 'FIELD_LEDGER_RETURN_INGESTED'
  | 'BT_AUTO_UNBLOCKED_ON_PO_RECEIPT'
  | 'WORK_ORDER_STREAM_UPDATED'
  | 'PREVENTIVE_CHECKLIST_FAILED_AUTO_DI'
  | 'WORKFORCE_SCHEDULE_REASSIGNED'
  | 'CYCLE_COUNT_RECONCILED'
  | 'CORRECTIVE_SLA_ESCALATED'
  | 'SLA_POLICY_UPDATED'
  | 'STOCK_MRP_ROP_APPLIED'
  | 'RCM_PRIORITY_OVERRIDDEN'
  | 'CBM_TREND_WARNING_TRIGGERED'
  | string;

/** Immutable snapshot stored on audit ledger entries (object map or null when entity did not exist). */
export type AuditSnapshot = Readonly<Record<string, unknown>> | null;

export interface IAuditEvent {
  id: string;
  ts: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  actionType: AuditActionType;
  entityType: AuditEntityType | string;
  entityId: string;
  before: AuditSnapshot;
  after: AuditSnapshot;
  meta?: {
    ip?: string;
    userAgent?: string;
    summary?: string;
    [key: string]: unknown;
  };
}
