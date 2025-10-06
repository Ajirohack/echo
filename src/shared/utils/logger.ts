/**
 * Shared logger implementation for both main and renderer processes
 */

export type LogArgs = unknown[];

/**
 * Determines if the application is running in a test environment
 */
export const isTestEnv = (): boolean => {
  return (
    typeof process !== 'undefined' &&
    (process.env.NODE_ENV === 'test' || !!process.env.JEST_WORKER_ID)
  );
};

/**
 * Determines if the application is running in production mode
 */
export const isProductionEnv = (): boolean => {
  return (
    typeof process !== 'undefined' &&
    typeof process.env !== 'undefined' &&
    process.env.NODE_ENV === 'production'
  );
};

/**
 * Creates a logger instance with consistent behavior across main and renderer processes
 */
export const createLogger = (
  options: {
    disableInTest?: boolean;
    enableDebugInProd?: boolean;
  } = {}
) => {
  const { disableInTest = true, enableDebugInProd = false } = options;

  return {
    info: (...args: LogArgs) => {
      if (disableInTest && isTestEnv()) return;
      // eslint-disable-next-line no-console
      console.log(...args);
    },
    warn: (...args: LogArgs) => {
      if (disableInTest && isTestEnv()) return;
      // eslint-disable-next-line no-console
      console.warn(...args);
    },
    error: (...args: LogArgs) => {
      if (disableInTest && isTestEnv()) return;
      // eslint-disable-next-line no-console
      console.error(...args);
    },
    debug: (...args: LogArgs) => {
      if (disableInTest && isTestEnv()) return;
      if (!isProductionEnv() || enableDebugInProd) {
        // eslint-disable-next-line no-console
        console.debug(...args);
      }
    },
  };
};

/**
 * Default logger instance
 */
export const logger = createLogger();