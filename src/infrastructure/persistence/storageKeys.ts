/**
 * Canonical keys only — single source of truth for persistence key names.
 * Refer to docs/DATA_SSOT.md for the full entity & relational schema.
 */
export const STORAGE_KEYS = {
  // 1. Machines & Topology Master
  MACHINES: 'gmao_machines_v2',
  GENERAL_SYSTEM_TYPES: 'gmao_general_system_types_v1',
  FAMILIES: 'gmao_families_v2',
  TEMPLATES: 'gmao_templates_v2',
  BLUEPRINTS: 'gmao_blueprints_v2',
  ZONES: 'gmao_zones_v2',
  MACHINE_BOM: 'gmao_machine_bom_ledger_v1',

  // 2. Stock & Movements
  RAW_STOCK: 'gmao_raw_stock_v8',
  STOCK_TYPES: 'gmao_types_v5',
  PDR_GROUPS: 'gmao_pdr_groups_v1',
  DESIGNATIONS: 'gmao_designations_v3',
  MOUVEMENTS: 'gmao_mouvements_v2',
  SORTIE_DEMANDS: 'gmao_sortie_demands_v1',
  REPLENISHMENT_ORDERS: 'gmao_replenishment_orders_v1',
  CYCLE_COUNT_SESSIONS: 'gmao_cycle_count_sessions_v1',

  // 3. Preventive Maintenance
  PREVENTIVE_TASKS: 'gmao_preventive_tasks_v9',
  PREVENTIVE_ACTIONS: 'gmao_preventive_actions_v3',
  PREVENTIVE_GUIDES: 'gmao_preventive_guides_v3',
  PREVENTIVE_PLANS: 'gmao_preventive_plans_v3',
  PREVENTIVE_EXECUTIONS: 'gmao_preventive_executions_v1',
  METER_READINGS: 'gmao_meter_readings_v1',
  CBM_MANUAL_RULES: 'gmao_cbm_manual_rules_v1',

  // 4. Corrective Maintenance
  CORRECTIVE_INTERVENTIONS: 'gmao_corrective_interventions_v4',
  CORRECTIVE_ACTIONS_BY_PANNE: 'gmao_corrective_actions_by_panne_v4',
  CORRECTIVE_PANNE_CATEGORIES: 'gmao_corrective_panne_categories_v4',
  CORRECTIVE_TRAVAUX: 'gmao_corrective_travaux_v4',
  CORRECTIVE_INTERVENANTS: 'gmao_corrective_intervenants_v4',
  CORRECTIVE_ACTIVE_LIVE: 'gmao_corrective_active_live',
  CORRECTIVE_DI_PRESET: 'gmao_corrective_di_preset_v1',
  WORKSHOP_ORDERS: 'gmao_workshop_orders_v1',
  NEED_REQUESTS: 'gmao_need_requests_v1',
  ISO14224_CUSTOM_CODES: 'gmao_iso14224_custom_codes_v1',

  // 5. Personnel & Users
  PERSONNEL: 'gmao_personnel_users_v2',
  TECHNICIANS: 'gmao_technicians_v2',
  OPERATIONS: 'gmao_operations_v2',

  // 6. Warehouse / Entrepôt
  WAREHOUSE_ITEMS: 'gmao_warehouse_items_v3',
  ENTREPOT_COMPONENTS: 'gmao_entrepot_components_v3',
  COMP_GROUPS: 'gmao_comp_groups_v2',
  COMP_FAMILIES: 'gmao_comp_families_v3',
  COMP_TEMPLATES: 'gmao_comp_templates_v3',
  PART_GROUPS: 'gmao_part_groups_v1',
  PART_TYPES: 'gmao_part_types_v2',
  PART_DESIGNATIONS: 'gmao_part_designations_v2',

  // 7. Sortie Externe & Bobinage
  SORTIE_EXTERNE: 'gmao_sortie_externe_bobinage_v1',

  // 8. System & Migration Flags
  DEMO_MODE: 'gmao_demo_data_loaded_v1',
  START_MODE: 'gmao_start_mode',
  STORAGE_MIGRATED: 'gmao_storage_migrated_v1',
  FULL_STATE_SNAPSHOT: 'gmao_full_state_v1',

  // 9. Appearance & Ergonomics Preferences
  DEVICE_MODE: 'gmao_device_mode',
  SIDEBAR_STYLE: 'gmao_sidebar_style',
  SIDEBAR_BEHAVIOR: 'gmao_sidebar_behavior',
  SIDEBAR_THEME: 'gmao_sidebar_theme',
  DESKTOP_SIDEBAR_COLLAPSED: 'gmao_desktop_sidebar_collapsed',
  TABS_CAPSULE_MODE: 'gmao_tabs_capsule_mode',
  THEME: 'gmao_theme',
  DENSITY: 'gmao_density',
  ACCENT_COLOR: 'gmao_accent_color',
  ANIMATIONS: 'gmao_animations',
  HEADER_CLOCK: 'gmao_header_clock',
  ACTIVE_TAB: 'gmao_active_tab',
  LANGUAGE: 'gmao_language',
  SETTINGS_TARGET_TAB: 'gmao_settings_target_tab',
  GUIDE_TARGET_DOC: 'gmao_guide_target_doc',
  SORTIE_TARGET_SUBTAB: 'gmao_sortie_target_subtab',
  EQUIPMENT_FOCUS_ID: 'gmao_equipment_focus_id',
  PREVENTIVE_TARGET_MACHINE: 'gmao_preventive_target_machine',
  SHARED_FOLDER_PATH: 'gmao_shared_folder_path',
  DATA_FOLDER_LABEL: 'gmao_data_folder_label',
  STORAGE_MODE: 'gmao_storage_mode_v1',
  DATA_FOLDER_LAST_SYNC_AT: 'gmao_data_folder_last_sync_at_v1',
  AUTO_WRITE_EXCEL: 'gmao_auto_write_excel',
  POLLING_INTERVAL: 'gmao_polling_interval',
  CACHE_CEILING_MB: 'gmao_cache_ceiling_mb',
  STORAGE_CEILING_MB: 'gmao_storage_ceiling_mb',
  ADMIN_ROLE: 'gmao_admin_role',
  MIGRATION_AUTH_V1: 'gmao_migration_auth_v1',
  AUTH_ACCOUNTS: 'gmao_auth_accounts_v2',
  LICENSE_RECORD: 'gmao_license_record_v1',
  REMEMBERED_LICENSE_KEY: 'gmao_workshop_remembered_license_v1',
  LOGIN_ATTEMPTS: 'gmao_login_attempts_v1',
  ONBOARDING_DISMISSED: 'gmao_onboarding_dismissed_v1',
  ERROR_REPORTS: 'gmao_error_reports',
  ANALYTICS_EVENTS: 'gmao_analytics_events',
  WIZARD_FEATURE_FLAGS: 'gmao_wizard_feature_flags_v1',
  CURRENCY_CONFIG: 'gmao_currency_config_v1',
  FINANCIAL_BUDGETS: 'gmao_financial_budgets_v1',
  FINANCIAL_BUDGETS_BY_YEAR: 'gmao_financial_budgets_by_year_v1',
  EXCHANGE_RATES: 'gmao_historical_exchange_rates_v1',
  AUDIT_EVENTS: 'gmao_audit_events_v1',
  WORKSPACE_PROFILE: 'gmao_workspace_profile_v1',
  ATELIER_NOTES: 'gmao_atelier_notes_v1',
  SHIFT_HANDOVERS: 'gmao_shift_handovers_v1',
  PLANT_LAYOUT_2D: 'gmao_plant_layout_2d_v1',
  MACHINE_DOCUMENTS: 'gmao_machine_documents_v1',
  REGULATORY_CONTROLS: 'gmao_regulatory_controls_v1',
  SUPPLIER_CONTRACTS: 'gmao_supplier_contracts_v1',
  TECHNICIAN_HABILITATIONS: 'gmao_technician_habilitations_v1',
  SLA_POLICY_CONFIG: 'gmao_sla_policy_config_v1',
  OEE_SHIFT_LOGS: 'gmao_oee_shift_logs_v1',
  ILUO_POLYVALENCE_MATRIX: 'gmao_iluo_polyvalence_matrix_v1',
  TPM_FUGUAI_TAGS: 'gmao_tpm_fuguai_tags_v1',
  METROLOGY_INSTRUMENTS: 'gmao_metrology_instruments_v1',
  METROLOGY_MEASUREMENTS: 'gmao_metrology_measurements_v1',
  IDB_OFFLOADED_KEYS: 'gmao_idb_offloaded_keys_v1',
  IDB_PRIMARY_MIGRATED: 'gmao_idb_primary_migrated_v1',
};

