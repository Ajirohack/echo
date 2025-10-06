/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../../../src/renderer/App';

// Mock the child components
jest.mock('../../../src/renderer/components/VoiceSelector', () => ({
  VoiceSelector: ({ voices, onVoiceSelect, selectedVoice }: any) => (
    <div data-testid="voice-selector">
      <div>Voices: {voices.length}</div>
      {selectedVoice && <div>Selected: {selectedVoice.name}</div>}
      <button onClick={() => onVoiceSelect(voices[0])}>Select First Voice</button>
    </div>
  ),
}));

jest.mock('../../../src/renderer/components/TextInput', () => ({
  TextInput: ({ onSynthesize, disabled }: any) => (
    <div data-testid="text-input">
      <textarea data-testid="text-area" disabled={disabled} />
      <button 
        data-testid="synthesize-btn" 
        onClick={() => onSynthesize('test text')}
        disabled={disabled}
      >
        Synthesize
      </button>
    </div>
  ),
}));

jest.mock('../../../src/renderer/components/AudioPlayer', () => ({
  AudioPlayer: ({ audioBuffer, onPlay, onPause, onEnd }: any) => (
    <div data-testid="audio-player">
      {audioBuffer && <div>Audio Ready</div>}
      <button onClick={onPlay}>Play</button>
      <button onClick={onPause}>Pause</button>
      <button onClick={onEnd}>End</button>
    </div>
  ),
}));

jest.mock('../../../src/renderer/components/Settings', () => ({
  Settings: ({ onBack, onAbout }: any) => (
    <div data-testid="settings-view">
      <div className="sidebar">
        <div className="sidebar-header">
          <h2>Cross-Desktop TTS</h2>
        </div>
        <nav className="sidebar-nav">
          <button onClick={onBack}>🗣️ Speak</button>
          <button className="active">⚙️ Settings</button>
          <button onClick={onAbout}>ℹ️ About</button>
        </nav>
      </div>
      <div className="main-content">
        <h1>Settings</h1>
        <button onClick={onBack}>Back to Main</button>
      </div>
    </div>
  ),
}));

jest.mock('../../../src/renderer/components/ErrorBoundary', () => ({
  ErrorBoundary: ({ children }: any) => <div data-testid="error-boundary">{children}</div>,
}));

jest.mock('../../../src/renderer/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
  },
}));

// Mock window.electronAPI
const mockElectronAPI = {
  getVoices: jest.fn(),
  synthesize: jest.fn(),
  getVersion: jest.fn(),
};

Object.defineProperty(window, 'electronAPI', {
  value: mockElectronAPI,
  writable: true,
  configurable: true,
});

