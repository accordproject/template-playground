import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import {
  APP_RECONNECTED,
  APP_UPDATED,
  isChunkLoadError,
  loadFailureKind,
  offerReloadAfterUpdate,
  reloadKeepingWork,
  restoreRunKeptOverReload,
} from '../../utils/appUpdate';
import useAppStore, { type ChainStep, type LogicExecutionResult } from '../../store/store';
import { decompress } from '../../utils/compression/compression';

/*
 * After a deploy, a page opened before it can no longer load its lazily
 * imported modules. These helpers recognise that failure and reload into a
 * share link of the work, so the reload does not lose it.
 */

describe('isChunkLoadError', () => {
  it.each([
    ['Chromium', 'Failed to fetch dynamically imported module: https://playground.accordproject.org/assets/html2pdf-7faffc88.js'],
    ['Firefox', 'error loading dynamically imported module: https://playground.accordproject.org/assets/LearnNow-1d23ed58.js'],
    ['Safari', 'Importing a module script failed.'],
    ["Vite's preload helper", 'Unable to preload CSS for /assets/index-7958949c.css'],
  ])('recognises how %s reports a module that could not be fetched', (_browser, text) => {
    expect(isChunkLoadError(new TypeError(text))).toBe(true);
    expect(isChunkLoadError(text)).toBe(true);
  });

  it('recognises the failure inside a message that wraps it', () => {
    expect(isChunkLoadError(new Error('Could not render (Failed to fetch dynamically imported module: /assets/x.js)'))).toBe(true);
  });

  it.each([
    ['another error', new Error('Network request failed')],
    ['a render error', new Error('bad data')],
    ['nothing', undefined],
    ['a non-error value', { message: 'Failed to fetch dynamically imported module' }],
  ])('does not treat %s as one', (_what, error) => {
    expect(isChunkLoadError(error)).toBe(false);
  });
});

describe('loadFailureKind', () => {
  // Each test names its own file: the files that failed offline are remembered for the page's life.
  const failed = (file: string) =>
    new TypeError(`Failed to fetch dynamically imported module: https://playground.accordproject.org/assets/${file}`);
  const goOffline = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('says a deploy removed the file when the browser is online', () => {
    expect(loadFailureKind(failed('html2pdf-a1.js'))).toBe('updated');
  });

  it('says the browser is offline when it is, since the error reads the same', () => {
    goOffline();
    expect(loadFailureKind(failed('html2pdf-b2.js'))).toBe('offline');
  });

  it('leaves any other error to the caller', () => {
    goOffline();
    expect(loadFailureKind(new Error('bad data'))).toBeNull();
  });

  it('once back online, puts a file that failed offline down to the lost connection, however often it is retried', () => {
    const offline = goOffline();
    expect(loadFailureKind(failed('html2pdf-c3.js'))).toBe('offline');
    offline.mockReturnValue(true);
    // Chromium remembers the failed import, so trying again online fails the same way.
    expect(loadFailureKind(failed('html2pdf-c3.js'))).toBe('reconnected');
    expect(loadFailureKind(failed('html2pdf-c3.js'))).toBe('reconnected');
  });

  it('still puts another file down to a deploy after the page was once offline', () => {
    const offline = goOffline();
    expect(loadFailureKind(failed('html2pdf-d4.js'))).toBe('offline');
    offline.mockReturnValue(true);
    // Later, a deploy removes a file that never failed offline.
    expect(loadFailureKind(failed('jszip.min-d5.js'))).toBe('updated');
  });

  it("treats Safari's wording, which names no file, as a deploy once online", () => {
    const offline = goOffline();
    expect(loadFailureKind(new TypeError('Importing a module script failed.'))).toBe('offline');
    offline.mockReturnValue(true);
    expect(loadFailureKind(new TypeError('Importing a module script failed.'))).toBe('updated');
  });
});

/** jsdom cannot navigate, so stand in for location while a test reloads. */
const setLocation = (value: unknown) => Object.defineProperty(window, 'location', { configurable: true, writable: true, value });

