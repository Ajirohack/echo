/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { VoiceSelector } from '../../../src/renderer/components/VoiceSelector';

const voices = [
  { id: 'v1', name: 'Alice', language: 'en', provider: 'elevenlabs' },
  { id: 'v2', name: 'Bob', language: 'de', provider: 'huggingface' },
  { id: 'v3', name: 'Carlos', language: 'es', provider: 'elevenlabs' },
] as any[];

describe('VoiceSelector component', () => {
  it('filters by search term and invokes onVoiceSelect for clicked result', async () => {
    const onVoiceSelect = jest.fn();
    render(<VoiceSelector voices={voices as any} onVoiceSelect={onVoiceSelect} />);

    const input = screen.getByPlaceholderText('Search voices...') as HTMLInputElement;

    fireEvent.change(input, { target: { value: 'es' } });

    const cards = document.querySelectorAll('.voice-card');
    expect(cards.length).toBe(1);

    fireEvent.click(cards[0] as HTMLElement);

    expect(onVoiceSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'v3' }));
  });

  it('shows all voices when search is empty', () => {
    const onVoiceSelect = jest.fn();
    render(<VoiceSelector voices={voices as any} onVoiceSelect={onVoiceSelect} />);

    const grid = screen.getByRole('region', { name: /available voices/i });
    const cards = grid.querySelectorAll('.voice-card');
    expect(cards.length).toBe(voices.length);
  });

  it('shows zero results for unmatched search and renders empty-state message', () => {
    const onVoiceSelect = jest.fn();
    render(<VoiceSelector voices={voices as any} onVoiceSelect={onVoiceSelect} />);

    const input = screen.getByPlaceholderText('Search voices...') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'zzzz-no-match' } });

    const grid = screen.getByRole('region', { name: /available voices/i });
    const cards = grid.querySelectorAll('.voice-card');
    expect(cards.length).toBe(0);

    // Empty state message is visible and politely announced
    expect(screen.getByRole('status')).toHaveTextContent('No voices found');
  });

  it('includes accessible labels for search input and voice cards', () => {
    const onVoiceSelect = jest.fn();
    render(<VoiceSelector voices={voices as any} onVoiceSelect={onVoiceSelect} />);

    expect(screen.getByLabelText('Voice search')).toBeInTheDocument();

    const anyCard = document.querySelector('.voice-card') as HTMLElement;
    expect(anyCard).toHaveAttribute('role', 'button');
    expect(anyCard.getAttribute('aria-label') || '').toMatch(/select voice/i);
  });
});