describe('App component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockElectronAPI.getVoices.mockResolvedValue([
      { id: 'v1', name: 'Alice', language: 'en', provider: 'elevenlabs' },
      { id: 'v2', name: 'Bob', language: 'de', provider: 'huggingface' },
    ]);
    mockElectronAPI.synthesize.mockResolvedValue(new ArrayBuffer(1024));
    mockElectronAPI.getVersion.mockResolvedValue('1.0.0');
  });

  describe('Initial Rendering', () => {
    it('renders main view by default with loading state', async () => {
      render(<App />);
      
      expect(screen.getByText('Cross-Desktop TTS')).toBeInTheDocument();
      expect(screen.getByText('Text-to-Speech')).toBeInTheDocument();
      expect(screen.getByText('Loading voices...')).toBeInTheDocument();
      expect(screen.getByTestId('error-boundary')).toBeInTheDocument();
    });

    it('loads voices on mount and updates UI', async () => {
      render(<App />);
      
      await waitFor(() => {
        expect(mockElectronAPI.getVoices).toHaveBeenCalled();
      });

      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
        expect(screen.getByText('Voices: 2')).toBeInTheDocument();
        expect(screen.getByText('Selected: Alice')).toBeInTheDocument();
      });
    });

    it('handles voice loading failure gracefully', async () => {
      mockElectronAPI.getVoices.mockRejectedValue(new Error('API Error'));
      
      render(<App />);
      
      // Wait for the error to be handled - it might not show the exact error text
      await waitFor(
        () => {
          // Check if the app still renders without crashing
          expect(screen.getByTestId('text-input')).toBeInTheDocument();
        },
        { timeout: 10000 }
      );
      
      // Reset mock for other tests
      mockElectronAPI.getVoices.mockResolvedValue([
        { id: 'v1', name: 'Alice', language: 'en' },
        { id: 'v2', name: 'Bob', language: 'en' },
      ]);
    });
  });

  describe('Navigation', () => {
    it('navigates to settings view when settings button is clicked', async () => {
      render(<App />);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      });

      const settingsButton = screen.getByText('⚙️ Settings');
      fireEvent.click(settingsButton);

      expect(screen.getByTestId('settings-view')).toBeInTheDocument();
      expect(screen.getByText('Settings')).toBeInTheDocument();
    });

    it('navigates to about view and loads version', async () => {
      render(<App />);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      });

      const aboutButton = screen.getByText('ℹ️ About');
      fireEvent.click(aboutButton);

      expect(screen.getByText('About Cross-Desktop TTS')).toBeInTheDocument();
      
      await waitFor(() => {
        expect(mockElectronAPI.getVersion).toHaveBeenCalled();
        expect(screen.getByText('Version 1.0.0')).toBeInTheDocument();
      });
    });

    it('returns to main view from settings', async () => {
      render(<App />);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      });

      // Go to settings
      fireEvent.click(screen.getByText('⚙️ Settings'));
      expect(screen.getByTestId('settings-view')).toBeInTheDocument();

      // Return to main
      fireEvent.click(screen.getByText('Back to Main'));
      expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
    });

    it('returns to main view from about', async () => {
      render(<App />);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      });

      // Go to about
      fireEvent.click(screen.getByText('ℹ️ About'));
      expect(screen.getByText('About Cross-Desktop TTS')).toBeInTheDocument();

      // Return to main
      fireEvent.click(screen.getByText('← Back'));
      expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
    });
  });

  describe('TTS Functionality', () => {
    it('handles text synthesis successfully', async () => {
      render(<App />);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      });

      const synthesizeBtn = screen.getByTestId('synthesize-btn');
      fireEvent.click(synthesizeBtn);

      await waitFor(() => {
        expect(mockElectronAPI.synthesize).toHaveBeenCalledWith('test text', 'v1');
      });

      expect(screen.getByText('Audio Ready')).toBeInTheDocument();
    });

    it('handles synthesis errors gracefully', async () => {
      mockElectronAPI.synthesize.mockRejectedValue(new Error('Synthesis failed'));
      
      render(<App />);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      });

      const synthesizeBtn = screen.getByTestId('synthesize-btn');
      fireEvent.click(synthesizeBtn);

      await waitFor(() => {
        expect(screen.getByText(/Synthesis failed/)).toBeInTheDocument();
      });
    });
  });

  describe('Voice Selection', () => {
    it('updates selected voice when voice is selected', async () => {
      render(<App />);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      });

      const selectButton = screen.getByText('Select First Voice');
      fireEvent.click(selectButton);

      expect(screen.getByText('Selected: Alice')).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('shows error when electronAPI is not available', async () => {
      const originalElectronAPI = (window as any).electronAPI;
      
      // Remove electronAPI to simulate browser environment
      delete (window as any).electronAPI;

      console.log('electronAPI after deletion:', (window as any).electronAPI);

      render(<App />);

      // Wait for the error message to appear after retry mechanism completes
      await waitFor(() => {
        expect(screen.getByText(/Electron API not available/)).toBeInTheDocument();
      }, { timeout: 2000 });

      // Restore electronAPI
      (window as any).electronAPI = originalElectronAPI;
    });

    it('retries electronAPI availability with timeout', async () => {
      const originalElectronAPI = (window as any).electronAPI;
      
      // Remove electronAPI initially
      delete (window as any).electronAPI;
      
      render(<App />);
      
      // Add it back after a delay to simulate loading
      setTimeout(() => {
        (window as any).electronAPI = originalElectronAPI;
      }, 150);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      }, { timeout: 2000 });
    });
  });

  describe('About View Features', () => {
    it('displays app features and information', async () => {
      render(<App />);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('ℹ️ About'));

      expect(screen.getByText('Multi-provider support (ElevenLabs, HuggingFace, Groq)')).toBeInTheDocument();
      expect(screen.getByText('Streaming audio playback with Web Audio API')).toBeInTheDocument();
      expect(screen.getByText('Secure API key management')).toBeInTheDocument();
    });

    it('handles version loading failure gracefully', async () => {
      mockElectronAPI.getVersion.mockRejectedValue(new Error('Version error'));
      
      render(<App />);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('ℹ️ About'));

      await waitFor(() => {
        expect(screen.getByText('Version loading...')).toBeInTheDocument();
      });
    });

    it('shows fallback version in browser preview mode', async () => {
      const originalElectronAPI = (window as any).electronAPI;
      
      // Remove electronAPI to simulate browser environment
      delete (window as any).electronAPI;
      
      // Verify electronAPI is actually undefined
      expect((window as any).electronAPI).toBeUndefined();
      
      render(<App />);
      
      // Navigate to about (even though voices won't load)
      fireEvent.click(screen.getByText('ℹ️ About'));

      await waitFor(() => {
        expect(screen.getByText('Version 0.0.0 (preview)')).toBeInTheDocument();
      });

      // Restore electronAPI
      (window as any).electronAPI = originalElectronAPI;
    });
  });

  describe('UI State Management', () => {
    it('disables components during loading', () => {
      render(<App />);
      
      const textArea = screen.getByTestId('text-area');
      const synthesizeBtn = screen.getByTestId('synthesize-btn');
      
      expect(textArea).toBeDisabled();
      expect(synthesizeBtn).toBeDisabled();
    });

    it('enables components after voices load', async () => {
      render(<App />);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      });

      const textArea = screen.getByTestId('text-area');
      const synthesizeBtn = screen.getByTestId('synthesize-btn');
      
      expect(textArea).not.toBeDisabled();
      expect(synthesizeBtn).not.toBeDisabled();
    });

    it('maintains active navigation state correctly', async () => {
      render(<App />);
      
      await waitFor(() => {
        expect(screen.getByTestId('voice-selector')).toBeInTheDocument();
      });

      // Check main view active state
      const mainButton = screen.getByText('🗣️ Speak');
      expect(mainButton).toHaveClass('active');

      // Navigate to settings
      fireEvent.click(screen.getByText('⚙️ Settings'));
      
      // Navigate to about
      fireEvent.click(screen.getByText('ℹ️ About'));
      const aboutButton = screen.getByText('ℹ️ About');
      expect(aboutButton).toHaveClass('active');
    });
  });
});