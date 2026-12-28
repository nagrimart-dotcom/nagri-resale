import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application Error:', error, info.componentStack);
  }

  handleReload = (): void => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-dvh flex items-center justify-center p-4 bg-light-background text-light-on-background dark:bg-dark-background dark:text-dark-on-background">
        <div className="max-w-md w-full rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-6 text-center flex flex-col gap-3 shadow-sm">
          <h1 className="font-headline text-[20px] font-bold text-light-on-surface dark:text-dark-on-surface">
            Something went wrong
          </h1>
          <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
            Please refresh the page to continue using Nagri Resale.
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="min-h-[46px] px-5 rounded-[10px] bg-brand-navy text-pure-white text-[14px] font-semibold hover:opacity-95 nr-btn-press cursor-pointer self-center"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
