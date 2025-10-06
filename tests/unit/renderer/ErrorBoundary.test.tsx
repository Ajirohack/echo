/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ErrorBoundary } from '../../../src/renderer/components/ErrorBoundary';

// Mock logger
jest.mock('../../../src/renderer/utils/logger', () => ({
  logger: {
    error: jest.fn(),
  },
}));

// Component that throws an error for testing
const ThrowError = ({
  shouldThrow = false,
  errorMessage = 'Test error',
}: {
  shouldThrow?: boolean;
  errorMessage?: string;
}) => {
  if (shouldThrow) {
    throw new Error(errorMessage);
  }
  return <div>No error</div>;
};

// Component that throws during render
const AlwaysThrows = ({ message = 'Always throws' }: { message?: string }) => {
  throw new Error(message);
};

describe('ErrorBoundary component', () => {
  // Suppress console.error for these tests since we're intentionally throwing errors
  const originalError = console.error;
  beforeAll(() => {
    console.error = jest.fn();
  });

  afterAll(() => {
    console.error = originalError;
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Normal Operation', () => {
    it('renders children when no error occurs', () => {
      render(
        <ErrorBoundary>
          <div>Child component</div>
        </ErrorBoundary>
      );

      expect(screen.getByText('Child component')).toBeInTheDocument();
    });

    it('renders multiple children without errors', () => {
      render(
        <ErrorBoundary>
          <div>First child</div>
          <div>Second child</div>
          <span>Third child</span>
        </ErrorBoundary>
      );

      expect(screen.getByText('First child')).toBeInTheDocument();
      expect(screen.getByText('Second child')).toBeInTheDocument();
      expect(screen.getByText('Third child')).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('catches errors and displays default fallback UI', () => {
      render(
        <ErrorBoundary>
          <AlwaysThrows />
        </ErrorBoundary>
      );

      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
      expect(screen.getByText('Always throws')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('displays custom error message in fallback UI', () => {
      render(
        <ErrorBoundary>
          <AlwaysThrows message="Custom error message" />
        </ErrorBoundary>
      );

      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
      expect(screen.getByText('Custom error message')).toBeInTheDocument();
    });

    it('renders custom fallback UI when provided', () => {
      const customFallback = (
        <div className="custom-error">
          <h1>Custom Error UI</h1>
          <p>Something went wrong with custom styling</p>
        </div>
      );

      render(
        <ErrorBoundary fallback={customFallback}>
          <AlwaysThrows />
        </ErrorBoundary>
      );

      expect(screen.getByText('Custom Error UI')).toBeInTheDocument();
      expect(screen.getByText('Something went wrong with custom styling')).toBeInTheDocument();
      expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
    });

    it('logs error details when error is caught', async () => {
      const loggerModule = await import('../../../src/renderer/utils/logger');
      const { logger } = loggerModule;

      render(
        <ErrorBoundary>
          <AlwaysThrows message="Logged error" />
        </ErrorBoundary>
      );

      expect(logger.error).toHaveBeenCalledWith(
        'Error caught by boundary:',
        expect.any(Error),
        expect.objectContaining({
          componentStack: expect.any(String),
        })
      );
    });
  });

  describe('Recovery Mechanism', () => {
    it('allows recovery by clicking "Try again" button', () => {
      const TestComponent = ({ shouldError }: { shouldError: boolean }) => {
        if (shouldError) {
          throw new Error('Recoverable error');
        }
        return <div>Recovered successfully</div>;
      };

      // Use a wrapper component to control the error state
      const TestWrapper = () => {
        const [hasError, setHasError] = React.useState(true);
        
        return (
          <div>
            <button onClick={() => setHasError(false)}>Fix Error</button>
            <ErrorBoundary>
              <TestComponent shouldError={hasError} />
            </ErrorBoundary>
          </div>
        );
      };

      render(<TestWrapper />);

      // Initially shows error
      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
      expect(screen.getByText('Recoverable error')).toBeInTheDocument();

      // Fix the error condition
      fireEvent.click(screen.getByText('Fix Error'));

      // Click try again
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

      // Should show recovered content
      expect(screen.getByText('Recovered successfully')).toBeInTheDocument();
      expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
    });

    it('resets error state when "Try again" is clicked', () => {
      render(
        <ErrorBoundary>
          <AlwaysThrows />
        </ErrorBoundary>
      );

      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
      
      const tryAgainButton = screen.getByRole('button', { name: 'Try again' });
      fireEvent.click(tryAgainButton);

      // The error boundary should attempt to re-render children
      // Since AlwaysThrows will throw again, we should still see the error
      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    });
  });

  describe('Error Boundary State Management', () => {
    it('maintains error state until reset', () => {
      const ConditionalError = ({ trigger }: { trigger: boolean }) => {
        if (trigger) throw new Error('Conditional error');
        return <div>No error state</div>;
      };

      const TestWrapper = () => {
        const [triggerError, setTriggerError] = React.useState(false);
        
        return (
          <div>
            <button onClick={() => setTriggerError(true)}>Trigger Error</button>
            <ErrorBoundary>
              <ConditionalError trigger={triggerError} />
            </ErrorBoundary>
          </div>
        );
      };

      render(<TestWrapper />);

      // Initially no error
      expect(screen.getByText('No error state')).toBeInTheDocument();

      // Trigger error
      fireEvent.click(screen.getByText('Trigger Error'));

      // Should show error UI
      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
      expect(screen.getByText('Conditional error')).toBeInTheDocument();
    });

    it('handles errors in different child components', async () => {
      const ErrorComponent1 = () => {
        throw new Error('Error from component 1');
      };

      const ErrorComponent2 = () => {
        throw new Error('Error from component 2');
      };

      const TestWrapper = () => {
        const [whichError, setWhichError] = React.useState<number | null>(null);
        const [resetKey, setResetKey] = React.useState(0);
        
        return (
          <div>
            <button onClick={() => setWhichError(1)}>Error 1</button>
            <button onClick={() => setWhichError(2)}>Error 2</button>
            <button onClick={() => { setWhichError(null); setResetKey(k => k + 1); }}>Reset</button>
            <ErrorBoundary key={resetKey}>
              {whichError === 1 && <ErrorComponent1 />}
              {whichError === 2 && <ErrorComponent2 />}
              {whichError === null && <div>No error</div>}
            </ErrorBoundary>
          </div>
        );
      };

      render(<TestWrapper />);

      // Test first error
      fireEvent.click(screen.getByText('Error 1'));
      expect(screen.getByText('Error from component 1')).toBeInTheDocument();

      // Reset and test second error
      fireEvent.click(screen.getByText('Reset'));
      
      // Wait for the error boundary to reset
      await waitFor(() => {
        expect(screen.getByText('No error')).toBeInTheDocument();
      });
      
      fireEvent.click(screen.getByText('Error 2'));
      
      // Wait for the new error to be caught
      await waitFor(() => {
        expect(screen.getByText('Error from component 2')).toBeInTheDocument();
      });
    });
  });

  describe('Edge Cases', () => {
    it('handles errors with undefined messages', () => {
      const ErrorWithUndefinedMessage = () => {
        const error = new Error();
        error.message = undefined as any;
        throw error;
      };

      render(
        <ErrorBoundary>
          <ErrorWithUndefinedMessage />
        </ErrorBoundary>
      );

      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
      // Should not crash when error message is undefined
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('handles non-Error objects being thrown', () => {
      const ThrowString = () => {
        throw 'String error';
      };

      render(
        <ErrorBoundary>
          <ThrowString />
        </ErrorBoundary>
      );

      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('applies correct CSS classes to error boundary elements', () => {
      render(
        <ErrorBoundary>
          <AlwaysThrows />
        </ErrorBoundary>
      );

      const errorContainer = screen.getByText('Something went wrong').closest('.error-boundary');
      expect(errorContainer).toBeInTheDocument();
      expect(errorContainer).toHaveClass('error-boundary');
    });

    it('handles custom fallback with complex JSX', () => {
      const complexFallback = (
        <div className="complex-fallback">
          <header>
            <h1>Application Error</h1>
          </header>
          <main>
            <p>The application encountered an unexpected error.</p>
            <details>
              <summary>Technical Details</summary>
              <p>Please contact support if this issue persists.</p>
            </details>
          </main>
          <footer>
            <button type="button">Report Issue</button>
          </footer>
        </div>
      );

      render(
        <ErrorBoundary fallback={complexFallback}>
          <AlwaysThrows />
        </ErrorBoundary>
      );

      expect(screen.getByText('Application Error')).toBeInTheDocument();
      expect(screen.getByText('The application encountered an unexpected error.')).toBeInTheDocument();
      expect(screen.getByText('Technical Details')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Report Issue' })).toBeInTheDocument();
    });
  });
});