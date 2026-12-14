import { describe, it, expect, vi } from 'vitest';
import type * as monaco from 'monaco-editor';
import { registerAutocompletion } from '../../ai-assistant/autocompletion';

const createMonacoStub = () => {
  const disposeSpies: Array<() => void> = [];
  const registerInlineCompletionsProvider = vi.fn(() => {
    const dispose = vi.fn<[], void>();
    disposeSpies.push(dispose);
    return { dispose };
  });
  return {
    monacoStub: {
      languages: { registerInlineCompletionsProvider },
    } as unknown as typeof monaco,
    registerInlineCompletionsProvider,
    disposeSpies,
  };
};

describe('registerAutocompletion', () => {
  it('registers once and disposes the underlying provider on dispose()', () => {
    const { monacoStub, registerInlineCompletionsProvider, disposeSpies } = createMonacoStub();

    const handle = registerAutocompletion('json', monacoStub);
    expect(handle).not.toBeNull();
    expect(registerInlineCompletionsProvider).toHaveBeenCalledTimes(1);
    expect(disposeSpies[0]).not.toHaveBeenCalled();

    handle!.dispose();
    expect(disposeSpies[0]).toHaveBeenCalledTimes(1);
  });

  it('ref-counts concurrent registrations for the same language and disposes only when the last unmounts', () => {
    const { monacoStub, registerInlineCompletionsProvider, disposeSpies } = createMonacoStub();

    const first = registerAutocompletion('json', monacoStub);
    const second = registerAutocompletion('json', monacoStub);

    // Only one global provider registered for both concurrent editors
    expect(registerInlineCompletionsProvider).toHaveBeenCalledTimes(1);

    // Disposing the first handle twice is idempotent and keeps the provider alive for the second
    first!.dispose();
    first!.dispose();
    expect(disposeSpies[0]).not.toHaveBeenCalled();

    // Disposing the last active handle disposes the underlying Monaco provider
    second!.dispose();
    expect(disposeSpies[0]).toHaveBeenCalledTimes(1);

    // Re-mounting after full disposal registers a fresh provider
    const third = registerAutocompletion('json', monacoStub);
    expect(registerInlineCompletionsProvider).toHaveBeenCalledTimes(2);
    third!.dispose();
    expect(disposeSpies[1]).toHaveBeenCalledTimes(1);
  });

  it('tracks different languages independently on the same monaco instance', () => {
    const { monacoStub, registerInlineCompletionsProvider, disposeSpies } = createMonacoStub();

    const jsonHandle = registerAutocompletion('json', monacoStub);
    const mdHandle = registerAutocompletion('markdown', monacoStub);

    expect(registerInlineCompletionsProvider).toHaveBeenCalledTimes(2);

    jsonHandle!.dispose();
    expect(disposeSpies[0]).toHaveBeenCalledTimes(1);
    expect(disposeSpies[1]).not.toHaveBeenCalled();

    mdHandle!.dispose();
    expect(disposeSpies[1]).toHaveBeenCalledTimes(1);
  });
});

