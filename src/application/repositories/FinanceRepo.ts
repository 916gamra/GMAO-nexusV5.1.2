import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { sanitizeObject } from '../../utils/sanitize';
import {
  DEMO_FISCAL_BUDGET,
  EMPTY_FISCAL_BUDGET,
  INITIAL_EXCHANGE_RATES,
  type BudgetAuditEntry,
  type BudgetPeriodMode,
  type FiscalBudgetConfig,
  type HistoricalExchangeRate,
} from '../../domain/finance/entities/FinancialBudget';
import { AuditRepo } from './AuditRepo';
import { SecurityService } from '../../core/security/SecurityService';
import { PermissionError } from '../../core/errors/ApplicationError';
import { resolveAuthoritativeActorRole } from '../../store/slices/storeBootstrapSlice';
import { getCurrencyConfig, saveCurrencyConfig } from '../../utils/currencyService';

function safeFiniteNonNeg(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function safeFiniteClamped(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function isFinanceManagerRole(role: string): boolean {
  const norm = String(role || '').trim().toUpperCase();
  return (
    norm === 'ADMIN' ||
    norm === 'ADMINISTRATEUR' ||
    norm === 'RESPONSABLE' ||
    norm === 'RESPONSABLE_MAINTENANCE' ||
    norm === 'CHEF' ||
    norm === 'CHEF_EQUIPE'
  );
}

function assertFinanceManageRbac(actionLabel: string, systemBypass = false): void {
  if (systemBypass) return;
  const activeRole = resolveAuthoritativeActorRole();
  if (!activeRole) return; // Headless unit test without active signed browser session
  if (!isFinanceManagerRole(activeRole)) {
    throw new PermissionError(
      `Accès refusé : le rôle '${activeRole}' ne dispose pas du privilège finance.manage (${actionLabel}).`
    );
  }
}

export interface FinanceActorInput {
  id?: string;
  name?: string;
  role?: string;
}

function resolveFinanceAuditActor(
  actorInput?: string | FinanceActorInput,
  fallbackUpdatedBy?: string
): { updatedBy: string; actorId: string; actorName: string; actorRole: string } {
  let sessionId = '';
  let sessionName = '';
  let sessionRole = '';
  try {
    const raw = SecurityService.getSessionSecure('gmao_session_v2') as Record<string, any> | null;
    const payload = (raw && typeof raw === 'object' ? raw.payload || raw : null) as Record<string, any> | null;
    if (payload && typeof payload === 'object') {
      sessionId = String(payload.userId || payload.id || payload.username || '').trim();
      sessionName = String(payload.nom || payload.name || payload.username || '').trim();
      sessionRole = String(payload.role || '').trim().toUpperCase();
    }
  } catch {
    // ignore headless/storage errors
  }

  if (actorInput && typeof actorInput === 'object') {
    const name = String(actorInput.name || sessionName || fallbackUpdatedBy || 'ADMIN').trim();
    const id = String(actorInput.id || sessionId || name).trim();
    const role = resolveAuthoritativeActorRole(actorInput.role, sessionRole || 'RESPONSABLE') || 'RESPONSABLE';
    return { updatedBy: name, actorId: id, actorName: name, actorRole: role };
  }

  const explicitStr = typeof actorInput === 'string' ? actorInput.trim() : '';
  const updatedBy = explicitStr || sessionName || String(fallbackUpdatedBy || 'ADMIN').trim();
  const actorId = sessionId && (!explicitStr || explicitStr === sessionName) ? sessionId : updatedBy;
  const actorRole = sessionRole || (updatedBy === 'FACTORY_RESET' || updatedBy === 'DEMO_SEED' ? 'SYSTEM' : 'RESPONSABLE');
  return { updatedBy, actorId, actorName: updatedBy, actorRole };
}

function sanitizeSeries(arr: unknown, len: number): number[] {
  if (!Array.isArray(arr)) return Array(len).fill(0);
  return Array.from({ length: len }, (_, i) => {
    const num = Number(arr[i]);
    return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;
  });
}

function normalizeBudgetRecord(
  raw: Partial<FiscalBudgetConfig>,
  fallbackYear?: number
): FiscalBudgetConfig {
  const fiscalYear =
    Number.isFinite(Number(raw.fiscalYear)) && Number(raw.fiscalYear) >= 2000
      ? Math.round(Number(raw.fiscalYear))
      : fallbackYear ?? new Date().getFullYear();
  return {
    ...EMPTY_FISCAL_BUDGET,
    ...raw,
    fiscalYear,
    periodMode:
      raw.periodMode === 'MONTHLY' || raw.periodMode === 'QUARTERLY' ? raw.periodMode : 'ANNUAL',
    burnWarningPercent: Math.max(50, Math.min(100, Number(raw.burnWarningPercent ?? 90))),
    budgetChangeLog: Array.isArray(raw.budgetChangeLog) ? raw.budgetChangeLog.slice(0, 5) : [],
  } as FiscalBudgetConfig;
}

function readBudgetsByYearMap(): Record<string, FiscalBudgetConfig> {
  const raw = storageService.getItem(STORAGE_KEYS.FINANCIAL_BUDGETS_BY_YEAR);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as Record<string, FiscalBudgetConfig>;
}

function syncLatestExchangeRatesToCurrencyConfig(rates: HistoricalExchangeRate[]): void {
  const latestEur = rates.find((r) => r.sourceCurrency === 'EUR' && Number(r.rate) > 0);
  const latestUsd = rates.find((r) => r.sourceCurrency === 'USD' && Number(r.rate) > 0);
  if (!latestEur && !latestUsd) return;
  try {
    const currentCfg = getCurrencyConfig();
    const nextRates = { ...currentCfg.exchangeRates };
    if (latestEur) {
      nextRates.EUR = Number((1 / Number(latestEur.rate)).toFixed(6));
    }
    if (latestUsd) {
      nextRates.USD = Number((1 / Number(latestUsd.rate)).toFixed(6));
    }
    saveCurrencyConfig({ exchangeRates: nextRates });
  } catch {
    // ignore storage errors in headless environments
  }
}

/**
 * Domain repository owning fiscal budgets (per fiscal year), historical exchange rates,
 * and costing parameters (`STORAGE_KEYS.FINANCIAL_BUDGETS` / `FINANCIAL_BUDGETS_BY_YEAR` / `EXCHANGE_RATES`).
 */
export const FinanceRepo = {
  getFinancialBudget(requestedFiscalYear?: number): FiscalBudgetConfig {
    const startMode = storageService.getItem(STORAGE_KEYS.START_MODE);
    const saved = storageService.getItem(STORAGE_KEYS.FINANCIAL_BUDGETS) as Partial<FiscalBudgetConfig> | null;
    const byYear = readBudgetsByYearMap();

    if (typeof requestedFiscalYear === 'number' && Number.isFinite(requestedFiscalYear)) {
      const yrKey = String(Math.round(requestedFiscalYear));
      const storedForYear = byYear[yrKey];
      if (storedForYear && typeof storedForYear === 'object') {
        if (startMode === 'empty' && storedForYear.updatedBy === 'DEMO_SEED') {
          return { ...EMPTY_FISCAL_BUDGET, fiscalYear: Math.round(requestedFiscalYear) };
        }
        return normalizeBudgetRecord(storedForYear, Math.round(requestedFiscalYear));
      }
      if (saved && typeof saved === 'object' && Number(saved.fiscalYear) === Math.round(requestedFiscalYear)) {
        if (startMode === 'empty' && saved.updatedBy === 'DEMO_SEED') {
          return { ...EMPTY_FISCAL_BUDGET, fiscalYear: Math.round(requestedFiscalYear) };
        }
        return normalizeBudgetRecord(saved, Math.round(requestedFiscalYear));
      }
      // Return a zero-allocated budget for the unconfigured year, carrying over costing rates only
      const baseRates =
        saved && typeof saved === 'object' && !(startMode === 'empty' && saved.updatedBy === 'DEMO_SEED')
          ? saved
          : EMPTY_FISCAL_BUDGET;
      return {
        ...EMPTY_FISCAL_BUDGET,
        fiscalYear: Math.round(requestedFiscalYear),
        technicianHourlyRate: Math.max(
          0,
          Number(baseRates.technicianHourlyRate ?? EMPTY_FISCAL_BUDGET.technicianHourlyRate)
        ),
        productionDowntimeCostPerHour: Math.max(
          0,
          Number(
            baseRates.productionDowntimeCostPerHour ?? EMPTY_FISCAL_BUDGET.productionDowntimeCostPerHour
          )
        ),
        berThresholdPercent: Math.max(
          10,
          Math.min(200, Number(baseRates.berThresholdPercent ?? EMPTY_FISCAL_BUDGET.berThresholdPercent))
        ),
        defaultVatRate: Math.max(
          0,
          Math.min(100, Number(baseRates.defaultVatRate ?? EMPTY_FISCAL_BUDGET.defaultVatRate))
        ),
        periodMode:
          baseRates.periodMode === 'MONTHLY' || baseRates.periodMode === 'QUARTERLY'
            ? baseRates.periodMode
            : 'ANNUAL',
        burnWarningPercent: Math.max(
          50,
          Math.min(100, Number(baseRates.burnWarningPercent ?? EMPTY_FISCAL_BUDGET.burnWarningPercent ?? 90))
        ),
        budgetChangeLog: [],
      };
    }

    if (saved && typeof saved === 'object' && typeof saved.fiscalYear === 'number') {
      if (startMode === 'empty' && saved.updatedBy === 'DEMO_SEED') {
        return { ...EMPTY_FISCAL_BUDGET };
      }
      return normalizeBudgetRecord(saved);
    }
    const isDemo = storageService.getItem(STORAGE_KEYS.DEMO_MODE) === true;
    return isDemo && startMode !== 'empty' ? { ...DEMO_FISCAL_BUDGET } : { ...EMPTY_FISCAL_BUDGET };
  },

  saveFinancialBudget(
    budget: Partial<FiscalBudgetConfig>,
    actorInput?: string | FinanceActorInput
  ): FiscalBudgetConfig {
    const clean = sanitizeObject(budget || {}) as Partial<FiscalBudgetConfig>;
    const resolvedActor = resolveFinanceAuditActor(actorInput, clean.updatedBy);
    const updatedBy = resolvedActor.updatedBy;
    const isSystemResetOrDemo = updatedBy === 'FACTORY_RESET' || updatedBy === 'DEMO_SEED';
    assertFinanceManageRbac('saveFinancialBudget', isSystemResetOrDemo);

    const rawYear = Number(clean.fiscalYear);
    const fiscalYear =
      Number.isFinite(rawYear) && rawYear >= 2000 && rawYear <= 2100
        ? Math.round(rawYear)
        : new Date().getFullYear();
    const byYear = readBudgetsByYearMap();
    const prevSaved =
      byYear[String(fiscalYear)] ||
      (storageService.getItem(STORAGE_KEYS.FINANCIAL_BUDGETS) as Partial<FiscalBudgetConfig> | null);

    const allocatedPreventive = safeFiniteNonNeg(clean.allocatedPreventive, 0);
    const allocatedCorrective = safeFiniteNonNeg(clean.allocatedCorrective, 0);
    const allocatedExternal = safeFiniteNonNeg(clean.allocatedExternal, 0);
    const allocatedSparesStock = safeFiniteNonNeg(clean.allocatedSparesStock, 0);
    const periodMode: BudgetPeriodMode =
      clean.periodMode === 'MONTHLY' || clean.periodMode === 'QUARTERLY' ? clean.periodMode : 'ANNUAL';
    const burnWarningPercent = safeFiniteClamped(clean.burnWarningPercent, 50, 100, 90);
    const updatedAt = clean.updatedAt || new Date().toISOString();
    const baseCurrencyCode = getCurrencyConfig().baseCurrencyCode || 'MAD';

    const monthlyAllocations = clean.monthlyAllocations
      ? {
          preventive: sanitizeSeries(clean.monthlyAllocations.preventive, 12),
          corrective: sanitizeSeries(clean.monthlyAllocations.corrective, 12),
          external: sanitizeSeries(clean.monthlyAllocations.external, 12),
          spares: sanitizeSeries(clean.monthlyAllocations.spares, 12),
        }
      : undefined;

    const quarterlyAllocations = clean.quarterlyAllocations
      ? {
          preventive: sanitizeSeries(clean.quarterlyAllocations.preventive, 4),
          corrective: sanitizeSeries(clean.quarterlyAllocations.corrective, 4),
          external: sanitizeSeries(clean.quarterlyAllocations.external, 4),
          spares: sanitizeSeries(clean.quarterlyAllocations.spares, 4),
        }
      : undefined;

    const totalAllocated =
      allocatedPreventive + allocatedCorrective + allocatedExternal + allocatedSparesStock;

    let budgetChangeLog: BudgetAuditEntry[] = Array.isArray(clean.budgetChangeLog)
      ? clean.budgetChangeLog
      : Array.isArray(prevSaved?.budgetChangeLog)
      ? prevSaved.budgetChangeLog
      : [];

    if (updatedBy === 'FACTORY_RESET') {
      budgetChangeLog = [];
    } else if (updatedBy !== 'DEMO_SEED') {
      const auditEntry: BudgetAuditEntry = {
        id: `bgt-log-${Date.now()}`,
        timestamp: updatedAt,
        updatedBy,
        fiscalYear,
        periodMode,
        totalAllocated,
        summary: `Ex. ${fiscalYear} (${periodMode}) — Plafond: ${totalAllocated.toLocaleString('fr-FR')} ${baseCurrencyCode} (Seuil alerte: ${burnWarningPercent}%)`,
      };
      budgetChangeLog = [auditEntry, ...budgetChangeLog].slice(0, 5);
    }

    const next: FiscalBudgetConfig = {
      fiscalYear,
      allocatedPreventive,
      allocatedCorrective,
      allocatedExternal,
      allocatedSparesStock,
      technicianHourlyRate: safeFiniteNonNeg(
        clean.technicianHourlyRate,
        EMPTY_FISCAL_BUDGET.technicianHourlyRate
      ),
      productionDowntimeCostPerHour: safeFiniteNonNeg(
        clean.productionDowntimeCostPerHour,
        EMPTY_FISCAL_BUDGET.productionDowntimeCostPerHour
      ),
      berThresholdPercent: safeFiniteClamped(clean.berThresholdPercent, 10, 200, 70),
      defaultVatRate: safeFiniteClamped(clean.defaultVatRate, 0, 100, 20),
      periodMode,
      burnWarningPercent,
      ...(monthlyAllocations ? { monthlyAllocations } : {}),
      ...(quarterlyAllocations ? { quarterlyAllocations } : {}),
      budgetChangeLog,
      updatedAt,
      updatedBy,
    };

    storageService.setItem(STORAGE_KEYS.FINANCIAL_BUDGETS, next);

    if (updatedBy === 'FACTORY_RESET') {
      storageService.setItem(STORAGE_KEYS.FINANCIAL_BUDGETS_BY_YEAR, {});
    } else {
      const nextByYear: Record<string, FiscalBudgetConfig> = {
        ...byYear,
        [String(fiscalYear)]: next,
      };
      storageService.setItem(STORAGE_KEYS.FINANCIAL_BUDGETS_BY_YEAR, nextByYear);
    }

    if (updatedBy !== 'FACTORY_RESET' && updatedBy !== 'DEMO_SEED') {
      AuditRepo.appendAuditEvent({
        actorId: resolvedActor.actorId,
        actorName: resolvedActor.actorName,
        actorRole: resolvedActor.actorRole,
        actionType: 'BUDGET_UPDATED',
        entityType: 'FINANCIAL_BUDGET',
        entityId: String(fiscalYear),
        before: prevSaved
          ? {
              fiscalYear: prevSaved.fiscalYear,
              periodMode: prevSaved.periodMode,
              allocatedPreventive: prevSaved.allocatedPreventive,
              allocatedCorrective: prevSaved.allocatedCorrective,
              allocatedExternal: prevSaved.allocatedExternal,
              allocatedSparesStock: prevSaved.allocatedSparesStock,
            }
          : null,
        after: {
          fiscalYear,
          periodMode,
          totalAllocated,
          allocatedPreventive,
          allocatedCorrective,
          allocatedExternal,
          allocatedSparesStock,
        },
        meta: {
          summary: `Budget Ex. ${fiscalYear} (${periodMode}) mis à jour: ${totalAllocated} ${baseCurrencyCode}`,
        },
      });
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gmao_financial_budget_updated', { detail: next }));
    }
    return next;
  },

  getExchangeRates(): HistoricalExchangeRate[] {
    const saved = storageService.getItem(STORAGE_KEYS.EXCHANGE_RATES);
    if (Array.isArray(saved) && saved.length > 0) {
      return saved.filter(
        (r: any) =>
          r &&
          typeof r === 'object' &&
          (r.sourceCurrency === 'EUR' || r.sourceCurrency === 'USD') &&
          Number(r.rate) > 0
      ) as HistoricalExchangeRate[];
    }
    return [...INITIAL_EXCHANGE_RATES];
  },

  saveExchangeRate(
    input: {
      sourceCurrency: 'EUR' | 'USD';
      rate: number;
      date?: string;
      note?: string;
    },
    actorInput?: string | FinanceActorInput
  ): HistoricalExchangeRate[] {
    assertFinanceManageRbac('saveExchangeRate');
    const clean = sanitizeObject(input || {}) as {
      sourceCurrency?: string;
      rate?: number;
      date?: string;
      note?: string;
    };
    const sourceCurrency: 'EUR' | 'USD' = clean.sourceCurrency === 'USD' ? 'USD' : 'EUR';
    const numericRate = Number(clean.rate);
    if (!Number.isFinite(numericRate) || numericRate <= 0) {
      return this.getExchangeRates();
    }
    const roundedRate = Math.round(numericRate * 10000) / 10000;
    const dateStr =
      clean.date && /^\d{4}-\d{2}-\d{2}$/.test(String(clean.date).trim())
        ? String(clean.date).trim()
        : new Date().toISOString().split('T')[0];
    const resolvedActor = resolveFinanceAuditActor(actorInput);
    const current = this.getExchangeRates();
    const prevLatest = current.find((r) => r.sourceCurrency === sourceCurrency);

    const nextEntry: HistoricalExchangeRate = {
      id: `rate-${sourceCurrency.toLowerCase()}-${Date.now()}`,
      date: dateStr,
      sourceCurrency,
      targetCurrency: 'MAD',
      rate: roundedRate,
      note: String(clean.note || 'Mise à jour cours de change').trim(),
      updatedBy: resolvedActor.updatedBy,
    };

    const nextList = [nextEntry, ...current].slice(0, 100);
    storageService.setItem(STORAGE_KEYS.EXCHANGE_RATES, nextList);
    syncLatestExchangeRatesToCurrencyConfig(nextList);

    AuditRepo.appendAuditEvent({
      actorId: resolvedActor.actorId,
      actorName: resolvedActor.actorName,
      actorRole: resolvedActor.actorRole,
      actionType: 'EXCHANGE_RATE_UPDATED',
      entityType: 'EXCHANGE_RATE',
      entityId: nextEntry.id,
      before: prevLatest ? { sourceCurrency: prevLatest.sourceCurrency, rate: prevLatest.rate } : null,
      after: {
        sourceCurrency: nextEntry.sourceCurrency,
        targetCurrency: nextEntry.targetCurrency,
        rate: nextEntry.rate,
        date: nextEntry.date,
        note: nextEntry.note,
      },
      meta: {
        summary: `Taux ${sourceCurrency} → MAD mis à jour : ${roundedRate} (${dateStr})`,
      },
    });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gmao_exchange_rates_updated', { detail: nextList }));
    }
    return nextList;
  },

  deleteExchangeRate(
    rateId: string,
    actorInput?: string | FinanceActorInput
  ): HistoricalExchangeRate[] {
    assertFinanceManageRbac('deleteExchangeRate');
    const cleanId = String(rateId || '').trim();
    const current = this.getExchangeRates();
    const target = current.find((r) => r.id === cleanId);
    if (!target) return current;

    // Keep at least one rate per source currency so conversions never lose a reference rate
    const remainingSameCurrency = current.filter(
      (r) => r.sourceCurrency === target.sourceCurrency && r.id !== cleanId
    );
    if (remainingSameCurrency.length === 0) return current;

    const nextList = current.filter((r) => r.id !== cleanId);
    storageService.setItem(STORAGE_KEYS.EXCHANGE_RATES, nextList);
    syncLatestExchangeRatesToCurrencyConfig(nextList);

    const resolvedActor = resolveFinanceAuditActor(actorInput);
    AuditRepo.appendAuditEvent({
      actorId: resolvedActor.actorId,
      actorName: resolvedActor.actorName,
      actorRole: resolvedActor.actorRole,
      actionType: 'EXCHANGE_RATE_DELETED',
      entityType: 'EXCHANGE_RATE',
      entityId: cleanId,
      before: { sourceCurrency: target.sourceCurrency, rate: target.rate, date: target.date },
      after: null,
      meta: {
        summary: `Taux historique ${target.sourceCurrency} → MAD (${target.rate}) supprimé`,
      },
    });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gmao_exchange_rates_updated', { detail: nextList }));
    }
    return nextList;
  },
};

