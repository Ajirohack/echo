import React, { useState, useEffect } from 'react';
import { logger } from '../utils/logger';
import type { AppSettings } from '@/main/types/app';
import type { VoiceMeta } from '@/main/providers/providerInterface';

interface SettingsProps {
  onBack: () => void;
  onAbout?: () => void;
}

export const Settings: React.FC<SettingsProps> = ({ onBack, onAbout }) => {
  const hasElectron = typeof window !== 'undefined' && typeof window.electronAPI !== 'undefined';

  const defaultSettings: AppSettings = {
    providers: {
      elevenlabs: { present: false, defaultVoice: '21m00Tcm4TlvDq8ikWAM' },
      huggingface: { present: false, defaultModel: 'microsoft/speecht5_tts' },
      groq: { present: false },
    },
    audio: {
      defaultVoice: '21m00Tcm4TlvDq8ikWAM',
      playbackRate: 1.0,
      volume: 0.8,
    },
    ui: {
      theme: 'system',
      language: 'en',
      highContrast: false,
      paperTexture: false,
    },
    privacy: {
      telemetry: false,
      cacheAudio: true,
      localModel: false,
    },
  };

  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [keyPresent, setKeyPresent] = useState<{ present: boolean }>({ present: false });
  const [validation, setValidation] = useState<{ valid: boolean; message?: string } | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [voices, setVoices] = useState<VoiceMeta[]>([]);

  useEffect(() => {
    // Load settings from electron store or localStorage
    loadSettings();
    loadVoices();
  }, []);

  const loadSettings = async () => {
    try {
      if (hasElectron && window.electronAPI) {
        const s = await window.electronAPI.getSettings();
        setSettings(s);
        const stored = await window.electronAPI.getApiKey('elevenlabs');
        if (stored) setKeyPresent({ present: stored.present });
      } else {
        const raw = localStorage.getItem('tts-settings');
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as AppSettings;
            setSettings(parsed);
          } catch {
            setSettings(defaultSettings);
          }
        } else {
          setSettings(defaultSettings);
        }
      }
    } catch (error) {
      logger.error('Failed to load settings:', error);
      setSettings(defaultSettings);
    }
  };

  const loadVoices = async () => {
    try {
      if (hasElectron && window.electronAPI) {
        const v = await window.electronAPI.getVoices();
        setVoices(v);
      } else {
        const raw = localStorage.getItem('tts-voices');
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as VoiceMeta[];
            setVoices(parsed);
            return;
          } catch (e) {
            logger.warn('Failed to parse local voices from storage');
          }
        }
        const sample: VoiceMeta[] = [
          { id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel', language: 'en', provider: 'elevenlabs' },
          { id: 'hf-en-v1', name: 'HF English', language: 'en', provider: 'huggingface' },
        ];
        setVoices(sample);
      }
    } catch (error) {
      logger.error('Failed to load voices:', error);
    }
  };

  const saveSettings = async () => {
    try {
      if (settings) {
        if (hasElectron && window.electronAPI) {
          await window.electronAPI.setSettings(settings);
        } else {
          localStorage.setItem('tts-settings', JSON.stringify(settings));
        }
      }
      // Save API key to secure storage via preload; do not set it into renderer state
      if (apiKeyInput) {
        if (hasElectron && window.electronAPI) {
          await window.electronAPI.storeApiKey('elevenlabs', apiKeyInput);
          const stored = await window.electronAPI.getApiKey('elevenlabs');
          if (stored) setKeyPresent({ present: stored.present });
        } else {
          // No secure store in browser; just mark present locally
          setKeyPresent({ present: true });
        }
        setApiKeyInput('');
      }
    } catch (error) {
      logger.error('Failed to save settings:', error);
    }
  };

  const validateKey = async () => {
    if (!apiKeyInput) return;
    setIsValidating(true);
    setValidation(null);
    try {
      if (hasElectron && window.electronAPI) {
        const res = await window.electronAPI.validateApiKey('elevenlabs', apiKeyInput);
        setValidation(res);
      } else {
        setValidation({ valid: false, message: 'Validation not available in browser preview' });
      }
    } catch (err) {
      setValidation({ valid: false, message: (err as Error).message });
    } finally {
      setIsValidating(false);
    }
  };

  const updateProvider = (
    provider: 'elevenlabs' | 'huggingface',
    field: 'defaultVoice' | 'defaultModel',
    value: string
  ) => {
    setSettings((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        providers: {
          ...prev.providers,
          [provider]: {
            ...prev.providers[provider],
            [field]: value,
          },
        },
      };
    });
  };

  const updateAudio = (
    field: 'defaultVoice' | 'playbackRate' | 'volume',
    value: string | number
  ) => {
    setSettings((prev) =>
      prev
        ? {
            ...prev,
            audio: {
              ...prev.audio,
              [field]: value,
            },
          }
        : prev
    );
  };

  const updateUI = (field: 'theme' | 'language', value: string) => {
    setSettings((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        ui: {
          ...prev.ui,
          [field]: value as AppSettings['ui'][typeof field],
        },
      };
    });
  };

  const updateUIFlag = (field: 'highContrast' | 'paperTexture', value: boolean) => {
    setSettings((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        ui: {
          ...prev.ui,
          [field]: value,
        },
      };
      try {
        // Notify app shell to update immediately without reload
        window.dispatchEvent(
          new CustomEvent('ui-flags-changed', {
            detail: { highContrast: next.ui.highContrast, paperTexture: next.ui.paperTexture },
          })
        );
      } catch (error) {
        logger.warn('Failed to dispatch UI flags change event:', error);
      }
      return next;
    });
  };

  return (
    <div className="settings-view">
      <div className="sidebar">
        <div className="sidebar-header">
          <h2>Cross-Desktop TTS</h2>
        </div>
        <nav className="sidebar-nav">
          <button onClick={onBack}>🗣️ Speak</button>
          <button className="active">⚙️ Settings</button>
          <button onClick={onAbout || (() => window.location.reload())}>ℹ️ About</button>
        </nav>
      </div>

      <div className="main-content">
        <div className="content-header">
          <h1>Settings</h1>
          <button onClick={onBack} className="back-btn">
            ← Back
          </button>
        </div>

        <div className="settings-content">
          <div className="settings-section">
            <h3>API Configuration</h3>
            <div className="form-group">
              <label htmlFor="apiKey">ElevenLabs API Key</label>
              <input
                type="password"
                id="apiKey"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="Enter your ElevenLabs API key"
              />
              <div className="api-actions">
                <button
                  onClick={validateKey}
                  disabled={isValidating || !apiKeyInput}
                  className="secondary-btn"
                >
                  {isValidating ? 'Validating...' : 'Validate'}
                </button>
                <button onClick={saveSettings} className="primary-btn" disabled={!apiKeyInput}>
                  Save Key
                </button>
              </div>

              {validation && (
                <div className={`validation ${validation.valid ? 'success' : 'error'}`}>
                  {validation.valid ? '✓ Valid key' : `✗ ${validation.message || 'Invalid key'}`}
                </div>
              )}

              {keyPresent.present && <div className="key-hint">Stored key configured</div>}
              <small>
                Get your API key from{' '}
                <a href="https://elevenlabs.io" target="_blank" rel="noopener noreferrer">
                  ElevenLabs
                </a>
              </small>
            </div>
          </div>

          <div className="settings-section">
            <h3>Audio Defaults</h3>
            {settings && (
              <>
                <div className="form-group">
                  <label htmlFor="audioDefaultVoice">Default Voice</label>
                  <input
                    id="audioDefaultVoice"
                    type="text"
                    value={settings.audio.defaultVoice}
                    onChange={(e) => updateAudio('defaultVoice', e.target.value)}
                    placeholder="Voice ID (e.g., ElevenLabs voiceId)"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="audioDefaultVoiceSelect">Default Voice (Select)</label>
                  <select
                    id="audioDefaultVoiceSelect"
                    value={settings.audio.defaultVoice}
                    onChange={(e) => updateAudio('defaultVoice', e.target.value)}
                  >
                    <option value="">— Select a voice —</option>
                    {voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.language}) • {v.provider}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="playbackRate">Playback Rate</label>
                  <input
                    id="playbackRate"
                    type="number"
                    step="0.1"
                    min="0.5"
                    max="2.0"
                    value={settings.audio.playbackRate}
                    onChange={(e) => updateAudio('playbackRate', parseFloat(e.target.value))}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="volume">Volume</label>
                  <input
                    id="volume"
                    type="number"
                    step="0.1"
                    min="0"
                    max="1"
                    value={settings.audio.volume}
                    onChange={(e) => updateAudio('volume', parseFloat(e.target.value))}
                  />
                </div>
              </>
            )}
          </div>

          <div className="settings-section">
            <h3>Provider Defaults</h3>
            {settings && (
              <>
                <div className="form-group">
                  <label htmlFor="elDefaultVoice">ElevenLabs Default Voice</label>
                  <input
                    id="elDefaultVoice"
                    type="text"
                    value={settings.providers.elevenlabs.defaultVoice}
                    onChange={(e) => updateProvider('elevenlabs', 'defaultVoice', e.target.value)}
                    placeholder="ElevenLabs default voiceId"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="elDefaultVoiceSelect">ElevenLabs Default Voice (Select)</label>
                  <select
                    id="elDefaultVoiceSelect"
                    value={settings.providers.elevenlabs.defaultVoice}
                    onChange={(e) => updateProvider('elevenlabs', 'defaultVoice', e.target.value)}
                  >
                    <option value="">— Select ElevenLabs voice —</option>
                    {voices
                      .filter((v) => v.provider.toLowerCase().includes('eleven'))
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.language})
                        </option>
                      ))}
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="hfDefaultModel">HuggingFace Default Model</label>
                  <input
                    id="hfDefaultModel"
                    type="text"
                    value={settings.providers.huggingface.defaultModel}
                    onChange={(e) => updateProvider('huggingface', 'defaultModel', e.target.value)}
                    placeholder="e.g., microsoft/speecht5_tts"
                  />
                </div>
              </>
            )}
          </div>

          <div className="settings-section">
            <h3>Preferences</h3>
            <div className="form-group">
              <label className="checkbox-label">
                <input type="checkbox" checked={true} onChange={(e) => void e} />
                Auto-save text input
              </label>
            </div>

            <div className="form-group">
              <label htmlFor="theme">Theme</label>
              <select
                id="theme"
                value={settings?.ui.theme || 'system'}
                onChange={(e) => updateUI('theme', e.target.value)}
              >
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="system">System</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="language">Language</label>
              <select
                id="language"
                value={settings?.ui.language || 'en'}
                onChange={(e) => updateUI('language', e.target.value)}
              >
                <option value="en">English</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="de">German</option>
              </select>
            </div>

            <div className="form-group">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={Boolean(settings?.ui.highContrast)}
                  onChange={(e) => updateUIFlag('highContrast', e.target.checked)}
                />
                High contrast mode
              </label>
            </div>

            <div className="form-group">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={Boolean(settings?.ui.paperTexture)}
                  onChange={(e) => updateUIFlag('paperTexture', e.target.checked)}
                />
                Apply paper texture overlay
              </label>
            </div>
          </div>

          <div className="settings-actions">
            <button onClick={saveSettings} className="primary-btn" disabled={!settings}>
              Save Settings
            </button>
            <button onClick={loadSettings} className="secondary-btn">
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
