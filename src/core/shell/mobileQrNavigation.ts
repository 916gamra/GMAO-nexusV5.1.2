import { AuthorizationService } from '../security/AuthorizationService';
import { isTechnicianRole } from '../security/technicianScope';
import { filterActiveMachines } from '../../utils/activeMachines';
import type { IMachine } from '../../types/domain';

export type MobileQrNavTarget = 'preventive' | 'quick_sortie';

export type MobileQrNavResolution =
  | { allowed: false; action: 'DENY'; requiredTab: 'preventive' | 'sortie' }
  | { allowed: true; action: 'MOBILE_INTERNAL_TAB'; mobileTab: 'preventive'; desktopTab: 'preventive' }
  | { allowed: true; action: 'SWITCH_DESKTOP_TAB'; desktopTab: 'preventive' | 'sortie' };

/**
 * G8-M2: Deterministic, RBAC-enforced routing for MachineQrFieldModal actions
 * triggered while the user is inside MobileShell.
 * - Denies navigation if the current user cannot access the target tab (Fail-Closed).
 * - Keeps TECHNICIEN inside MobileShell on the internal 'preventive' tab.
 * - Switches shell to Desktop for desktop-only workflows ('sortie', or supervisory 'preventive').
 */
export function resolveMobileQrNavigationAction(
  currentUser: { role?: string } | null | undefined,
  target: MobileQrNavTarget
): MobileQrNavResolution {
  const requiredTab = target === 'preventive' ? 'preventive' : 'sortie';
  if (!currentUser || !AuthorizationService.canAccessTab(currentUser, requiredTab)) {
    return { allowed: false, action: 'DENY', requiredTab };
  }

  if (target === 'preventive' && isTechnicianRole(currentUser)) {
    return {
      allowed: true,
      action: 'MOBILE_INTERNAL_TAB',
      mobileTab: 'preventive',
      desktopTab: 'preventive',
    };
  }

  return {
    allowed: true,
    action: 'SWITCH_DESKTOP_TAB',
    desktopTab: requiredTab,
  };
}

export type QrMachineScanResolution =
  | { status: 'ACTIVE'; machine: IMachine; candidateCode: string; machineId: string }
  | { status: 'ARCHIVED'; machine: IMachine; candidateCode: string; machineId: string }
  | { status: 'NOT_FOUND'; candidateCode: string };

/**
 * Extracts a normalized machine code from raw QR scanner text or a `?machine_qr=` / `?qr_machine=` URL.
 */
export function extractMachineCodeFromQrPayload(scannedRaw: string): string {
  const clean = String(scannedRaw || '').trim();
  if (!clean) return '';

  if (clean.includes('machine_qr=') || clean.includes('qr_machine=')) {
    try {
      const origin =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : 'http://localhost';
      const parsed = new URL(clean, origin);
      const param = parsed.searchParams.get('machine_qr') || parsed.searchParams.get('qr_machine');
      if (param && param.trim()) return param.trim();
    } catch {
      // Fallback to raw trimmed string
    }
  }
  return clean;
}

/**
 * G8-L1: Resolves a scanned QR machine code against active machines first (`filterActiveMachines`),
 * explicitly rejecting archived/decommissioned machines instead of opening Fiche Terrain.
 */
export function resolveActiveMachineForQrScan(
  machines: IMachine[],
  scannedRaw: string
): QrMachineScanResolution {
  const candidateCode = extractMachineCodeFromQrPayload(scannedRaw);
  if (!candidateCode) {
    return { status: 'NOT_FOUND', candidateCode: '' };
  }

  const normCandidate = candidateCode.trim().toLowerCase();
  const list = Array.isArray(machines) ? machines : [];

  const matchesMachine = (m: IMachine): boolean => {
    const idVal = String(m.id_machine_registered || m.id || m.code || '')
      .trim()
      .toLowerCase();
    const labelVal = String(m.designation || m.nom || '')
      .trim()
      .toLowerCase();
    return (idVal !== '' && idVal === normCandidate) || (labelVal !== '' && labelVal === normCandidate);
  };

  // Prefer active machine match first (guards against duplicate code where old asset was archived)
  const activeMachines = filterActiveMachines(list);
  const activeMatch = activeMachines.find(matchesMachine);
  if (activeMatch) {
    return {
      status: 'ACTIVE',
      machine: activeMatch,
      candidateCode,
      machineId: String(activeMatch.id_machine_registered || activeMatch.id || activeMatch.code || ''),
    };
  }

  const archivedMatch = list.find(matchesMachine);
  if (archivedMatch) {
    return {
      status: 'ARCHIVED',
      machine: archivedMatch,
      candidateCode,
      machineId: String(
        archivedMatch.id_machine_registered || archivedMatch.id || archivedMatch.code || ''
      ),
    };
  }

  return { status: 'NOT_FOUND', candidateCode };
}
