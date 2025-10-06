import '@testing-library/jest-dom';

// Mock Electron modules for testing
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn((name: string) => {
      if (name === 'userData') return '/tmp/test-user-data';
      return '/tmp/test-path';
    }),
  },
  ipcMain: {
    handle: jest.fn(),
    removeHandler: jest.fn(),
  },
  BrowserWindow: jest.fn(),
}));

// Mock fs module for audit service
jest.mock('fs', () => ({
  promises: {
    mkdir: jest.fn().mockResolvedValue(undefined),
    appendFile: jest.fn().mockResolvedValue(undefined),
    readFile: jest.fn().mockResolvedValue('[]'),
  },
}));

// Enhanced DOM and Web API mocking
if (typeof global !== 'undefined') {
  // URL API mocking
  if (!(global as any).URL) {
    (global as any).URL = {
      createObjectURL: () => 'blob:mock-url',
      revokeObjectURL: () => {},
    };
  } else if ((global as any).URL && !(global as any).URL.createObjectURL) {
    (global as any).URL.createObjectURL = () => 'blob:mock-url';
    (global as any).URL.revokeObjectURL = () => {};
  }

  // Mock window.matchMedia for responsive design tests
  if (typeof window !== 'undefined' && !window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: jest.fn(), // deprecated
        removeListener: jest.fn(), // deprecated
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });
  }

  // Mock ResizeObserver
  if (!global.ResizeObserver) {
    global.ResizeObserver = jest.fn().mockImplementation(() => ({
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn(),
    }));
  }

  // Mock IntersectionObserver
  if (!global.IntersectionObserver) {
    global.IntersectionObserver = jest.fn().mockImplementation(() => ({
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn(),
    }));
  }
}

// Set test environment
process.env.NODE_ENV = 'test';
