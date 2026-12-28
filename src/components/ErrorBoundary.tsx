import React, { Component, ErrorInfo, ReactNode } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Production React Error Boundary providing graceful recovery if an unexpected
 * runtime or WebGL/XR UI exception occurs.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[AetherScope ErrorBoundary]', error, info.componentStack);
  }

  private handleReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="fixed inset-0 flex items-center justify-center bg-[#07090d] text-white p-6"
        >
          <div className="max-w-md w-full rounded-2xl bg-[#0e131e] border border-white/15 p-6 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-400/15 border border-amber-300/35 flex items-center justify-center">
              <Sparkles className="w-6 h-6 text-amber-300" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold tracking-tight">Optical Engine Interrupted</h1>
              <p className="text-xs text-white/65 leading-relaxed">
                AetherScope XR caught a rendering error and paused safely to protect your session.
              </p>
              {this.state.errorMessage && (
                <p className="mt-2 rounded-lg bg-black/45 border border-white/10 px-3 py-2 text-[11px] font-mono text-rose-200 break-words">
                  {this.state.errorMessage}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-semibold text-xs transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reload AetherScope XR
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
