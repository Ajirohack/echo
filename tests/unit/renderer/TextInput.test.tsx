/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TextInput } from '../../../src/renderer/components/TextInput';

describe('TextInput component', () => {
  it('submits text via button click', async () => {
    const onSynthesize = jest.fn().mockResolvedValue(undefined);
    render(<TextInput onSynthesize={onSynthesize} />);

    const textarea = screen.getByPlaceholderText('Enter text to synthesize...') as HTMLTextAreaElement;
    const button = screen.getByRole('button', { name: /synthesize/i });

    fireEvent.change(textarea, { target: { value: 'Hello world' } });
    fireEvent.click(button);

    await waitFor(() => expect(onSynthesize).toHaveBeenCalledWith('Hello world'));
  });

  it('submits on Ctrl+Enter shortcut', async () => {
    const onSynthesize = jest.fn().mockResolvedValue(undefined);
    render(<TextInput onSynthesize={onSynthesize} />);

    const textarea = screen.getByPlaceholderText('Enter text to synthesize...') as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: 'Shortcut test' } });
    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });

    await waitFor(() => expect(onSynthesize).toHaveBeenCalledWith('Shortcut test'));
  });

  it('disables submit button when input is empty or whitespace only', () => {
    const onSynthesize = jest.fn().mockResolvedValue(undefined);
    render(<TextInput onSynthesize={onSynthesize} />);

    const textarea = screen.getByPlaceholderText('Enter text to synthesize...') as HTMLTextAreaElement;
    const button = screen.getByRole('button', { name: /synthesize/i }) as HTMLButtonElement;

    // Initially empty
    expect(button.disabled).toBe(true);

    // Whitespace should still disable
    fireEvent.change(textarea, { target: { value: '   ' } });
    expect(button.disabled).toBe(true);
  });

  it('disables textarea and shows Processing... while onSynthesize is pending', async () => {
    let resolvePromise: () => void;
    const onSynthesize = jest.fn().mockImplementation(
      () => new Promise<void>((res) => { resolvePromise = res; })
    );

    render(<TextInput onSynthesize={onSynthesize} />);

    const textarea = screen.getByPlaceholderText('Enter text to synthesize...') as HTMLTextAreaElement;
    const button = screen.getByRole('button', { name: /synthesize/i }) as HTMLButtonElement;

    fireEvent.change(textarea, { target: { value: 'Hello' } });
    expect(button.disabled).toBe(false);

    fireEvent.click(button);

    // During pending state
    await waitFor(() => expect(button).toHaveTextContent('Processing...'));
    expect(button.disabled).toBe(true);
    expect(textarea.disabled).toBe(true);

    // Resolve and verify it returns to idle state
    resolvePromise!();
    await waitFor(() => expect(button).toHaveTextContent('Synthesize'));
    expect(textarea.disabled).toBe(false);
  });

  it('honors disabled prop: textarea disabled and button disabled regardless of input', () => {
    const onSynthesize = jest.fn().mockResolvedValue(undefined);
    render(<TextInput onSynthesize={onSynthesize} disabled />);

    const textarea = screen.getByPlaceholderText('Enter text to synthesize...') as HTMLTextAreaElement;
    const button = screen.getByRole('button', { name: /synthesize/i }) as HTMLButtonElement;

    expect(textarea.disabled).toBe(true);
    expect(button.disabled).toBe(true);
  });

  it('exposes ARIA labels on textarea and live char count', () => {
    const onSynthesize = jest.fn().mockResolvedValue(undefined);
    render(<TextInput onSynthesize={onSynthesize} />);

    const textarea = screen.getByLabelText('Synthesis text input');
    expect(textarea).toBeInTheDocument();

    const counter = screen.getByText(/characters$/i);
    expect(counter).toBeInTheDocument();
  });

  it('shows error alert when onSynthesize rejects and clears on input change', async () => {
    const onSynthesize = jest.fn().mockRejectedValue(new Error('Boom'));
    render(<TextInput onSynthesize={onSynthesize} />);

    const textarea = screen.getByLabelText('Synthesis text input') as HTMLTextAreaElement;
    const button = screen.getByRole('button', { name: /synthesize/i });

    fireEvent.change(textarea, { target: { value: 'Will fail' } });
    fireEvent.click(button);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Boom');

    // Changing input should clear error
    fireEvent.change(textarea, { target: { value: 'typing clears' } });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});