/// <reference types="jest" />
/**
 * @jest-environment node
 */

jest.mock('electron', () => {
  const handlers = new Map<string, (...args: any[]) => any>();
  return {
    app: {
      getPath: jest.fn((name: string) => {
        if (name === 'userData') return '/tmp/test-user-data';
        return '/tmp/test-path';
      }),
    },
    ipcMain: {
      handle: jest.fn((channel: string, handler: (...args: any[]) => any) => {
        handlers.set(channel, handler);
      }),
      removeHandler: jest.fn(),
      // Helper for tests
      __getHandler: (channel: string) => handlers.get(channel),
    },
  };
});

// Mock fs module for audit service
jest.mock('fs', () => ({
  promises: {
    mkdir: jest.fn().mockResolvedValue(undefined),
    appendFile: jest.fn().mockResolvedValue(undefined),
    readFile: jest.fn().mockResolvedValue('[]'),
  },
}));

// Note: Do not import ipcMain at top-level; re-import after setupIPC in each test to ensure same module instance

describe('IPC integration', () => {
  it('settings:get returns structured settings with provider presence', async () => {
    jest.resetModules();

    // Isolate module registry and apply mocks BEFORE importing ipc
    let setupIPC: any;
    let ipcMainMock: any;
    await jest.isolateModulesAsync(async () => {
      // Mock electron with handler registry
      jest.doMock('electron', () => {
        const handlers = new Map<string, Function>();
        return {
          ipcMain: {
            handle: jest.fn((channel: string, handler: Function) => {
              handlers.set(channel, handler);
            }),
            __getHandler: (channel: string) => handlers.get(channel)
          }
        };
      });

      // Mock security service for this test
      jest.doMock('../../src/main/services/securityService', () => ({
        __esModule: true,
        default: class MockSec {
          async getApiKey(name: string) {
            if (name === 'elevenlabs') return 'EL_KEY';
            if (name === 'huggingface') return '';
            if (name === 'groq') return undefined;
            return undefined;
          }
        }
      }));

      const mod = await import('../../src/main/ipc');
      setupIPC = mod.setupIPC;

      const electronMod: any = await import('electron');
      ipcMainMock = electronMod.ipcMain;
    });

    const mainWindow: any = {
      webContents: { send: jest.fn() },
      minimize: jest.fn(),
      isMaximized: () => false,
      unmaximize: jest.fn(),
      maximize: jest.fn(),
      close: jest.fn(),
    };

    const ttsEngine: any = {
      getAvailableVoices: jest.fn().mockResolvedValue([]),
      speakStream: async function* () {
        yield new Uint8Array([1,2,3]);
        yield new Uint8Array([4,5]);
      }
    };

    const dataAccess: any = {
      getSetting: jest.fn().mockReturnValue({ type: 'json', value: JSON.stringify({}) }),
      getAllRequests: jest.fn().mockReturnValue([]),
    };

    // Register handlers
    setupIPC(mainWindow, ttsEngine, dataAccess);

    const handler = (ipcMainMock as any).__getHandler('settings:get');
    expect(handler).toBeDefined();

    const result = await handler();
    expect(result.providers.elevenlabs.present).toBe(true);
    expect(result.providers.huggingface.present).toBe(false);
    expect(result.providers.groq.present).toBe(false);
  });

  it('tts:startStream emits chunks and end events', async () => {
    jest.resetModules();

    let setupIPC: any;
    let ipcMainMock: any;
    await jest.isolateModulesAsync(async () => {
      // Mock electron with handler registry
      jest.doMock('electron', () => {
        const handlers = new Map<string, Function>();
        return {
          ipcMain: {
            handle: jest.fn((channel: string, handler: Function) => {
              handlers.set(channel, handler);
            }),
            __getHandler: (channel: string) => handlers.get(channel)
          }
        };
      });

      // Minimal security service mock
      jest.doMock('../../src/main/services/securityService', () => ({
        __esModule: true,
        default: class MockSec {}
      }));

      const mod = await import('../../src/main/ipc');
      setupIPC = mod.setupIPC;

      const electronMod: any = await import('electron');
      ipcMainMock = electronMod.ipcMain;
    });

    const mainWindow: any = {
      webContents: { send: jest.fn() },
      minimize: jest.fn(),
      isMaximized: () => false,
      unmaximize: jest.fn(),
      maximize: jest.fn(),
      close: jest.fn(),
    };

    const ttsEngine: any = {
      speakStream: async function* () {
        yield new Uint8Array([7,8]);
        yield new Uint8Array([9]);
      }
    };
    const dataAccess: any = {
      getAllRequests: jest.fn().mockReturnValue([]),
      getSetting: jest.fn().mockReturnValue(undefined)
    };

    setupIPC(mainWindow, ttsEngine, dataAccess);

    const handler = (ipcMainMock as any).__getHandler('tts:startStream');
    expect(handler).toBeDefined();

    const payload = { text: 'hello', language: 'en' };
    await handler({}, payload);

    // Allow background streaming to run
    await new Promise((r) => setTimeout(r, 50));

    const calls = (mainWindow.webContents.send as jest.Mock).mock.calls;
    const chunkEvents = calls.filter(([ch]: any[]) => ch === 'tts:stream-chunk');
    const endEvents = calls.filter(([ch]: any[]) => ch === 'tts:stream-end');

    expect(chunkEvents.length).toBeGreaterThanOrEqual(2);
    expect(endEvents.length).toBe(1);
  });

  it('tts:startStream rejects when payload text is missing', async () => {
    jest.resetModules();

    let setupIPC: any;
    let ipcMainMock: any;
    await jest.isolateModulesAsync(async () => {
      jest.doMock('electron', () => {
        const handlers = new Map<string, Function>();
        return {
          ipcMain: {
            handle: jest.fn((channel: string, handler: Function) => {
              handlers.set(channel, handler);
            }),
            __getHandler: (channel: string) => handlers.get(channel)
          }
        };
      });

      jest.doMock('../../src/main/services/securityService', () => ({
        __esModule: true,
        default: class MockSec {}
      }));

      const mod = await import('../../src/main/ipc');
      setupIPC = mod.setupIPC;

      const electronMod: any = await import('electron');
      ipcMainMock = electronMod.ipcMain;
    });

    const mainWindow: any = { webContents: { send: jest.fn() }, minimize: jest.fn(), isMaximized: () => false, unmaximize: jest.fn(), maximize: jest.fn(), close: jest.fn() };
    const ttsEngine: any = { speakStream: async function* () {} };
    const dataAccess: any = { getAllRequests: jest.fn().mockReturnValue([]), getSetting: jest.fn().mockReturnValue(undefined) };

    setupIPC(mainWindow, ttsEngine, dataAccess);

    const handler = (ipcMainMock as any).__getHandler('tts:startStream');
    await expect(handler({}, { text: '' })).rejects.toThrow('Start stream failed: Validation failed: Text must be at least 1 character(s)');
  });

  it('tts:startStream rejects when language unsupported', async () => {
    jest.resetModules();

    let setupIPC: any;
    let ipcMainMock: any;
    await jest.isolateModulesAsync(async () => {
      jest.doMock('electron', () => {
        const handlers = new Map<string, Function>();
        return {
          ipcMain: {
            handle: jest.fn((channel: string, handler: Function) => {
              handlers.set(channel, handler);
            }),
            __getHandler: (channel: string) => handlers.get(channel)
          }
        };
      });

      jest.doMock('../../src/main/services/securityService', () => ({ __esModule: true, default: class MockSec {} }));

      const mod = await import('../../src/main/ipc');
      setupIPC = mod.setupIPC;

      const electronMod: any = await import('electron');
      ipcMainMock = electronMod.ipcMain;
    });

    const mainWindow: any = { webContents: { send: jest.fn() }, minimize: jest.fn(), isMaximized: () => false, unmaximize: jest.fn(), maximize: jest.fn(), close: jest.fn() };
    const ttsEngine: any = { speakStream: async function* () {} };
    const dataAccess: any = { getAllRequests: jest.fn().mockReturnValue([]), getSetting: jest.fn().mockReturnValue(undefined) };

    setupIPC(mainWindow, ttsEngine, dataAccess);

    const handler = (ipcMainMock as any).__getHandler('tts:startStream');
    await expect(handler({}, { text: 'hello', language: 'xx' })).rejects.toThrow('Validation failed: Unsupported language: xx. Allowed: en, es, fr, de, it, pt, zh, ja, ko, ru, ar, hi, nl, sv, da, no');
  });

  it('tts:startStream emits stream-error when provider fails mid-stream', async () => {
    jest.resetModules();

    let setupIPC: any;
    let ipcMainMock: any;
    await jest.isolateModulesAsync(async () => {
      jest.doMock('electron', () => {
        const handlers = new Map<string, Function>();
        return {
          ipcMain: {
            handle: jest.fn((channel: string, handler: Function) => {
              handlers.set(channel, handler);
            }),
            __getHandler: (channel: string) => handlers.get(channel)
          }
        };
      });

      jest.doMock('../../src/main/services/securityService', () => ({ __esModule: true, default: class MockSec {} }));

      const mod = await import('../../src/main/ipc');
      setupIPC = mod.setupIPC;

      const electronMod: any = await import('electron');
      ipcMainMock = electronMod.ipcMain;
    });

    const mainWindow: any = { webContents: { send: jest.fn() }, minimize: jest.fn(), isMaximized: () => false, unmaximize: jest.fn(), maximize: jest.fn(), close: jest.fn() };
    const ttsEngine: any = {
      speakStream: async function* () {
        yield new Uint8Array([1]);
        throw new Error('Provider stream failed');
      }
    };
    const dataAccess: any = { getAllRequests: jest.fn().mockReturnValue([]), getSetting: jest.fn().mockReturnValue(undefined) };

    setupIPC(mainWindow, ttsEngine, dataAccess);

    const handler = (ipcMainMock as any).__getHandler('tts:startStream');
    await handler({}, { text: 'ok', language: 'en' });

    await new Promise((r) => setTimeout(r, 50));

    const calls = (mainWindow.webContents.send as jest.Mock).mock.calls;
    const errorEvents = calls.filter(([ch]: any[]) => ch === 'tts:stream-error');
    expect(errorEvents.length).toBe(1);
    expect(errorEvents[0][1]).toContain('Provider stream failed');
  });

  it('handles tts:pause, tts:resume, and tts:cancel during streaming', async () => {
    jest.resetModules();

    let setupIPC: any;
    let ipcMainMock: any;
    await jest.isolateModulesAsync(async () => {
      jest.doMock('electron', () => {
        const handlers = new Map<string, Function>();
        return {
          ipcMain: {
            handle: jest.fn((channel: string, handler: Function) => {
              handlers.set(channel, handler);
            }),
            __getHandler: (channel: string) => handlers.get(channel)
          }
        };
      });

      jest.doMock('../../src/main/services/securityService', () => ({ __esModule: true, default: class MockSec {} }));

      const mod = await import('../../src/main/ipc');
      setupIPC = mod.setupIPC;

      const electronMod: any = await import('electron');
      ipcMainMock = electronMod.ipcMain;
    });

    const mainWindow: any = { webContents: { send: jest.fn() }, minimize: jest.fn(), isMaximized: () => false, unmaximize: jest.fn(), maximize: jest.fn(), close: jest.fn() };

    // Streaming generator that yields many chunks slowly
    async function* slowStream() {
      for (let i = 0; i < 5; i++) {
        yield new Uint8Array([i]);
        await new Promise((r) => setTimeout(r, 20));
      }
    }

    const ttsEngine: any = { speakStream: slowStream };
    const dataAccess: any = { getAllRequests: jest.fn().mockReturnValue([]), getSetting: jest.fn().mockReturnValue(undefined) };

    setupIPC(mainWindow, ttsEngine, dataAccess);

    const start = (ipcMainMock as any).__getHandler('tts:startStream');
    const pause = (ipcMainMock as any).__getHandler('tts:pause');
    const resume = (ipcMainMock as any).__getHandler('tts:resume');
    const cancel = (ipcMainMock as any).__getHandler('tts:cancel');

    await start({}, { text: 'stream me', language: 'en' });

    // Pause quickly
    await pause({});
    // Wait while paused
    await new Promise((r) => setTimeout(r, 60));
    // Resume
    await resume({});
    // Let a few chunks flow
    await new Promise((r) => setTimeout(r, 50));
    // Cancel
    await cancel({});
    // Allow finalization
    await new Promise((r) => setTimeout(r, 50));

    const calls = (mainWindow.webContents.send as jest.Mock).mock.calls;
    const chunkEvents = calls.filter(([ch]: any[]) => ch === 'tts:stream-chunk');
    const endEvents = calls.filter(([ch]: any[]) => ch === 'tts:stream-end');

    // Should have at least one chunk before pause and some after resume, then end
    expect(chunkEvents.length).toBeGreaterThan(0);
    expect(endEvents.length).toBe(1);
  });

  it('settings:validateApiKey passes through SecurityService result', async () => {
    jest.resetModules();

    let setupIPC: any;
    let ipcMainMock: any;
    await jest.isolateModulesAsync(async () => {
      jest.doMock('electron', () => {
        const handlers = new Map<string, Function>();
        return {
          ipcMain: {
            handle: jest.fn((channel: string, handler: Function) => {
              handlers.set(channel, handler);
            }),
            __getHandler: (channel: string) => handlers.get(channel)
          }
        };
      });

      // Mock SecurityService.validateApiKey
      jest.doMock('../../src/main/services/securityService', () => ({
        __esModule: true,
        default: class MockSec {
          async validateApiKey(provider: string, apiKey: string) {
            return { valid: provider === 'elevenlabs' && apiKey === 'ok', message: 'mock' };
          }
        }
      }));

      const mod = await import('../../src/main/ipc');
      setupIPC = mod.setupIPC;

      const electronMod: any = await import('electron');
      ipcMainMock = electronMod.ipcMain;
    });

    const mainWindow: any = { webContents: { send: jest.fn() }, minimize: jest.fn(), isMaximized: () => false, unmaximize: jest.fn(), maximize: jest.fn(), close: jest.fn() };
    const ttsEngine: any = { speakStream: async function* () {} };
    const dataAccess: any = { getAllRequests: jest.fn().mockReturnValue([]), getSetting: jest.fn().mockReturnValue(undefined) };

    setupIPC(mainWindow, ttsEngine, dataAccess);

    const validate = (ipcMainMock as any).__getHandler('settings:validateApiKey');
    const ok = await validate({}, 'elevenlabs', 'ok');
    const bad = await validate({}, 'elevenlabs', 'nope');

    expect(ok.valid).toBe(true);
    expect(bad.valid).toBe(false);
  });

  it('settings:storeApiKey and settings:getApiKey interact with SecurityService', async () => {
    jest.resetModules();

    let setupIPC: any;
    let ipcMainMock: any;
    await jest.isolateModulesAsync(async () => {
      jest.doMock('electron', () => {
        const handlers = new Map<string, Function>();
        return {
          ipcMain: {
            handle: jest.fn((channel: string, handler: Function) => {
              handlers.set(channel, handler);
            }),
            __getHandler: (channel: string) => handlers.get(channel)
          }
        };
      });

      // Mock SecurityService store/get
      jest.doMock('../../src/main/services/securityService', () => ({
        __esModule: true,
        default: class MockSec {
          async storeApiKey() { return; }
          async getApiKey(provider: string) { return provider === 'elevenlabs' ? 'x' : null; }
        }
      }));

      const mod = await import('../../src/main/ipc');
      setupIPC = mod.setupIPC;

      const electronMod: any = await import('electron');
      ipcMainMock = electronMod.ipcMain;
    });

    const mainWindow: any = { webContents: { send: jest.fn() }, minimize: jest.fn(), isMaximized: () => false, unmaximize: jest.fn(), maximize: jest.fn(), close: jest.fn() };
    const ttsEngine: any = { speakStream: async function* () {} };
    const dataAccess: any = { getAllRequests: jest.fn().mockReturnValue([]), getSetting: jest.fn().mockReturnValue(undefined) };

    setupIPC(mainWindow, ttsEngine, dataAccess);

    const store = (ipcMainMock as any).__getHandler('settings:storeApiKey');
    const get = (ipcMainMock as any).__getHandler('settings:getApiKey');

    const storeRes = await store({}, 'elevenlabs', 'abc');
    expect(storeRes.success).toBe(true);

    const present = await get({}, 'elevenlabs');
    const absent = await get({}, 'huggingface');
    expect(present.present).toBe(true);
    expect(absent.present).toBe(false);
  });
});