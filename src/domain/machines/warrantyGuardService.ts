/**
 * @module warrantyGuardService
 * @description
 * Live machine warranty and OEM supplier contract guard evaluated during DI/BT creation
 * and Shift Rapid Proxy Entry so technicians/coordinators are alerted BEFORE consuming
 * internal spare parts stock or opening paid workshops on a covered asset.
 *
 * Reuses canonical date helpers from `regulatoryControlService.ts` to keep warranty expiry
 * calculation 100% consistent with the Compliance Governance radar.
 */

import type { IMachine } from '../../types/domain';
import type { ISupplierContract } from '../../types/complianceGovernance';
import {
  computeNextDueDate,
  diffDaysYmd,
  todayYmd,
} from '../compliance/regulatoryControlService';

export type WarrantyGuardSeverity = 'NONE' | 'ACTIVE_WARRANTY' | 'CONTRACT_COVERED';

export interface MachineWarrantyGuardResult {
  isCovered: boolean;
  isUnderWarranty: boolean;
  isContractCovered: boolean;
  isExpiringSoon: boolean;
  severity: WarrantyGuardSeverity;
  machineCode: string;
  machineName: string;
  warrantyEndDate: string | null;
  daysRemaining: number | null;
  supplierName: string | null;
  activeContractTitle: string | null;
  contractCode: string | null;
  contractEndDate: string | null;
  headlineFr: string;
  advisoryFr: string;
}

