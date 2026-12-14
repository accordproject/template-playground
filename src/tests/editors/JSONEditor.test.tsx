import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import JSONEditor from '../../editors/JSONEditor';
import { registerAutocompletion } from '../../ai-assistant/autocompletion';

const monacoStub = vi.hoisted(() => ({ editor: { defineTheme: vi.fn() } }));

vi.mock('../../ai-assistant/autocompletion', () => ({ registerAutocompletion: vi.fn() }));
// Monaco stands in as a component that runs beforeMount, as the real one does on each mount.
vi.mock('@monaco-editor/react', () => ({
  Editor: ({ beforeMount }: { beforeMount?: (m: unknown) => void }) => {
    beforeMount?.(monacoStub);
    return <div data-testid="monaco" />;
  },
}));

describe('JSONEditor', () => {
  beforeEach(() => {
    vi.mocked(registerAutocompletion).mockClear();
  });

  it('registers inline completions for an editable editor and disposes on unmount', async () => {
    const dispose = vi.fn();
    vi.mocked(registerAutocompletion).mockReturnValue({ dispose });
    const { findByTestId, unmount } = render(<JSONEditor id="request" value="{}" />);
    await findByTestId('monaco');
    expect(registerAutocompletion).toHaveBeenCalledWith('json', monacoStub);
    expect(dispose).not.toHaveBeenCalled();
    unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('registers none for read-only panes, however often they remount', async () => {
    for (let run = 0; run < 3; run++) {
      const { findByTestId, unmount } = render(<JSONEditor id={`simulate-response-${run}`} value="{}" readOnly />);
      await findByTestId('monaco');
      unmount();
    }
    await waitFor(() => expect(registerAutocompletion).not.toHaveBeenCalled());
  });

  it('re-registers and disposes inline completions when readOnly toggles on the same instance', async () => {
    const firstDispose = vi.fn();
    const secondDispose = vi.fn();
    vi.mocked(registerAutocompletion)
      .mockReturnValueOnce({ dispose: firstDispose })
      .mockReturnValueOnce({ dispose: secondDispose });

    const { findByTestId, rerender, unmount } = render(<JSONEditor id="chain-state" value="{}" readOnly />);
    await findByTestId('monaco');
    expect(registerAutocompletion).not.toHaveBeenCalled();

    // Toggle to editable: registers without needing a remount
    rerender(<JSONEditor id="chain-state" value="{}" readOnly={false} />);
    expect(registerAutocompletion).toHaveBeenCalledTimes(1);
    expect(registerAutocompletion).toHaveBeenCalledWith('json', monacoStub);

    // Toggle back to read-only: disposes the active registration
    rerender(<JSONEditor id="chain-state" value="{}" readOnly />);
    expect(firstDispose).toHaveBeenCalledTimes(1);

    // Toggle editable again, then unmount: re-registers and disposes on unmount
    rerender(<JSONEditor id="chain-state" value="{}" readOnly={false} />);
    expect(registerAutocompletion).toHaveBeenCalledTimes(2);
    unmount();
    expect(secondDispose).toHaveBeenCalledTimes(1);
  });
});
