import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render } from '@testing-library/react';
import type * as Monaco from 'monaco-editor';
import ConcertoEditor from '../../editors/ConcertoEditor';

const holder = vi.hoisted(() => ({ monaco: undefined as unknown }));

vi.mock('../../ai-assistant/autocompletion', () => ({ registerAutocompletion: vi.fn() }));
// Runs beforeMount with the real Monaco, so the tests check how it reads the language definition.
vi.mock('@monaco-editor/react', () => ({
  useMonaco: () => null,
  Editor: ({ beforeMount }: { beforeMount?: (m: unknown) => void }) => {
    beforeMount?.(holder.monaco);
    return <div data-testid="monaco" />;
  },
}));

describe('Concerto language in the model editor', () => {
  let monaco: typeof Monaco;

  /** The non-blank tokens of each line, as [text, type]. */
  const tokenize = (source: string): [string, string][][] => {
    const lines = source.split('\n');
    return monaco.editor.tokenize(source, 'concerto').map((tokens, i) =>
      tokens
        .map((token, j): [string, string] => [
          lines[i].slice(token.offset, tokens[j + 1]?.offset),
          token.type.replace(/\.concerto$/, ''),
        ])
        .filter(([, type]) => type !== 'white'),
    );
  };

  beforeAll(async () => {
    monaco = await vi.importActual<typeof Monaco>('monaco-editor');
    holder.monaco = monaco;
    vi.spyOn(monaco.languages, 'setLanguageConfiguration');
    const { findByTestId } = render(<ConcertoEditor value="" />);
    await findByTestId('monaco');
  }, 30_000); // loading the real Monaco is slow on a busy machine

  it('tells Monaco the comment markers, which Ctrl+/ needs', () => {
    expect(monaco.languages.setLanguageConfiguration).toHaveBeenCalledWith(
      'concerto',
      expect.objectContaining({ comments: { lineComment: '//', blockComment: ['/*', '*/'] } }),
    );
  });

  it('highlights a block comment as a comment on every line', () => {
    const [first, second, third] = tokenize('/** The "main contact.\n * concept String **/\nconcept Party {}');

    expect(first).toEqual([['/** The "main contact.', 'comment']]);
    expect(second).toEqual([[' * concept String **/', 'comment']]);
    expect(third[0]).toEqual(['concept', 'keyword']);
  });

  it('goes back to code after a block comment on the same line', () => {
    expect(tokenize('/**/ concept')[0]).toEqual([['/**/', 'comment'], ['concept', 'keyword']]);
  });

  it('still highlights line comments', () => {
    expect(tokenize('o String name // the "name')[0].at(-1)).toEqual(['// the "name', 'comment']);
  });

  it('does not take the // of an import URL for a comment', () => {
    const [line] = tokenize('import a.b from https://models.example.org/x.cto // why');

    expect(line).toContainEqual(['https://models.example.org/x.cto', 'string.link']);
    expect(line.at(-1)).toEqual(['// why', 'comment']);
  });
});