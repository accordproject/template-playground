import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('useAppStore - legacy Design V2 storage cleanup', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
  });

  it('removes legacy isDesignV2Enabled and designV2NoticeSeen keys on store initialization', async () => {
    localStorage.setItem('isDesignV2Enabled', 'false');
    localStorage.setItem('designV2NoticeSeen', 'true');

    await import('../../store/store');

    expect(localStorage.getItem('isDesignV2Enabled')).toBeNull();
    expect(localStorage.getItem('designV2NoticeSeen')).toBeNull();
  });
});
