import { BookOpen, RotateCcw, ShieldCheck } from 'lucide-react';
import { SettingsSectionCard, SETTINGS_BUTTON_STYLES } from './settingsUi';

export interface SettingsMvtLogicTabProps {
  onNavigateToGuide?: () => void;
}

/**
 * Movement & Stock Business Logic reference panel (3 Categories & 5 Operational Flows).
 * Read-only reference documentation — operational rules are enforced by StockCalculationService.
 */
export default function SettingsMvtLogicTab({ onNavigateToGuide }: SettingsMvtLogicTabProps) {
  const cardCls =
    'p-4 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/40 space-y-2.5 flex flex-col justify-between';
  const boxCls =
    'bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/80 rounded-xl';

  return (
    <div className="space-y-6">
      <SettingsSectionCard
        title="Logique des Mouvements de Stock (Référentiel des 5 Flux Usine)"
        description="Cartographie officielle des flux magasin : distinction entre flux Interne, Externe (Sous-traitance/Achat) et Commandes en Attente avec traçabilité #INCONNU."
        icon={<RotateCcw />}
        headerRight={
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="mvt-logic-readonly-badge"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
              <span>Documentation (Lecture seule)</span>
            </span>
            {onNavigateToGuide && (
              <button
                type="button"
                data-testid="mvt-logic-open-guide-btn"
                onClick={onNavigateToGuide}
                className={SETTINGS_BUTTON_STYLES.secondary}
              >
                <BookOpen className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                <span>Ouvrir le Guide Complet</span>
              </button>
            )}
          </div>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Card 1: Sortie Interne */}
          <div className={cardCls}>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-600" />
                  1. Sortie Interne
                </span>
                <span className="text-[10px] font-mono font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 px-2 py-0.5 rounded-full">
                  Stock ➔ Atelier
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Consommation directe de pièces pour la maintenance corrective, préventive ou amélioration d&apos;une machine.
              </p>
              <p className={`text-[11px] text-slate-700 dark:text-slate-200 font-medium px-3 py-2 ${boxCls}`}>
                <b>En pratique :</b> sortie magasin rattachée à une machine et un bon de travail.
              </p>
            </div>
            <div className={`text-[11px] font-mono text-slate-700 dark:text-slate-200 p-3 space-y-1 ${boxCls}`}>
              <div>
                <b>Traçabilité :</b> N° Bon + Tech + Zone + Machine
              </div>
              <div>
                <b>Impact Stock :</b> Déduction validée (
                <span className="text-rose-600 dark:text-rose-400 font-bold">-Qte</span>)
              </div>
            </div>
          </div>

          {/* Card 2: Entrée Interne */}
          <div className={cardCls}>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  2. Entrée Interne (Retour)
                </span>
                <span className="text-[10px] font-mono font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 px-2 py-0.5 rounded-full">
                  Atelier ➔ Stock
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Restitution de pièces non utilisées ou trouvées sur le terrain. Si aucun Bon n&apos;est fourni, le système applique le Tag <b>#INCONNU</b>.
              </p>
              <p className={`text-[11px] text-slate-700 dark:text-slate-200 font-medium px-3 py-2 ${boxCls}`}>
                <b>En pratique :</b> réintégration d&apos;une pièce neuve non montée après intervention.
              </p>
            </div>
            <div className={`text-[11px] font-mono text-slate-700 dark:text-slate-200 p-3 space-y-1 ${boxCls}`}>
              <div>
                <b>Règle Bon Vide :</b> Génère N° Bon{' '}
                <b className="text-amber-700 dark:text-amber-400">INCONNU</b>
              </div>
              <div>
                <b>Impact Stock :</b> Ajout immédiat (
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">+Qte</span>)
              </div>
            </div>
          </div>

          {/* Card 3: Sortie Externe */}
          <div className={cardCls}>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-orange-600" />
                  3. Sortie Externe
                </span>
                <span className="text-[10px] font-mono font-bold bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300 border border-orange-200 dark:border-orange-800/70 px-2 py-0.5 rounded-full">
                  Stock ➔ Réparation/Prêt
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Envoi d&apos;un sous-ensemble (Moteur, Pompe) en réparation chez un sous-traitant extérieur ou prêt entre usines.
              </p>
              <p className={`text-[11px] text-slate-700 dark:text-slate-200 font-medium px-3 py-2 ${boxCls}`}>
                <b>En pratique :</b> expédition externe pour rebobinage, usinage ou révision.
              </p>
            </div>
            <div className={`text-[11px] font-mono text-slate-700 dark:text-slate-200 p-3 space-y-1 ${boxCls}`}>
              <div>
                <b>Champs :</b> N° Bon Externe + Presta/Fournisseur
              </div>
              <div>
                <b>Impact Stock :</b> Déduction (
                <span className="text-rose-600 dark:text-rose-400 font-bold">-Qte</span>)
              </div>
            </div>
          </div>

          {/* Card 4: Entrée Externe */}
          <div className={cardCls}>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-600" />
                  4. Entrée Externe (Achat)
                </span>
                <span className="text-[10px] font-mono font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 px-2 py-0.5 rounded-full">
                  Fournisseur ➔ Stock
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Réception de réapprovisionnement sous-traitant / fournisseur ou retour de pièce réparée de l&apos;extérieur.
              </p>
              <p className={`text-[11px] text-slate-700 dark:text-slate-200 font-medium px-3 py-2 ${boxCls}`}>
                <b>En pratique :</b> réception sur bon de livraison fournisseur avec mise en rayon.
              </p>
            </div>
            <div className={`text-[11px] font-mono text-slate-700 dark:text-slate-200 p-3 space-y-1 ${boxCls}`}>
              <div>
                <b>Champs :</b> Fournisseur + Emplacement Réception
              </div>
              <div>
                <b>Impact Stock :</b> Crédit immédiat (
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">+Qte</span>)
              </div>
            </div>
          </div>

          {/* Card 5: Commande */}
          <div className={`${cardCls} md:col-span-2 lg:col-span-2`}>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  5. Demande / Commande en Attente
                </span>
                <span className="text-[10px] font-mono font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 px-2 py-0.5 rounded-full">
                  En Attente ➔ Dashboard
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Demande de réapprovisionnement initiée par un technicien ou chef d&apos;équipe. La demande apparaît sur le Dashboard principal dans la section <b>Commandes en Attente</b> sans modifier le Stock Actuel jusqu&apos;à la confirmation de réception.
              </p>
              <p className={`text-[11px] text-slate-700 dark:text-slate-200 font-medium px-3 py-2 ${boxCls}`}>
                <b>En pratique :</b> expression de besoin magasin en attente de livraison physique.
              </p>
            </div>
            <div
              className={`text-[11px] font-mono text-slate-700 dark:text-slate-200 p-3 flex flex-col sm:flex-row justify-between gap-2 ${boxCls}`}
            >
              <div>
                <b>Tag Automatique :</b>{' '}
                <span className="bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 px-2 py-0.5 rounded-full font-bold">
                  #COMMANDE_EN_ATTENTE
                </span>
              </div>
              <div>
                <b>Validation :</b> Clic sur &laquo; Valider Réception &raquo; ➔ Converti en{' '}
                <b>Entrée Externe</b>
              </div>
            </div>
          </div>
        </div>

        {/* Read-Only Governance Note: Maker-Checker Validation Lifecycle */}
        <div className="mt-5 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-start gap-3 text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
          <ShieldCheck className="w-5 h-5 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-slate-900 dark:text-slate-100">
              Gouvernance Maker-Checker (Validation Superviseur) :
            </span>{' '}
            Les exécutions saisies par les techniciens terrain (Bons de Travail{' '}
            <code className="font-mono font-bold text-sky-800 dark:text-sky-300">BT</code>, exécutions préventives et demandes de sortie PDR) passent par l&apos;état intermédiaire{' '}
            <span className="font-mono font-bold px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 text-sky-900 dark:text-sky-300 border border-slate-300 dark:border-slate-700">
              PENDING_VALIDATION
            </span>{' '}
            et ne déduisent le stock physique (
            <code className="font-mono">Stock Actuel = Initial + Entrées − Sorties</code>) qu&apos;après approbation d&apos;un superviseur ou responsable magasin.
          </div>
        </div>
      </SettingsSectionCard>
    </div>
  );
}
