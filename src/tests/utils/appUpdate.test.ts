import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import { APP_UPDATED, isChunkLoadError, offerReloadAfterUpdate, reloadKeepingWork } from '../../utils/appUpdate';
import useAppStore from '../../store/store';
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
    replaceState.mockRestore();
    setLocation(originalLocation);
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
});