/**
 * Heavy domain & historical collections that belong in IndexedDB as primary durable storage.
 * Kept in non-evictable RAM mirror for synchronous reads; offloaded from localStorage automatically
 * when large or under quota pressure so the 5MB localStorage ceiling never truncates factory history.
 */
export const IDB_PRIMARY_KEYS: ReadonlySet<string> = new Set<string>([
  STORAGE_KEYS.FULL_STATE_SNAPSHOT,
  STORAGE_KEYS.MACHINES,
  STORAGE_KEYS.GENERAL_SYSTEM_TYPES,
  STORAGE_KEYS.FAMILIES,
  STORAGE_KEYS.TEMPLATES,
  STORAGE_KEYS.BLUEPRINTS,
  STORAGE_KEYS.ZONES,
  STORAGE_KEYS.MACHINE_BOM,
  STORAGE_KEYS.RAW_STOCK,
  STORAGE_KEYS.STOCK_TYPES,
  STORAGE_KEYS.PDR_GROUPS,
  STORAGE_KEYS.DESIGNATIONS,
  STORAGE_KEYS.MOUVEMENTS,
  STORAGE_KEYS.SORTIE_DEMANDS,
  STORAGE_KEYS.REPLENISHMENT_ORDERS,
  STORAGE_KEYS.PREVENTIVE_TASKS,
  STORAGE_KEYS.PREVENTIVE_ACTIONS,
  STORAGE_KEYS.PREVENTIVE_GUIDES,
  STORAGE_KEYS.PREVENTIVE_PLANS,
  STORAGE_KEYS.PREVENTIVE_EXECUTIONS,
  STORAGE_KEYS.METER_READINGS,
  STORAGE_KEYS.CBM_MANUAL_RULES,
  STORAGE_KEYS.CORRECTIVE_INTERVENTIONS,
  STORAGE_KEYS.CORRECTIVE_ACTIONS_BY_PANNE,
  STORAGE_KEYS.CORRECTIVE_PANNE_CATEGORIES,
  STORAGE_KEYS.CORRECTIVE_TRAVAUX,
  STORAGE_KEYS.CORRECTIVE_INTERVENANTS,
  STORAGE_KEYS.WORKSHOP_ORDERS,
  STORAGE_KEYS.NEED_REQUESTS,
  STORAGE_KEYS.ISO14224_CUSTOM_CODES,
  STORAGE_KEYS.PERSONNEL,
  STORAGE_KEYS.TECHNICIANS,
  STORAGE_KEYS.OPERATIONS,
  STORAGE_KEYS.WAREHOUSE_ITEMS,
  STORAGE_KEYS.ENTREPOT_COMPONENTS,
  STORAGE_KEYS.COMP_GROUPS,
  STORAGE_KEYS.COMP_FAMILIES,
  STORAGE_KEYS.COMP_TEMPLATES,
  STORAGE_KEYS.PART_GROUPS,
  STORAGE_KEYS.PART_TYPES,
  STORAGE_KEYS.PART_DESIGNATIONS,
  STORAGE_KEYS.SORTIE_EXTERNE,
  STORAGE_KEYS.FINANCIAL_BUDGETS,
  STORAGE_KEYS.FINANCIAL_BUDGETS_BY_YEAR,
  STORAGE_KEYS.AUDIT_EVENTS,
  STORAGE_KEYS.ATELIER_NOTES,
  STORAGE_KEYS.SHIFT_HANDOVERS,
  STORAGE_KEYS.PLANT_LAYOUT_2D,
  STORAGE_KEYS.MACHINE_DOCUMENTS,
  STORAGE_KEYS.REGULATORY_CONTROLS,
  STORAGE_KEYS.SUPPLIER_CONTRACTS,
  STORAGE_KEYS.TECHNICIAN_HABILITATIONS,
  STORAGE_KEYS.OEE_SHIFT_LOGS,
  STORAGE_KEYS.ILUO_POLYVALENCE_MATRIX,
  STORAGE_KEYS.TPM_FUGUAI_TAGS,
  STORAGE_KEYS.METROLOGY_INSTRUMENTS,
  STORAGE_KEYS.METROLOGY_MEASUREMENTS,
]);

