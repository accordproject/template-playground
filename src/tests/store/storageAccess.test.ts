import { describe, it, expect, vi, afterEach } from 'vitest';

/** A store created from scratch, so its initial state reflects storage access now. */
const freshStore = async () => {
  vi.resetModules();
  return (await import('../../store/store')).default;
};

/** Makes every Web Storage operation throw, as a browser with site data blocked does. */
const denyStorage = () => {
  const denied = () => {
    throw new DOMException('Access denied', 'SecurityError');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(denied);
};

describe('useAppStore - Web Storage denied', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts from defaults instead of throwing during store creation', async () => {
    denyStorage();

    const store = await freshStore();
    const state = store.getState();

    expect(state.backgroundColor).toBe('#ffffff');
    expect(state.textColor).toBe('#121212');
    expect(state.showLineNumbers).toBe(true);
    expect(state.llmExecutionMode).toBe('disabled');
    expect(state.isDesignV2Enabled).toBe(true);
  }, 20000);

  it('keeps applying preferences when they cannot be persisted', async () => {
    const store = await freshStore();
    denyStorage();

    expect(() => store.getState().setShowLineNumbers(false)).not.toThrow();
    expect(store.getState().showLineNumbers).toBe(false);

    expect(() => store.getState().toggleDarkMode()).not.toThrow();
    expect(store.getState().backgroundColor).toBe('#121212');
  });
});
