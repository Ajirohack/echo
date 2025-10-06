/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, fireEvent, waitFor, screen, act } from '@testing-library/react';
import { AudioPlayer } from '../../../src/renderer/components/AudioPlayer';

// Mock play/pause on HTMLAudioElement with proper async behavior
const mockPlay = jest.fn().mockResolvedValue(undefined);
const mockPause = jest.fn();

Object.defineProperty(global.HTMLMediaElement.prototype, 'play', {
  configurable: true,
  value: mockPlay,
});
Object.defineProperty(global.HTMLMediaElement.prototype, 'pause', {
  configurable: true,
  value: mockPause,
});

// Mock URL.createObjectURL and revokeObjectURL
global.URL.createObjectURL = jest.fn(() => 'blob:mock-url');
global.URL.revokeObjectURL = jest.fn();

function makeBuffer(len = 8): ArrayBuffer {
  const arr = new Uint8Array(len);
  for (let i = 0; i < len; i++) arr[i] = i;
  return arr.buffer;
}

describe('AudioPlayer component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('plays and pauses audio', async () => {
    const onPlay = jest.fn();
    const onPause = jest.fn();

    const { getByText } = render(
      <AudioPlayer audioBuffer={makeBuffer()} onPlay={onPlay} onPause={onPause} />
    );

    const playBtn = getByText('▶️ Play');
    const pauseBtn = getByText('⏸️ Pause');

    // Initially cannot pause
    expect((pauseBtn as HTMLButtonElement).disabled).toBe(true);
    expect((playBtn as HTMLButtonElement).disabled).toBe(false);

    // Click play button
    fireEvent.click(playBtn);

    // Wait for the async play operation to complete
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    // Verify play was called and state updated
    expect(mockPlay).toHaveBeenCalled();
    expect(onPlay).toHaveBeenCalled();
    expect((pauseBtn as HTMLButtonElement).disabled).toBe(false);

    // Click pause button
    fireEvent.click(pauseBtn);

    // Verify pause was called and state updated
    expect(mockPause).toHaveBeenCalled();
    expect(onPause).toHaveBeenCalled();
    expect((pauseBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it('should handle audio ended event', () => {
    const onEnd = jest.fn();
    render(<AudioPlayer audioBuffer={makeBuffer()} onEnd={onEnd} />);

    // Get the audio element
    const audioElement = document.querySelector('audio');
    expect(audioElement).not.toBeNull();

    // Simulate audio ended event
    if (audioElement) {
      fireEvent(audioElement, new Event('ended'));
    }

    expect(onEnd).toHaveBeenCalled();
  });
});