import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Logger } from '../../../../core/logger/LoggerService';

export interface DashboardSectionErrorBoundaryProps {
  sectionName: string;
  children: ReactNode;
}

interface DashboardSectionErrorBoundaryState {
  hasError: boolean;
}

/**
 * Isolates rendering faults inside individual Dashboard sections so a single malformed record
 * never crashes the entire executive cockpit. Never exposes raw stack traces in UI.
 */
export class DashboardSectionErrorBoundary extends Component<
  DashboardSectionErrorBoundaryProps,
  DashboardSectionErrorBoundaryState
> {
  state: DashboardSectionErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): DashboardSectionErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    Logger.error(`[DashboardSectionErrorBoundary:${this.props.sectionName}]`, {
      message: error?.message || 'Unexpected render error',
      componentStack: info?.componentStack?.slice(0, 400),
    });
  }

  private handleReset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-rose-900 dark:text-rose-200">
                Section temporairement indisponible ({this.props.sectionName})
              </div>
              <p className="text-[11px] text-rose-700/90 dark:text-rose-300/90 mt-0.5">
                Une erreur d&apos;affichage isolée a été contenue sans impact sur vos données.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-xs font-bold hover:bg-rose-50 dark:hover:bg-rose-950/60 transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Réessayer</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
