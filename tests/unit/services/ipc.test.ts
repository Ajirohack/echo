jest.mock('electron', () => ({
  ipcMain: { handle: jest.fn() },
}));

import { setupIPC } from '../../../src/main/ipc';
import { BrowserWindow } from 'electron';

describe('IPC setup', () => {
  it('registers handlers without throwing', () => {
    // Create minimal stubs
    const win: any = {
      minimize: () => {},
      isMaximized: () => false,
      unmaximize: () => {},
      maximize: () => {},
      close: () => {},
      webContents: { openDevTools: () => {}, once: (evt: string, cb: any) => cb() },
    };

    const ttsEngine: any = { synthesize: jest.fn(), getAvailableVoices: jest.fn() };
    const dataAccess: any = { getAllRequests: jest.fn(), deleteRequest: jest.fn() };

    expect(() => setupIPC(win as BrowserWindow, ttsEngine, dataAccess)).not.toThrow();
  });
});