describe('reloadKeepingWork', () => {
  const originalLocation = window.location;
  let reload: ReturnType<typeof vi.fn>;
  let replaceState: MockInstance;
  const { generateShareableLink } = useAppStore.getState();

  beforeEach(() => {
    reload = vi.fn();
    setLocation({ ...originalLocation, origin: originalLocation.origin, reload });
    replaceState = vi.spyOn(window.history, 'replaceState').mockReturnValue(undefined);
    useAppStore.setState({
      templateMarkdown: 'Hello {{name}}, edited.',
      modelCto: 'namespace hello@1.0.0',
      data: '{"name":"Ada"}',
      logicTs: 'export const compiled = 1;',
      editorLogicTs: 'export const edited = 2;',
    });
  });

  afterEach(() => {
    useAppStore.setState({ generateShareableLink });
    useAppStore.getState().resetExecution();
    replaceState.mockRestore();
    setLocation(originalLocation);
    sessionStorage.clear();
  });

  const linkedWork = () => {
    const url = String(replaceState.mock.calls[0][2]);
    return decompress(url.split('#data=')[1]);
  };

  it('puts the current sources, with the logic as edited, in the URL before reloading', () => {
    reloadKeepingWork();

    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(String(replaceState.mock.calls[0][2])).toMatch(/\/#data=/);
    expect(linkedWork()).toMatchObject({
      templateMarkdown: 'Hello {{name}}, edited.',
      modelCto: 'namespace hello@1.0.0',
      data: '{"name":"Ada"}',
      logicTs: 'export const edited = 2;',
    });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(replaceState.mock.invocationCallOrder[0]).toBeLessThan(reload.mock.invocationCallOrder[0]);
  });

  it('leaves out logic that was deleted in the editor', () => {
    useAppStore.setState({ editorLogicTs: '  ' });
    reloadKeepingWork();
    expect(linkedWork()).not.toHaveProperty('logicTs');
  });

  describe('the Simulate run, which a share link does not carry', () => {
    const step = (label: string, count: number): ChainStep => ({
      label,
      request: label === 'Init' ? null : { increment: 1 },
      priorState: null,
      result: null,
      state: { count },
      events: [],
      edited: false,
    });
    const chain = [step('Init', 0), step('Trigger 1', 1), step('Trigger 2', 2)];
    const history: LogicExecutionResult[] = [
      {
        id: 'run-1',
        method: 'init',
        request: {},
        response: null,
        stateBefore: null,
        stateAfter: { count: 0 },
        events: [],
        error: null,
        stage: 'run',
        durationMs: 3,
        executedAt: '2026-12-14T10:00:00.000Z',
      },
    ];
    const reloadedLink = () => String(replaceState.mock.calls[0][2]).split('#data=')[1];

    beforeEach(() => {
      useAppStore.getState().restoreExecutionChain(chain, 1);
      useAppStore.setState({ requestJson: '{"increment": 5}', executionHistory: history });
    });

    /** What loading the link on start does to the run (see loadImportedTemplate). */
    const loadTheLink = () => {
      useAppStore.getState().resetExecution();
      useAppStore.setState({ requestJson: '' });
    };

    it('comes back, with its runs and the request as typed, once the reload has loaded its link', () => {
      reloadKeepingWork();
      loadTheLink();
      restoreRunKeptOverReload(reloadedLink());

      const state = useAppStore.getState();
      expect(state.requestJson).toBe('{"increment": 5}');
      expect(state.executionChain).toEqual(chain);
      expect(state.executionHistory).toEqual(history);
      expect(state.selectedChainIndex).toBe(1);
      expect(state.isContractInitialized).toBe(true);
      expect(JSON.parse(state.executionState)).toEqual({ count: 1 });
      // Persisted again, as a page refresh expects.
      expect(JSON.parse(localStorage.getItem('contractRunnerChain') ?? '[]')).toEqual(chain);
    });

    it('is used once only', () => {
      reloadKeepingWork();
      const link = reloadedLink();
      restoreRunKeptOverReload(link);
      loadTheLink();
      restoreRunKeptOverReload(link);
      expect(useAppStore.getState().executionChain).toEqual([]);
      expect(useAppStore.getState().requestJson).toBe('');
    });

    it('is not applied to a different link', () => {
      reloadKeepingWork();
      loadTheLink();
      restoreRunKeptOverReload('some-other-shared-link');
      expect(useAppStore.getState().executionChain).toEqual([]);
      expect(useAppStore.getState().requestJson).toBe('');
    });
  });

  it('still reloads when the link cannot be made', () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    useAppStore.setState({
      generateShareableLink: () => {
        throw new Error('too big');
      },
    });

    reloadKeepingWork();

    expect(replaceState).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });
});

describe('offerReloadAfterUpdate', () => {
  it('asks in a dialog whose confirm button reloads keeping the work', () => {
    const confirm = vi.fn();
    offerReloadAfterUpdate({ confirm });
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: APP_UPDATED.title,
        content: APP_UPDATED.content,
        okText: APP_UPDATED.reload,
        cancelText: APP_UPDATED.later,
        onOk: reloadKeepingWork,
      })
    );
  });

  it('explains the reload as the lost connection for a file that failed offline', () => {
    const confirm = vi.fn();
    offerReloadAfterUpdate({ confirm }, 'reconnected');
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: APP_RECONNECTED.title, content: APP_RECONNECTED.content, okText: APP_UPDATED.reload, onOk: reloadKeepingWork })
    );
  });
});