function normalizeToken(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function collectMachineTokens(machine: IMachine): string[] {
  return [
    machine.id_machine_registered,
    machine.id_machine,
    machine.code,
    machine.id,
    machine.designation,
    machine.nom,
  ]
    .map((v) => normalizeToken(String(v || '')))
    .filter((v) => v.length >= 2);
}

/**
 * Resolves whether a physical machine is currently covered by its manufacturer warranty
 * (`date_fin_garantie` or `date_mise_en_service + duree_garantie_mois`) and/or an active
 * supplier maintenance/SLA contract (`ISupplierContract`).
 */
export function evaluateMachineWarrantyGuard(
  machine: IMachine | null | undefined,
  supplierContracts: ReadonlyArray<ISupplierContract> = [],
  referenceDateYmd: string = todayYmd(),
  expiringWindowDays = 60
): MachineWarrantyGuardResult {
  if (!machine) {
    return {
      isCovered: false,
      isUnderWarranty: false,
      isContractCovered: false,
      isExpiringSoon: false,
      severity: 'NONE',
      machineCode: '',
      machineName: '',
      warrantyEndDate: null,
      daysRemaining: null,
      supplierName: null,
      activeContractTitle: null,
      contractCode: null,
      contractEndDate: null,
      headlineFr: '',
      advisoryFr: '',
    };
  }

  const machineCode = String(
    machine.id_machine_registered || machine.id_machine || machine.code || machine.id || ''
  ).trim();
  const machineName = String(machine.designation || machine.nom || machine.libelle || machineCode).trim();

  const commissioningDate =
    typeof machine.date_mise_en_service === 'string' && machine.date_mise_en_service.trim()
      ? machine.date_mise_en_service.trim().slice(0, 10)
      : typeof machine.date_installation === 'string' && machine.date_installation.trim()
        ? machine.date_installation.trim().slice(0, 10)
        : null;

  const explicitWarrantyEnd =
    typeof machine.date_fin_garantie === 'string' && machine.date_fin_garantie.trim()
      ? machine.date_fin_garantie.trim().slice(0, 10)
      : typeof machine.warranty_end_date === 'string' && String(machine.warranty_end_date).trim()
        ? String(machine.warranty_end_date).trim().slice(0, 10)
        : null;

  const warrantyMonthsRaw = Number(machine.duree_garantie_mois);
  const warrantyMonths =
    Number.isFinite(warrantyMonthsRaw) && warrantyMonthsRaw > 0
      ? Math.round(warrantyMonthsRaw)
      : null;

  const warrantyEndDate =
    explicitWarrantyEnd ||
    (commissioningDate && warrantyMonths ? computeNextDueDate(commissioningDate, warrantyMonths) : null);

  const supplierName =
    typeof machine.fournisseur_garantie === 'string' && machine.fournisseur_garantie.trim()
      ? machine.fournisseur_garantie.trim()
      : null;

  const warrantyDaysRemaining = warrantyEndDate ? diffDaysYmd(warrantyEndDate, referenceDateYmd) : null;
  const isUnderWarranty = warrantyDaysRemaining !== null && warrantyDaysRemaining >= 0;

  // Check active supplier contracts mentioning this machine code/scope or matching warranty supplier
  const machineTokens = collectMachineTokens(machine);
  const warrantySupplierNorm = normalizeToken(supplierName);
  const machineCodeUpper = machineCode.toUpperCase();

  let matchedContract: ISupplierContract | null = null;
  let matchedContractDays: number | null = null;

  for (const contract of supplierContracts || []) {
    if (!contract || contract.isActive === false) continue;
    const cDays = diffDaysYmd(contract.endDate, referenceDateYmd);
    if (cDays !== null && cDays < 0) continue;

    const notesNorm = normalizeToken(contract.notes);
    const contractNumNorm = normalizeToken(contract.contractNumber);
    const contractSupplierNorm = normalizeToken(contract.supplierName);
    const coveredMachines = Array.isArray(contract.coveredMachineCodes)
      ? contract.coveredMachineCodes.map((c) => String(c || '').trim().toUpperCase())
      : [];

    const directMachineMatch =
      (machineCodeUpper.length > 0 && coveredMachines.includes(machineCodeUpper)) ||
      machineTokens.some(
        (tok) =>
          tok.length >= 3 && (notesNorm.includes(tok) || contractNumNorm.includes(tok))
      );

    const supplierMatch =
      Boolean(warrantySupplierNorm) &&
      Boolean(contractSupplierNorm) &&
      (contractSupplierNorm.includes(warrantySupplierNorm) ||
        warrantySupplierNorm.includes(contractSupplierNorm));

    if (directMachineMatch || supplierMatch) {
      matchedContract = contract;
      matchedContractDays = cDays;
      break;
    }
  }

  const isContractCovered = Boolean(matchedContract);
  const isCovered = isUnderWarranty || isContractCovered;

  const effectiveDays = isUnderWarranty ? warrantyDaysRemaining : matchedContractDays;
  const isExpiringSoon =
    isCovered && effectiveDays !== null && effectiveDays >= 0 && effectiveDays <= expiringWindowDays;

  const severity: WarrantyGuardSeverity = isUnderWarranty
    ? 'ACTIVE_WARRANTY'
    : isContractCovered
      ? 'CONTRACT_COVERED'
      : 'NONE';

  const resolvedSupplier =
    supplierName || (matchedContract?.supplierName ? String(matchedContract.supplierName).trim() : null);

  let headlineFr = '';
  let advisoryFr = '';
  const contractLabel = matchedContract
    ? matchedContract.contractNumber || matchedContract.contractType
    : null;

  if (severity === 'ACTIVE_WARRANTY') {
    headlineFr = `Équipement sous garantie constructeur jusqu'au ${warrantyEndDate}`;
    advisoryFr = `${
      resolvedSupplier ? `Fournisseur / OEM : ${resolvedSupplier}. ` : ''
    }Vérifiez la prise en charge SAV avant toute sortie PDR sur stock interne ou intervention hors contrat.`;
  } else if (severity === 'CONTRACT_COVERED' && matchedContract) {
    headlineFr = `Couvert par contrat prestataire actif (${contractLabel || matchedContract.supplierName})`;
    advisoryFr = `Prestataire : ${matchedContract.supplierName} — fin le ${matchedContract.endDate}. Privilégiez l'ouverture d'un ticket SLA avant consommation PDR interne.`;
  }

  return {
    isCovered,
    isUnderWarranty,
    isContractCovered,
    isExpiringSoon,
    severity,
    machineCode,
    machineName,
    warrantyEndDate,
    daysRemaining: effectiveDays,
    supplierName: resolvedSupplier,
    activeContractTitle: matchedContract ? `${matchedContract.contractType} — ${matchedContract.supplierName}` : null,
    contractCode: matchedContract?.contractNumber || null,
    contractEndDate: matchedContract?.endDate || null,
    headlineFr,
    advisoryFr,
  };
}
