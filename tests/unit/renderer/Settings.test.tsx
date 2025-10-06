import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { Settings } from '../../../src/renderer/components/Settings';
import type { AppSettings } from '../../../src/main/types/app';
import type { VoiceMeta } from '../../../src/main/providers/providerInterface';
import { logger } from '../../../src/renderer/utils/logger';

// Mock logger
jest.mock('../../../src/renderer/utils/logger', () => ({
  logger: {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
  },
}));

describe('Settings Component', () => {
  const mockOnBack = jest.fn();
  const mockOnAbout = jest.fn();

  const mockSettings: AppSettings = {
    audio: {
      defaultVoice: 'test-voice-id',
      playbackRate: 1.0,
      volume: 0.8,
    },
    providers: {
      elevenlabs: {
        present: true,
        defaultVoice: 'el-voice-id',
      },
      huggingface: {
        present: true,
        defaultModel: 'microsoft/speecht5_tts',
      },
      groq: {
        present: false,
      },
    },
    ui: {
      theme: 'dark',
      language: 'en',
    },
    privacy: {
      telemetry: false,
      cacheAudio: true,
      localModel: false,
    },
  };

  const mockVoices: VoiceMeta[] = [
    { id: 'voice1', name: 'Rachel', language: 'en', provider: 'elevenlabs' },
    { id: 'voice2', name: 'Josh', language: 'en', provider: 'elevenlabs' },
    { id: 'voice3', name: 'HF Voice', language: 'en', provider: 'huggingface' },
  ];

  const mockElectronAPI = {
    getSettings: jest.fn(),
    setSettings: jest.fn(),
    getVoices: jest.fn(),
    getApiKey: jest.fn(),
    storeApiKey: jest.fn(),
    validateApiKey: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    // Setup default mocks
    mockElectronAPI.getSettings.mockResolvedValue(mockSettings);
    mockElectronAPI.getVoices.mockResolvedValue(mockVoices);
    mockElectronAPI.getApiKey.mockResolvedValue({ present: true });
    mockElectronAPI.setSettings.mockResolvedValue(undefined);
    mockElectronAPI.storeApiKey.mockResolvedValue(undefined);
    mockElectronAPI.validateApiKey.mockResolvedValue({ valid: true });

    (window as any).electronAPI = mockElectronAPI;
  });

  afterEach(() => {
    delete (window as any).electronAPI;
  });

  describe('Rendering', () => {
    it('renders the settings interface correctly', async () => {
      render(<Settings onBack={mockOnBack} />);

      expect(screen.getByText('Settings')).toBeInTheDocument();
      expect(screen.getByText('API Configuration')).toBeInTheDocument();
      expect(screen.getByText('Audio Defaults')).toBeInTheDocument();
      expect(screen.getByText('Provider Defaults')).toBeInTheDocument();
      expect(screen.getByText('Preferences')).toBeInTheDocument();
    });

    it('renders navigation sidebar', () => {
      render(<Settings onBack={mockOnBack} />);

      expect(screen.getByText('🗣️ Speak')).toBeInTheDocument();
      expect(screen.getByText('⚙️ Settings')).toBeInTheDocument();
      expect(screen.getByText('ℹ️ About')).toBeInTheDocument();
    });

    it('renders back button', () => {
      render(<Settings onBack={mockOnBack} />);

      expect(screen.getByText('← Back')).toBeInTheDocument();
    });
  });

  describe('Settings Loading', () => {
    it('loads settings and voices on mount with Electron', async () => {
      render(<Settings onBack={mockOnBack} />);

      await waitFor(() => {
        expect(mockElectronAPI.getSettings).toHaveBeenCalled();
        expect(mockElectronAPI.getVoices).toHaveBeenCalled();
        expect(mockElectronAPI.getApiKey).toHaveBeenCalledWith('elevenlabs');
      });
    });

    it('handles missing Electron API gracefully', async () => {
      delete (window as any).electronAPI;

      render(<Settings onBack={mockOnBack} />);

      // Should render without crashing
      expect(screen.getByText('Settings')).toBeInTheDocument();
    });
  });

  describe('Navigation', () => {
    it('calls onBack when back button is clicked', () => {
      render(<Settings onBack={mockOnBack} />);

      const backButton = screen.getByText('← Back');
      fireEvent.click(backButton);

      expect(mockOnBack).toHaveBeenCalledTimes(1);
    });

    it('calls onAbout when about button is clicked', () => {
      render(<Settings onBack={mockOnBack} onAbout={mockOnAbout} />);

      const aboutButton = screen.getByText('ℹ️ About');
      fireEvent.click(aboutButton);

      expect(mockOnAbout).toHaveBeenCalledTimes(1);
    });
  });
});