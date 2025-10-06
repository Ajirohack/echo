import React, { useEffect, useMemo, useState } from 'react';
import { Play, Square, Download, Settings, Volume2, Mic } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@catalyst/design-system';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './components/ui/select';
import { Textarea } from './components/ui/textarea';
import { ThemeSwitcher, Logo } from '@catalyst/design-system';
import './styles/globals.css';
import type { VoiceMeta } from '@/main/providers/providerInterface';
import { useAudioPlayback } from './hooks/useAudioPlayback';

const hasElectron = typeof window !== 'undefined' && (window as any).electronAPI;

function App() {
  const [text, setText] = useState('');
  const [voices, setVoices] = useState<VoiceMeta[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [language, setLanguage] = useState<string>('en');

  const {
    audioService,
    isPlaying,
    isPaused,
    bufferLevel,
    initializeAudioService,
    playAudio,
    pauseAudio,
    stopAudio,
    setVolume,
    addAudioChunk,
    resetAudio,
  } = useAudioPlayback();

  useEffect(() => {
    if (hasElectron) {
      (window as any).electronAPI.getVoices().then((list: VoiceMeta[]) => {
        setVoices(list || []);
      });
    }
    initializeAudioService({
      bufferSize: 4096,
      minBufferThreshold: 0.5,
      maxBufferSize: 1024 * 1024 * 10,
      sampleRate: 44100,
      channels: 2,
      enableErrorRecovery: true,
      retryAttempts: 3,
      retryDelay: 1000,
    } as any);
  }, [initializeAudioService]);

  useEffect(() => {
    if (!hasElectron) return;
    const onChunk = (data: Uint8Array) => {
      addAudioChunk({ data, sequenceId: Date.now(), timestamp: Date.now() });
    };
    const onEnd = () => {
      setStreaming(false);
    };
    const onError = (message: string) => {
      console.error('Stream error:', message);
      setStreaming(false);
    };
    (window as any).electronAPI.onStreamChunk(onChunk);
    (window as any).electronAPI.onStreamEnd(onEnd);
    (window as any).electronAPI.onStreamError(onError);
    return () => {
      // no off() helpers in preload for basic events yet
    };
  }, [addAudioChunk]);

  const selectedVoice = useMemo(
    () => voices.find((v) => v.id === selectedVoiceId),
    [voices, selectedVoiceId]
  );

  const startStreaming = async () => {
    if (!text.trim()) return;
    setIsLoading(true);
    try {
      if (hasElectron) {
        await (window as any).electronAPI.startStream({
          text,
          voiceId: selectedVoiceId || undefined,
          language,
        });
        setStreaming(true);
        playAudio();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const stopStreaming = () => {
    stopAudio();
    setStreaming(false);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <aside className="fixed left-0 top-0 h-full w-60 border-r bg-sidebar text-sidebar-foreground">
        <div className="p-4 flex items-center gap-2 border-b">
          <Logo className="h-6 w-6" />
          <span className="font-semibold">Echo</span>
        </div>
        <nav className="p-4 space-y-2">
          <Button variant="ghost" className="w-full justify-start">
            Streaming
          </Button>
          <Button variant="ghost" className="w-full justify-start">
            History
          </Button>
          <Button variant="ghost" className="w-full justify-start">
            Settings
          </Button>
        </nav>
        <div className="absolute bottom-4 left-4">
          <ThemeSwitcher />
        </div>
      </aside>

      <main className="ml-60 p-6">
        <header className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Volume2 className="h-6 w-6 text-primary" />
            <h1 className="text-xl font-bold">Streaming TTS</h1>
          </div>
          <Button variant="ghost" size="icon">
            <Settings className="h-5 w-5" />
          </Button>
        </header>

        <div className="grid gap-6 max-w-4xl">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mic className="h-5 w-5" />
                <span>Text to Speech</span>
              </CardTitle>
              <CardDescription>Enter text to stream as audio</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                placeholder="Type your text here..."
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="min-h-[120px] resize-none"
              />
              <div className="flex justify-between items-center text-sm text-muted-foreground">
                <span>{text.length} characters</span>
                <span>Max: 5000 characters</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Voice & Language</CardTitle>
              <CardDescription>Choose your voice and target language</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Select value={selectedVoiceId} onValueChange={setSelectedVoiceId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a voice" />
                  </SelectTrigger>
                  <SelectContent>
                    {voices.map((voice) => (
                      <SelectItem key={voice.id} value={voice.id}>
                        <div className="flex items-center justify-between w-full">
                          <span>{voice.name}</span>
                          <span className="text-xs text-muted-foreground ml-2">
                            {voice.language || 'Unknown'}
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Select value={language} onValueChange={setLanguage}>
                  <SelectTrigger>
                    <SelectValue placeholder="Target language" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="es">Spanish</SelectItem>
                    <SelectItem value="fr">French</SelectItem>
                    <SelectItem value="de">German</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-center gap-4">
                <Button
                  onClick={startStreaming}
                  disabled={!text.trim() || isLoading || streaming}
                  className="px-8"
                >
                  {isLoading ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current mr-2" />
                      Starting...
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 mr-2" />
                      Start Stream
                    </>
                  )}
                </Button>
                {streaming && (
                  <Button variant="outline" onClick={stopStreaming}>
                    <Square className="h-4 w-4 mr-2" />
                    Stop
                  </Button>
                )}
                <Button variant="outline" disabled={!isPlaying}>
                  <Download className="h-4 w-4 mr-2" />
                  Download
                </Button>
              </div>

              {isPlaying && (
                <div className="mt-4">
                  <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                    <div className="animate-pulse h-2 w-2 bg-green-500 rounded-full" />
                    <span>Playing audio...</span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Quick Stats</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="text-center">
                  <div className="text-2xl font-bold text-primary">{voices.length}</div>
                  <div className="text-sm text-muted-foreground">Available Voices</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-primary">{text.length}</div>
                  <div className="text-sm text-muted-foreground">Characters</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-primary">{selectedVoice ? '1' : '0'}</div>
                  <div className="text-sm text-muted-foreground">Voice Selected</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-primary">
                    {streaming ? 'Streaming' : 'Idle'}
                  </div>
                  <div className="text-sm text-muted-foreground">Status</div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}

export default App;
