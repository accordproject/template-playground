import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import JSONEditor from '../../editors/JSONEditor';

const monacoStub = vi.hoisted(() => ({ editor: { defineTheme: vi.fn() } }));
const beforeMountCalls = vi.hoisted(() => [] as unknown[]);

vi.mock('@monaco-editor/react', () => ({
  Editor: ({ beforeMount, path }: { beforeMount?: (m: unknown) => void; path?: string }) => {
    beforeMountCalls.push(path);
    beforeMount?.(monacoStub);
    return <div data-testid="monaco" />;
  },
}));

describe('JSONEditor', () => {
  beforeEach(() => {
    beforeMountCalls.length = 0;
    monacoStub.editor.defineTheme.mockClear();
  });

  it('mounts an editable editor with its model path', async () => {
    const { findByTestId } = render(<JSONEditor id="request" value="{}" />);
    await findByTestId('monaco');
    expect(beforeMountCalls).toEqual(['request.json']);
  });

  it('mounts read-only panes cleanly across remounts', async () => {
    for (let run = 0; run < 3; run++) {
      const { findByTestId, unmount } = render(<JSONEditor id={`simulate-response-${run}`} value="{}" readOnly />);
      await findByTestId('monaco');
      unmount();
    }
    expect(beforeMountCalls).toEqual([
      'simulate-response-0.json',
      'simulate-response-1.json',
      'simulate-response-2.json',
    ]);
  });
});