/**
 * Keys that should live exclusively in IndexedDB (+ RAM mirror) whenever IndexedDB is supported,
 * never duplicating the entire database inside 5MB localStorage.
 */
export const IDB_ONLY_KEYS: ReadonlySet<string> = new Set<string>([
  STORAGE_KEYS.FULL_STATE_SNAPSHOT,
  STORAGE_KEYS.MACHINE_DOCUMENTS,
]);

/**
 * Legacy keys to migrate FROM → canonical (read once on startup, then removed).
 * Order matters: newer legacy versions are listed first so the freshest legacy data wins if multiple exist.
 */
export const LEGACY_KEY_MAP = {
  // Machines & Topology
  gmao_machines: STORAGE_KEYS.MACHINES,
  gmao_machines_registered_v6: STORAGE_KEYS.MACHINES,
  gmao_machines_catalog_v3: STORAGE_KEYS.MACHINES,
  gmao_machines_catalog_v2: STORAGE_KEYS.MACHINES,
  gmao_machines_catalog_v1: STORAGE_KEYS.MACHINES,
  gmao_families: STORAGE_KEYS.FAMILIES,
  gmao_families_v1: STORAGE_KEYS.FAMILIES,
  gmao_templates: STORAGE_KEYS.TEMPLATES,
  gmao_templates_v1: STORAGE_KEYS.TEMPLATES,
  gmao_blueprints_v1: STORAGE_KEYS.BLUEPRINTS,
  gmao_zones: STORAGE_KEYS.ZONES,
  gmao_zones_v1: STORAGE_KEYS.ZONES,

  // Stock & Movements
  gmao_raw_stock_v7: STORAGE_KEYS.RAW_STOCK,
  gmao_raw_stock_v6: STORAGE_KEYS.RAW_STOCK,
  gmao_raw_stock_v5: STORAGE_KEYS.RAW_STOCK,
  gmao_raw_stock_v4: STORAGE_KEYS.RAW_STOCK,
  gmao_raw_stock_v3: STORAGE_KEYS.RAW_STOCK,
  gmao_raw_stock_v2: STORAGE_KEYS.RAW_STOCK,
  gmao_raw_stock_v1: STORAGE_KEYS.RAW_STOCK,
  gmao_spare_parts: STORAGE_KEYS.RAW_STOCK,
  gmao_types: STORAGE_KEYS.STOCK_TYPES,
  gmao_types_v4: STORAGE_KEYS.STOCK_TYPES,
  gmao_types_v3: STORAGE_KEYS.STOCK_TYPES,
  gmao_types_v2: STORAGE_KEYS.STOCK_TYPES,
  gmao_types_v1: STORAGE_KEYS.STOCK_TYPES,
  gmao_pdr_groups: STORAGE_KEYS.PDR_GROUPS,
  gmao_designations_v2: STORAGE_KEYS.DESIGNATIONS,
  gmao_designations_v1: STORAGE_KEYS.DESIGNATIONS,
  gmao_diagnostics: STORAGE_KEYS.DESIGNATIONS,
  gmao_mouvements: STORAGE_KEYS.MOUVEMENTS,
  gmao_mouvements_v1: STORAGE_KEYS.MOUVEMENTS,
  gmao_movements: STORAGE_KEYS.MOUVEMENTS,

  // Preventive
  gmao_preventive_tasks_v8: STORAGE_KEYS.PREVENTIVE_TASKS,
  gmao_preventive_tasks_v7: STORAGE_KEYS.PREVENTIVE_TASKS,
  gmao_preventive_tasks_v6: STORAGE_KEYS.PREVENTIVE_TASKS,
  gmao_preventive_tasks_v2: STORAGE_KEYS.PREVENTIVE_TASKS,
  gmao_preventive_tasks: STORAGE_KEYS.PREVENTIVE_TASKS,
  gmao_preventive_actions_v2: STORAGE_KEYS.PREVENTIVE_ACTIONS,
  gmao_preventive_actions_v1: STORAGE_KEYS.PREVENTIVE_ACTIONS,
  gmao_preventive_guides_v2: STORAGE_KEYS.PREVENTIVE_GUIDES,
  gmao_preventive_guides_v1: STORAGE_KEYS.PREVENTIVE_GUIDES,
  gmao_preventive_plans_v2: STORAGE_KEYS.PREVENTIVE_PLANS,
  gmao_preventive_plans_v1: STORAGE_KEYS.PREVENTIVE_PLANS,

  // Corrective
  gmao_corrective_interventions: STORAGE_KEYS.CORRECTIVE_INTERVENTIONS,
  gmao_corrective_interventions_v3: STORAGE_KEYS.CORRECTIVE_INTERVENTIONS,
  gmao_corrective_interventions_v2: STORAGE_KEYS.CORRECTIVE_INTERVENTIONS,
  gmao_corrective_interventions_v1: STORAGE_KEYS.CORRECTIVE_INTERVENTIONS,
  gmao_corrective_interventions_v800: STORAGE_KEYS.CORRECTIVE_INTERVENTIONS,
  gmao_interventions_history: STORAGE_KEYS.CORRECTIVE_INTERVENTIONS,
  gmao_corrective_actions_by_panne_v2: STORAGE_KEYS.CORRECTIVE_ACTIONS_BY_PANNE,
  gmao_corrective_actions_by_panne_v1: STORAGE_KEYS.CORRECTIVE_ACTIONS_BY_PANNE,
  gmao_corrective_panne_categories_v1: STORAGE_KEYS.CORRECTIVE_PANNE_CATEGORIES,
  gmao_corrective_travaux_v1: STORAGE_KEYS.CORRECTIVE_TRAVAUX,
  gmao_corrective_intervenants_v1: STORAGE_KEYS.CORRECTIVE_INTERVENANTS,

  // Users & Personnel
  gmao_users_v2: STORAGE_KEYS.PERSONNEL,
  gmao_users: STORAGE_KEYS.PERSONNEL,
  gmao_technicians: STORAGE_KEYS.TECHNICIANS,
  gmao_technicians_v1: STORAGE_KEYS.TECHNICIANS,
  gmao_operations: STORAGE_KEYS.OPERATIONS,
  gmao_operations_v1: STORAGE_KEYS.OPERATIONS,

  // Warehouse
  gmao_warehouse_items_v2: STORAGE_KEYS.WAREHOUSE_ITEMS,
  gmao_warehouse_items_v1: STORAGE_KEYS.WAREHOUSE_ITEMS,
  gmao_warehouse_items: STORAGE_KEYS.WAREHOUSE_ITEMS,
  gmao_entrepot_components_v2: STORAGE_KEYS.ENTREPOT_COMPONENTS,
  gmao_entrepot_components_v1: STORAGE_KEYS.ENTREPOT_COMPONENTS,
  gmao_comp_groups_v1: STORAGE_KEYS.COMP_GROUPS,
  gmao_comp_families_v2: STORAGE_KEYS.COMP_FAMILIES,
  gmao_comp_families_v1: STORAGE_KEYS.COMP_FAMILIES,
  gmao_comp_templates_v2: STORAGE_KEYS.COMP_TEMPLATES,
  gmao_comp_templates_v1: STORAGE_KEYS.COMP_TEMPLATES,
  gmao_part_groups: STORAGE_KEYS.PART_GROUPS,
  gmao_part_types_v1: STORAGE_KEYS.PART_TYPES,
  gmao_part_types: STORAGE_KEYS.PART_TYPES,
  gmao_part_designations_v1: STORAGE_KEYS.PART_DESIGNATIONS,
  gmao_part_designations: STORAGE_KEYS.PART_DESIGNATIONS,
};

/**
 * Obsolete initialization / flag keys to clean up during migration
 */
export const OBSOLETE_FLAG_KEYS = [
  'gmao_preventive_initialized_v1',
  'gmao_corrective_initialized_v800',
  'gmao_sortie_externe_initialized_v1',
];

/**
 * All legacy keys as an array for quota cleanup and migration sweeps
 */
export const ALL_LEGACY_KEYS = [
  ...Object.keys(LEGACY_KEY_MAP),
  ...OBSOLETE_FLAG_KEYS,
];
