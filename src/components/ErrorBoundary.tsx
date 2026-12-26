import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { reportError } from '../lib/errorReports';
import i18n from '../lib/i18n';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Catches render errors below it and shows a recoverable fallback instead of a
 * blank screen — on a POS terminal, a white screen mid-sale is the worst
 * possible failure mode.
 */
export class ErrorBoundary extends Component<Props, State> {
  public override state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
    reportError(error, errorInfo.componentStack ?? undefined);
  }

  private handleReload = () => {
    window.location.reload();
  };

  /**
   * Shows the recovery screen once a descendant has thrown, otherwise the
   * children unchanged. A POS that renders nothing is a till that cannot take
   * money, so the fallback offers a reload rather than a blank page.
   */
  public override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full flex items-center justify-center bg-background p-6">
          <div className="bg-card border border-border rounded-window p-8 max-w-md w-full shadow-2xl flex flex-col items-center text-center">
            <div className="size-16 bg-bad/10 rounded-full flex items-center justify-center mb-6">
              <AlertTriangle className="size-8 text-bad" />
            </div>

            <h2 className="page-title mb-2">{i18n.t('errorBoundary.title')}</h2>

            <p className="text-sm text-muted-foreground mb-8">
              {this.state.error?.message || i18n.t('errorBoundary.body')}
            </p>

            <button onClick={this.handleReload} className="btn-primary btn-main w-full">
              <RefreshCw className="size-4" />
              <span>{i18n.t('errorBoundary.reload')}</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
