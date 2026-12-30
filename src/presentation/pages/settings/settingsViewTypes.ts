import type {
  IStockItem,
  IMouvement,
  IMachine,
  IMachineFamily,
  IMachineTemplate,
  IZone,
  ITechnician,
  IOperation,
  StockType,
  IWarehouseItem,
} from '../../../types/domain';
import type {
  PreventiveTaskItem,
  CorrectiveInterventionItem,
  MachineElement,
  SortieExterneItem,
  StateUpdater,
} from '../../../types/store';
import type { AuthActor } from '../../../core/security/AuthorizationService';

export interface LinkedFileHandleLike {
  getFile: () => Promise<{ size: number; lastModified: number }>;
}

export interface SettingsAccountSummary {
  id: string;
  code?: string;
  username?: string;
  name?: string;
  libelle?: string;
  role: string;
  titleFr?: string;
  avatar?: string;
  badgeColor?: string;
  description?: string;
  personnelId?: string | null;
  personnelName?: string | null;
  id_zone?: string | null;
  specialite?: string | null;
  isActive?: boolean;
}

export interface SettingsAuthContextShape {
  user?: (AuthActor & { id?: string; username?: string; name?: string }) | null;
  getAvailableAccounts?: (includeInactive?: boolean) => SettingsAccountSummary[];
  updateUserPassword?: (username: string, newPass: string, masterPin?: string) => Promise<unknown>;
  resetAllAccountsToDefaults?: (masterPin?: string) => Promise<boolean>;
  switchSessionToUser?: (username: string, masterPin?: string) => Promise<unknown>;
  isVaultExists?: boolean;
  isVaultUnlocked?: boolean;
}

export interface SettingsViewProps {
  rawStock?: IStockItem[];
  setRawStock?: (val: StateUpdater<IStockItem[]>) => void;
  mouvements?: IMouvement[];
  setMouvements?: (val: StateUpdater<IMouvement[]>) => void;
  machines?: IMachine[];
  setMachines?: (val: StateUpdater<IMachine[]>) => void;
  families?: IMachineFamily[];
  setFamilies?: (val: StateUpdater<IMachineFamily[]>) => void;
  templates?: IMachineTemplate[];
  setTemplates?: (val: StateUpdater<IMachineTemplate[]>) => void;
  zones?: IZone[];
  setZones?: (val: StateUpdater<IZone[]>) => void;
  technicians?: ITechnician[];
  setTechnicians?: (val: StateUpdater<ITechnician[]>) => void;
  operations?: IOperation[];
  setOperations?: (val: StateUpdater<IOperation[]>) => void;
  types?: Array<StockType | string>;
  setTypes?: (val: StateUpdater<StockType[]>) => void;
  warehouseItems?: IWarehouseItem[];
  sortiesExterne?: SortieExterneItem[];
  preventiveTasks?: PreventiveTaskItem[];
  setPreventiveTasks?: (val: StateUpdater<PreventiveTaskItem[]>) => void;
  correctiveInterventions?: CorrectiveInterventionItem[];
  setCorrectiveInterventions?: (val: StateUpdater<CorrectiveInterventionItem[]>) => void;
  machineElementsLedger?: MachineElement[];
  setMachineElementsLedger?: (val: StateUpdater<MachineElement[]>) => void;
  onResetCorrective?: () => void;
  onBulkImportCorrective?: (items: CorrectiveInterventionItem[]) => void;
  onLoadDemoData?: () => void;
  onClearAllForRealFactory?: () => Promise<unknown> | void;
  onLoadDemoSection?: (section: string) => void;
  onClearDemoSection?: (section: string) => void;
  onExportExcel?: () => void;
  onDownloadBlankTemplate?: () => void;
  showToast?: (message: string, type?: string) => void;
  linkedFileHandle?: LinkedFileHandleLike | null;
  linkedFileName?: string | null;
  onDirectLink?: () => void;
  initialTab?: string;
  onNavigateToTab?: (tab: string) => void;
  [key: string]: unknown;
}
