import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import '@testing-library/jest-dom';
import App from '../App';
import { loadConfigFromLocalStorage } from '../ai-assistant/configHydration';

/**
 * Covers the route layout in App.tsx: "/" renders the Design V2 shell without
 * the legacy navbar, while "/learn" keeps the navbar and LearnNow route.
 */

// Stable mocks: App's init effect depends on these identities, so they must
// not be recreated on every render.
const state = vi.hoisted(() => ({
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
    })
  ),
}));

vi.mock('../ai-assistant/configHydration', () => ({
  loadConfigFromLocalStorage: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../components/Navbar', () => {
  const MockNavbar = () => {
    const navigate = useNavigate();
    return (
      <nav data-testid="legacy-navbar">
        <button type="button" onClick={() => navigate('/learn')}>Go Learn</button>
        <button type="button" onClick={() => navigate('/')}>Go Home</button>
        <button type="button" onClick={() => navigate('/?foo=bar')}>Go Query</button>
      </nav>
    );
  };
  return { default: MockNavbar };
});
vi.mock('../components/Content', () => ({ default: () => <div data-testid="learn-content" /> }));
vi.mock('../pages/LearnNow', () => ({ default: () => <div data-testid="learn-page" /> }));
vi.mock('../components/designV2/DesignV2Layout', () => {
  const MockDesignV2Layout = () => {
    const navigate = useNavigate();
    return (
      <div data-testid="design-v2-shell">
        <button type="button" onClick={() => navigate('/learn')}>Go Learn</button>
        <button type="button" onClick={() => navigate('/?foo=bar')}>Go Query</button>
      </div>
    );
  };
  return { default: MockDesignV2Layout };
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );

describe('App - Design v2 routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the Design v2 shell on "/" and hides the legacy navbar', async () => {
    renderAt('/');

    expect(await screen.findByTestId('design-v2-shell')).toBeInTheDocument();
    expect(screen.queryByTestId('legacy-navbar')).not.toBeInTheDocument();
  });

  it('renders the Learn page with the legacy navbar on "/learn"', async () => {
    renderAt('/learn');

    expect(await screen.findByTestId('learn-page')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('legacy-navbar')).toBeInTheDocument());
    expect(screen.queryByTestId('design-v2-shell')).not.toBeInTheDocument();
  });

  it('hydrates AI config only once across route and query changes', async () => {
    renderAt('/');
    await screen.findByTestId('design-v2-shell');

    fireEvent.click(screen.getByRole('button', { name: 'Go Learn' }));
    await screen.findByTestId('learn-page');

    fireEvent.click(screen.getByRole('button', { name: 'Go Home' }));
    await screen.findByTestId('design-v2-shell');

    fireEvent.click(screen.getByRole('button', { name: 'Go Query' }));
    await screen.findByTestId('design-v2-shell');

    expect(loadConfigFromLocalStorage).toHaveBeenCalledTimes(1);
  });

  it('does not hydrate AI config on /learn until navigating to /', async () => {
    renderAt('/learn');
    await screen.findByTestId('learn-page');

    expect(loadConfigFromLocalStorage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Go Home' }));
    await screen.findByTestId('design-v2-shell');

    expect(loadConfigFromLocalStorage).toHaveBeenCalledTimes(1);
  });
});
