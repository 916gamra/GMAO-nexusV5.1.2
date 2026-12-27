import { useState, useEffect, useMemo } from 'react';
import {
  Coins,
  CheckCircle2,
  Calendar,
  Percent,
  ArrowRightLeft,
  Info,
  Save,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import {
  useCurrency,
  ISO_4217_CURRENCIES,
  type CurrencyCode,
  type MadSymbolVariant,
} from '../../../../utils/currencyService';
import { useTranslation } from '../../../../i18n/I18nContext';
import { useAuth } from '../../../../context/AuthContext';
import { AuthorizationService } from '../../../../core/security/AuthorizationService';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { serverSyncService } from '../../../../services/serverSyncService';
import { SettingsSectionCard, SETTINGS_BUTTON_STYLES, SETTINGS_INPUT_CLASS } from './settingsUi';

const CURRENCY_ORDER: CurrencyCode[] = ['MAD', 'USD', 'EUR'];
const MAD_VARIANTS: Array<{
  id: MadSymbolVariant;
  labelFr: string;
  labelAr: string;
  example: string;
}> = [
  { id: 'DH', labelFr: 'Abréviation Locale (DH)', labelAr: 'الاختصار المحلي (DH)', example: '1,500 DH' },
  { id: 'MAD', labelFr: 'Code ISO 4217 (MAD)', labelAr: 'رمز الأيزو (MAD)', example: '1,500 MAD' },
  { id: 'د.م.', labelFr: 'Symbole Arabe (د.م.)', labelAr: 'الرمز العربي (د.م.)', example: '1,500 د.م.' },
];

export default function SettingsCurrencyTab({
  showToast,
}: {
  showToast?: (msg: string, type?: string) => void;
}) {
  const {
    config,
    currencyCode,
    currencySymbol,
    spec,
    formatCurrency,
    updateConfig,
    setCurrency,
    resetToDefault,
  } = useCurrency();
  const { language } = useTranslation();
  const { currentUser } = useAuth();
  const canManageSettings = AuthorizationService.hasPermission(currentUser, 'settings.manage');

  const recordCurrencyMutation = (
    beforeSnapshot: Readonly<Record<string, unknown>>,
    afterSnapshot: Readonly<Record<string, unknown>>,
    summary: string
  ) => {
    try {
      useGmaoStore.getState().appendAuditEvent?.({
        actionType: 'CURRENCY_CONFIG_UPDATED',
        entityType: 'CURRENCY_CONFIG',
        entityId: 'FACTORY_CURRENCY',
        before: beforeSnapshot,
        after: afterSnapshot,
        meta: { summary },
      });
    } catch {
      // Non-blocking audit hook
    }
    try {
      serverSyncService.scheduleAutoPush(undefined, 250);
    } catch {
      // Non-blocking LAN sync trigger
    }
  };

  const [vatInput, setVatInput] = useState<string>(String(config.vatRatePercent));
  const [fiscalYearInput, setFiscalYearInput] = useState<string>(String(config.fiscalYear));
  const [usdRateInput, setUsdRateInput] = useState<string>(String(config.exchangeRates.USD));
  const [eurRateInput, setEurRateInput] = useState<string>(String(config.exchangeRates.EUR));

  useEffect(() => {
    setVatInput(String(config.vatRatePercent));
    setFiscalYearInput(String(config.fiscalYear));
    setUsdRateInput(String(config.exchangeRates.USD));
    setEurRateInput(String(config.exchangeRates.EUR));
  }, [config]);

  const handleSelectCurrency = (code: CurrencyCode) => {
    if (!canManageSettings) {
      showToast?.('Mode lecture seule : Rôle Administrateur requis.', 'error');
      return;
    }
    const before = { currencyCode, madSymbolVariant: config.madSymbolVariant };
    setCurrency(code);
    recordCurrencyMutation(
      before,
      { currencyCode: code, madSymbolVariant: config.madSymbolVariant },
      `Devise active modifiée (${currencyCode} ➔ ${code})`
    );
    const meta = ISO_4217_CURRENCIES[code];
    showToast?.(
      language === 'ar'
        ? `تم تفعيل العملة: ${meta.nameAr} (${code})`
        : `Devise active définie sur : ${meta.nameFr} (${code})`,
      'success'
    );
  };

  const handleSelectMadVariant = (variant: MadSymbolVariant) => {
    if (!canManageSettings) {
      showToast?.('Mode lecture seule : Rôle Administrateur requis.', 'error');
      return;
    }
    const before = { madSymbolVariant: config.madSymbolVariant };
    updateConfig({ madSymbolVariant: variant });
    recordCurrencyMutation(
      before,
      { madSymbolVariant: variant },
      `Variante symbole MAD modifiée (${config.madSymbolVariant} ➔ ${variant})`
    );
    showToast?.(
      language === 'ar'
        ? `تم تحديث رمز الدرهم إلى: ${variant}`
        : `Symbole du Dirham mis à jour : ${variant}`,
      'success'
    );
  };

  const handleSaveRatesAndFiscal = () => {
    if (!canManageSettings) {
      showToast?.('Mode lecture seule : Rôle Administrateur requis.', 'error');
      return;
    }
    const vat = Math.max(0, Math.min(100, Number(vatInput) || 0));
    const fy = Math.max(2020, Math.min(2099, Math.round(Number(fiscalYearInput) || 2026)));
    const usd = Number(usdRateInput) > 0 ? Number(usdRateInput) : 0.1;
    const eur = Number(eurRateInput) > 0 ? Number(eurRateInput) : 0.092;

    const before = {
      vatRatePercent: config.vatRatePercent,
      fiscalYear: config.fiscalYear,
      exchangeRates: { ...config.exchangeRates },
    };
    const nextPatch = {
      vatRatePercent: vat,
      fiscalYear: fy,
      exchangeRates: {
        MAD: 1,
        USD: usd,
        EUR: eur,
      },
    };
    updateConfig(nextPatch);
    recordCurrencyMutation(
      before,
      nextPatch,
      `Fiscalité & taux FX enregistrés (TVA ${vat}%, Exercice ${fy}, USD=${usd}, EUR=${eur})`
    );
    showToast?.(
      language === 'ar'
        ? 'تم حفظ إعدادات الضرائب وأسعار الصرف بنجاح'
        : 'Paramètres fiscaux et taux de change enregistrés avec succès',
      'success'
    );
  };

  const handleReset = () => {
    if (!canManageSettings) return;
    const before = {
      currencyCode,
      madSymbolVariant: config.madSymbolVariant,
      vatRatePercent: config.vatRatePercent,
      fiscalYear: config.fiscalYear,
      applyExchangeRateConversion: config.applyExchangeRateConversion,
    };
    resetToDefault();
    recordCurrencyMutation(
      before,
      { currencyCode: 'MAD', madSymbolVariant: 'DH', vatRatePercent: 20, applyExchangeRateConversion: false },
      'Configuration monétaire réinitialisée aux valeurs par défaut (MAD / DH)'
    );
    showToast?.(
      language === 'ar'
        ? 'تمت استعادة الإعدادات الافتراضية للعملة (MAD / DH)'
        : 'Configuration monétaire réinitialisée aux valeurs par défaut (MAD / DH)',
      'info'
    );
  };

  const rawStock = useGmaoStore((s) => s.rawStock);
  const mouvements = useGmaoStore((s) => s.mouvements);
  const getStockItems = useGmaoStore((s) => s.stockItems);

  const liveStockValuation = useMemo(() => {
    const computed = typeof getStockItems === 'function' ? getStockItems() : rawStock;
    let totalValue = 0;
    let skuCount = 0;
    let pricedSkuCount = 0;
    for (const item of computed || []) {
      skuCount += 1;
      const qty = Math.max(0, Number(item.stockActuel ?? item.stockInitial ?? 0) || 0);
      const unitPrice = Math.max(
        0,
        Number(
          item.prix_unitaire ??
            item.prixUnitaire ??
            (item as { pmp?: number }).pmp ??
            item.prix ??
            0
        ) || 0
      );
      if (unitPrice > 0) pricedSkuCount += 1;
      totalValue += qty * unitPrice;
    }
    return { totalValue, skuCount, pricedSkuCount };
  }, [rawStock, mouvements, getStockItems]);

  const parsedUsdRate = Number(usdRateInput);
  const parsedEurRate = Number(eurRateInput);
  const inverseUsdToMad = parsedUsdRate > 0 ? (1 / parsedUsdRate).toFixed(2) : null;
  const inverseEurToMad = parsedEurRate > 0 ? (1 / parsedEurRate).toFixed(2) : null;

  const previewBaseAmount = 1000;
  const previewVatAmount = (previewBaseAmount * (Number(config.vatRatePercent) || 0)) / 100;
  const previewTotalWithVat = previewBaseAmount + previewVatAmount;

  return (
    <div className="space-y-6" data-testid="settings-currency-tab">
      {!canManageSettings && (
        <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs font-bold flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            Mode lecture seule : privilèges Administrateur requis pour modifier la devise ou la fiscalité.
          </span>
        </div>
      )}

      {/* 1. Primary ISO 4217 Currency Selector */}
      <SettingsSectionCard
        title="1. Choix de la Devise de Référence (Standard ISO 4217)"
        description="Sélectionnez l'unité monétaire officielle utilisée dans les tableaux de bord, la valorisation du stock PDR, les achats et l'analyse TCO."
        icon={<Coins />}
        headerRight={
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-slate-100">
              <span className="text-slate-500 dark:text-slate-400">Devise Active :</span>
              <span className="font-mono text-sky-800 dark:text-sky-300">
                {currencyCode} ({currencySymbol})
              </span>
            </span>
            <button
              type="button"
              onClick={handleReset}
              disabled={!canManageSettings}
              className={SETTINGS_BUTTON_STYLES.secondary}
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Par défaut</span>
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {CURRENCY_ORDER.map((code) => {
              const item = ISO_4217_CURRENCIES[code];
              const isSelected = currencyCode === code;
              const displaySym = code === 'MAD' ? config.madSymbolVariant : item.defaultSymbol;

              return (
                <button
                  key={code}
                  type="button"
                  data-testid={`currency-card-${code}`}
                  disabled={!canManageSettings}
                  onClick={() => handleSelectCurrency(code)}
                  className={`text-left p-4 rounded-xl border transition-all duration-150 flex items-start justify-between gap-3 disabled:opacity-60 disabled:cursor-not-allowed ${
                    canManageSettings ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'border-sky-700/75 dark:border-sky-500/80 bg-white dark:bg-slate-800 ring-1 ring-sky-700/15 dark:ring-sky-500/25 shadow-[0_2px_8px_-2px_rgba(15,23,42,0.08)]'
                      : 'border-slate-200/90 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
                        {item.code}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        ISO #{item.numericIsoCode}
                      </span>
                      {isSelected && (
                        <CheckCircle2 className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
                      )}
                    </div>
                    <div className="font-bold text-xs text-slate-900 dark:text-white pt-0.5 truncate">
                      {language === 'ar'
                        ? item.nameAr
                        : language === 'en'
                          ? item.nameEn
                          : item.nameFr}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Sous-unité :{' '}
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {language === 'ar' ? item.subUnitAr : item.subUnitFr}
                      </span>
                    </div>
                  </div>

                  <div
                    className={`px-2.5 py-1.5 rounded-lg font-mono text-xs font-extrabold shrink-0 border ${
                      isSelected
                        ? 'bg-sky-800 dark:bg-sky-600 text-white border-sky-900 dark:border-sky-500'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {displaySym}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Moroccan Dirham Symbol Variant Selector */}
          {currencyCode === 'MAD' && (
            <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                    Variante d&apos;Affichage du Dirham Marocain (MAD)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Choisissez comment représenter le Dirham dans les tableaux, KPIs et bons de commande.
                  </p>
                </div>
                <span className="text-[11px] font-mono font-bold text-sky-800 dark:text-sky-300 bg-white dark:bg-slate-900 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 self-start sm:self-auto">
                  ISO 4217: MAD (504)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {MAD_VARIANTS.map((v) => {
                  const active = config.madSymbolVariant === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      data-testid={`mad-symbol-${v.id}`}
                      disabled={!canManageSettings}
                      onClick={() => handleSelectMadVariant(v.id)}
                      className={`px-4 py-2.5 rounded-xl border text-left transition-all duration-150 flex items-center justify-between disabled:opacity-60 disabled:cursor-not-allowed ${
                        canManageSettings ? 'cursor-pointer' : ''
                      } ${
                        active
                          ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white border-sky-700/75 dark:border-sky-500/80 ring-1 ring-sky-700/15 dark:ring-sky-500/25 font-bold shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                          : 'bg-white/70 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <span className="text-xs">
                        {language === 'ar' ? v.labelAr : v.labelFr}
                      </span>
                      <span
                        className={`font-mono text-xs px-2 py-0.5 rounded-md ${
                          active
                            ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/70'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {v.example}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </SettingsSectionCard>

      {/* 2. Exchange Rates, Tax & Live Preview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SettingsSectionCard
          title="2. Fiscalité, TVA & Taux de Change"
          description="Paramètres appliqués aux bons de commande (PO), rapports budgétaires et conversions multi-devises."
          icon={<ArrowRightLeft />}
          footer={
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Base comptable usine : <b className="font-mono text-slate-800 dark:text-slate-200">MAD</b>
              </span>
              <button
                type="button"
                onClick={handleSaveRatesAndFiscal}
                disabled={!canManageSettings}
                className={SETTINGS_BUTTON_STYLES.primary}
              >
                <Save className="w-4 h-4" />
                <span>Enregistrer Taux &amp; Fiscalité</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Année Fiscale de Référence
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="number"
                    min={2020}
                    max={2099}
                    disabled={!canManageSettings}
                    value={fiscalYearInput}
                    onChange={(e) => setFiscalYearInput(e.target.value)}
                    className={`${SETTINGS_INPUT_CLASS} pl-9 font-mono font-bold tabular-nums disabled:opacity-60 disabled:cursor-not-allowed`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Taux de TVA Standard (%)
                </label>
                <div className="relative">
                  <Percent className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    disabled={!canManageSettings}
                    value={vatInput}
                    onChange={(e) => setVatInput(e.target.value)}
                    className={`${SETTINGS_INPUT_CLASS} pl-9 font-mono font-bold tabular-nums disabled:opacity-60 disabled:cursor-not-allowed`}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Taux 1 MAD ➔ USD ($)
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.0001"
                  disabled={!canManageSettings}
                  value={usdRateInput}
                  onChange={(e) => setUsdRateInput(e.target.value)}
                  className={`${SETTINGS_INPUT_CLASS} font-mono font-bold tabular-nums disabled:opacity-60 disabled:cursor-not-allowed`}
                />
                {inverseUsdToMad && (
                  <p className="mt-1 text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Équivalence : 1 USD ≈ {inverseUsdToMad} MAD
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Taux 1 MAD ➔ EUR (€)
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.0001"
                  disabled={!canManageSettings}
                  value={eurRateInput}
                  onChange={(e) => setEurRateInput(e.target.value)}
                  className={`${SETTINGS_INPUT_CLASS} font-mono font-bold tabular-nums disabled:opacity-60 disabled:cursor-not-allowed`}
                />
                {inverseEurToMad && (
                  <p className="mt-1 text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Équivalence : 1 EUR ≈ {inverseEurToMad} MAD
                  </p>
                )}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 block">
                  Conversion mathématique automatique à l&apos;affichage
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Si activé, multiplie les prix de base (MAD) par le taux de change lorsque USD ou EUR est sélectionné.
                </span>
              </div>
              <input
                type="checkbox"
                aria-label="Activer la conversion mathématique automatique à l'affichage"
                disabled={!canManageSettings}
                checked={config.applyExchangeRateConversion}
                onChange={(e) => {
                  if (!canManageSettings) return;
                  const nextVal = e.target.checked;
                  const before = { applyExchangeRateConversion: config.applyExchangeRateConversion };
                  updateConfig({ applyExchangeRateConversion: nextVal });
                  recordCurrencyMutation(
                    before,
                    { applyExchangeRateConversion: nextVal },
                    `Conversion FX automatique ${nextVal ? 'activée' : 'désactivée'}`
                  );
                }}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-sky-700 focus:ring-sky-600 cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
              />
            </div>
          </div>
        </SettingsSectionCard>

        {/* Live Formatting Preview & Real SSOT Stock Valuation */}
        <SettingsSectionCard
          testId="currency-preview-box"
          title="3. Aperçu du Formatage Monétaire & Valorisation Réelle"
          description="Vérification en temps réel du rendu des montants dans l'application (aperçu de formatage uniquement — aucune facturation ni commande)."
          icon={<Info />}
        >
          <div className="space-y-4">
            <div className="bg-slate-50/70 dark:bg-slate-800/60 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs pb-2 border-b border-slate-200/80 dark:border-slate-700">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  Échelle d&apos;aperçu (base 1 000 MAD · Exercice {config.fiscalYear})
                </span>
                <span className="font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sky-800 dark:text-sky-300 font-bold shrink-0">
                  ISO: {spec.code} ({spec.numericIsoCode})
                </span>
              </div>

              <div className="flex items-center justify-between text-xs py-1">
                <span className="text-slate-600 dark:text-slate-300">Montant unitaire HT (référence)</span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  {formatCurrency(previewBaseAmount, { decimals: 2 })}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs py-1">
                <span className="text-slate-600 dark:text-slate-300">
                  TVA configurée ({config.vatRatePercent}%)
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                  {formatCurrency(previewVatAmount, { decimals: 2 })}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200/80 dark:border-slate-700">
                <span className="font-bold text-slate-800 dark:text-slate-100">Rendu TTC formaté</span>
                <span className="font-mono tabular-nums font-extrabold text-sky-800 dark:text-sky-300 text-sm">
                  {formatCurrency(previewTotalWithVat, { decimals: 2 })}
                </span>
              </div>
            </div>

            <div
              data-testid="currency-live-stock-valuation"
              className="bg-emerald-50/60 dark:bg-emerald-950/35 rounded-2xl p-3.5 border border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200 block">
                  Valorisation Réelle du Stock PDR (Live SSOT)
                </span>
                <span className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 block tabular-nums">
                  {liveStockValuation.skuCount > 0
                    ? `${liveStockValuation.skuCount} article(s) PDR · ${liveStockValuation.pricedSkuCount} valorisé(s)`
                    : 'Stock usine vide — aucune valeur fictive injectée'}
                </span>
              </div>
              <span className="font-mono tabular-nums font-extrabold text-emerald-700 dark:text-emerald-300 text-sm shrink-0">
                {formatCurrency(liveStockValuation.totalValue)}
              </span>
            </div>

            <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 py-2.5 rounded-xl border border-slate-200/70 dark:border-slate-700">
              {language === 'ar' ? spec.iconMeta.standardNoteAr : spec.iconMeta.standardNoteFr}
            </div>
          </div>
        </SettingsSectionCard>
      </div>
    </div>
  );
}
