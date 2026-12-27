import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import '@testing-library/jest-dom';
import App from '../App';
import { loadConfigFromLocalStorage } from '../ai-assistant/configHydration';

/**
 * Covers the rollout boundary in App.tsx: the "/" route renders the Design v2
 * shell when the flag is on and the legacy layout when it is off, while
 * "/learn" is unaffected by the flag.
 */

// Stable mocks: App's init effect depends on these identities, so they must
// not be recreated on every render.
const state = vi.hoisted(() => ({
  isDesignV2Enabled: false,
  init: vi.fn().mockResolvedValue(undefined),
  loadFromLink: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../store/store', () => ({
  default: vi.fn((selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      init: state.init,
      loadFromLink: state.loadFromLink,
      backgroundColor: '#ffffff',
      textColor: '#121212',
      isDesignV2Enabled: state.isDesignV2Enabled,
    })
  ),
}));

vi.mock('../ai-assistant/configHydration', () => ({
  loadConfigFromLocalStorage: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../components/Tour', () => ({ default: { start: vi.fn().mockResolvedValue(undefined) } }));
vi.mock('../components/Navbar', () => {
  const MockNavbar = () => {
    const navigate = useNavigate();
    return (
      <nav data-testid="legacy-navbar">
        <button type="button" onClick={() => navigate('/learn')}>Go Learn</button>
        <button type="button" onClick={() => navigate('/')}>Go Home</button>
        <button type="button" onClick={() => navigate('/?showTour=true')}>Go Tour</button>
      </nav>
    );
  };
  return { default: MockNavbar };
});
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

  it('hydrates AI config only once across route and query changes', async () => {
    renderAt('/');
    await screen.findByTestId('legacy-main');

    fireEvent.click(screen.getByRole('button', { name: 'Go Learn' }));
    await screen.findByTestId('learn-page');

    fireEvent.click(screen.getByRole('button', { name: 'Go Home' }));
    await screen.findByTestId('legacy-main');

    fireEvent.click(screen.getByRole('button', { name: 'Go Tour' }));
    await screen.findByTestId('legacy-main');

    expect(loadConfigFromLocalStorage).toHaveBeenCalledTimes(1);
  });

  it('does not hydrate AI config on /learn until navigating to /', async () => {
    renderAt('/learn');
    await screen.findByTestId('learn-page');

    expect(loadConfigFromLocalStorage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Go Home' }));
    await screen.findByTestId('legacy-main');

    expect(loadConfigFromLocalStorage).toHaveBeenCalledTimes(1);
  });
});
