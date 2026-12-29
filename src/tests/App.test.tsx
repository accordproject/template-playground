import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import App from '../App';

/**
 * Covers the rollout boundary in App.tsx: the "/" route renders the Design v2
 * shell when the flag is on and the legacy layout when it is off, while
 * "/learn" is unaffected by the flag.
 */

// Stable mocks: App's init effect depends on these identities, so they must
// not be recreated on every render.
const state = vi.hoisted(() => ({
  isDesignV2Enabled: false,
  sampleName: 'Consulting Agreement',
  init: vi.fn().mockResolvedValue(undefined),
  loadFromLink: vi.fn().mockResolvedValue(undefined),
  selectTemplate: vi.fn(),
}));

vi.mock('../store/store', () => {
  const useAppStoreMock = vi.fn((selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      init: state.init,
      loadFromLink: state.loadFromLink,
      backgroundColor: '#ffffff',
      textColor: '#121212',
      isDesignV2Enabled: state.isDesignV2Enabled,
    })
  );
  return {
    SHARED_TEMPLATE_NAME: 'Shared template',
    default: Object.assign(useAppStoreMock, {
      getState: () => ({
        sampleName: state.sampleName,
      }),
    }),
  };
});

vi.mock('../store/designV2Store', () => ({
  default: vi.fn((selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      selectTemplate: state.selectTemplate,
    })
  ),
}));

vi.mock('../components/Tour', () => ({ default: { start: vi.fn().mockResolvedValue(undefined) } }));
vi.mock('../components/Navbar', () => ({ default: () => <nav data-testid="legacy-navbar" /> }));
vi.mock('../components/PlaygroundSidebar', () => ({ default: () => <aside data-testid="legacy-sidebar" /> }));
vi.mock('../components/Content', () => ({ default: () => <div data-testid="learn-content" /> }));
vi.mock('../pages/MainContainer', () => ({ default: () => <div data-testid="legacy-main" /> }));
vi.mock('../pages/LearnNow', () => ({ default: () => <div data-testid="learn-page" /> }));
vi.mock('../components/designV2/DesignV2Layout', () => ({ default: () => <div data-testid="design-v2-shell" /> }));

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );

describe('App - Design v2 feature flag routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.location.hash = '';
    localStorage.setItem('hasVisited', 'true');
    state.isDesignV2Enabled = false;
  });

  it('renders the legacy layout on "/" when the flag is off', async () => {
    renderAt('/');

    expect(await screen.findByTestId('legacy-main')).toBeInTheDocument();
    expect(screen.getByTestId('legacy-navbar')).toBeInTheDocument();
    expect(screen.getByTestId('legacy-sidebar')).toBeInTheDocument();
    expect(screen.queryByTestId('design-v2-shell')).not.toBeInTheDocument();
  });

  it('renders the Design v2 shell on "/" and hides the legacy navbar when the flag is on', async () => {
    state.isDesignV2Enabled = true;
    renderAt('/');

    expect(await screen.findByTestId('design-v2-shell')).toBeInTheDocument();
    expect(screen.queryByTestId('legacy-navbar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('legacy-sidebar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('legacy-main')).not.toBeInTheDocument();
  });

  it('leaves "/learn" unchanged when the flag is on', async () => {
    state.isDesignV2Enabled = true;
    renderAt('/learn');

    expect(await screen.findByTestId('learn-page')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('legacy-navbar')).toBeInTheDocument());
    expect(screen.queryByTestId('design-v2-shell')).not.toBeInTheDocument();
  });
});

describe('App - share link hashchange handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.location.hash = '';
    localStorage.setItem('hasVisited', 'true');
    state.isDesignV2Enabled = false;
    state.sampleName = 'Consulting Agreement';
    state.loadFromLink.mockResolvedValue(undefined);
  });

  it('loads a shared template and updates selectedTemplate when hashchange fires with #data=', async () => {
    state.loadFromLink.mockImplementation(() => {
      state.sampleName = 'Shared template';
      return Promise.resolve();
    });
    renderAt('/');
    await screen.findByTestId('legacy-main');

    window.location.hash = '#data=compressed-payload';
    window.dispatchEvent(new HashChangeEvent('hashchange'));

    await waitFor(() => {
      expect(state.loadFromLink).toHaveBeenCalledWith('compressed-payload');
      expect(state.selectTemplate).toHaveBeenCalledWith('Shared template');
    });
  });

  it('does not update selectedTemplate if loadFromLink keeps the existing template', async () => {
    renderAt('/');
    await screen.findByTestId('legacy-main');

    window.location.hash = '#data=broken-payload';
    window.dispatchEvent(new HashChangeEvent('hashchange'));

    await waitFor(() => {
      expect(state.loadFromLink).toHaveBeenCalledWith('broken-payload');
    });
    expect(state.selectTemplate).not.toHaveBeenCalled();
  });

  it('ignores hashchange events without a non-empty #data= prefix', async () => {
    renderAt('/');
    await screen.findByTestId('legacy-main');

    window.location.hash = '#other';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    window.location.hash = '#data=';
    window.dispatchEvent(new HashChangeEvent('hashchange'));

    expect(state.loadFromLink).not.toHaveBeenCalled();
  });

  it('removes the hashchange listener on unmount', async () => {
    const { unmount } = renderAt('/');
    await screen.findByTestId('legacy-main');

    unmount();

    window.location.hash = '#data=after-unmount';
    window.dispatchEvent(new HashChangeEvent('hashchange'));

    expect(state.loadFromLink).not.toHaveBeenCalled();
  });
});
