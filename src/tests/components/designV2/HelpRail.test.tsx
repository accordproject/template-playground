import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { act } from 'react-dom/test-utils';
import '@testing-library/jest-dom';
import HelpRail, { HelpRailReopen } from '../../../components/designV2/HelpRail';
import { HELP_RAIL } from '../../../components/designV2/constants';
import useDesignV2Store from '../../../store/designV2Store';

const StepHarness = ({ step }: { step: string }) => (
  <div data-testid={`step-${step}`}>
    <button type="button">Step action</button>
    <HelpRailReopen />
    <HelpRail
      checklist={{
        title: `${step} checklist`,
        items: [{ label: `${step} item`, tone: 'done' }],
      }}
    />
  </div>
);

const ConditionalHarness = () => {
  const open = useDesignV2Store((s) => s.helpRailOpen);
  return open ? <HelpRail /> : <HelpRailReopen />;
};

/**
 * Simulate native keyboard activation (`Enter` / `Space`) on a `<button>`:
 * jsdom does not synthesize `click` from `keyDown`/`keyUp`, so verify the
 * element is a native `<button>` and fire the browser event sequence.
 */
const activateButtonWithKey = (button: HTMLElement, key: 'Enter' | ' ') => {
  expect(button.tagName).toBe('BUTTON');
  button.focus();
  expect(button).toHaveFocus();

  const code = key === 'Enter' ? 'Enter' : 'Space';
  fireEvent.keyDown(button, { key, code });
  if (key === 'Enter') {
    fireEvent.click(button);
    fireEvent.keyUp(button, { key, code });
  } else {
    fireEvent.keyUp(button, { key, code });
    fireEvent.click(button);
  }
};

describe('HelpRail focus restoration', () => {
  beforeEach(() => {
    useDesignV2Store.setState({ helpRailOpen: true });
  });

  afterEach(async () => {
    await act(async () => {
      await Promise.resolve();
    });
  });

  it('does not steal focus on initial render when open or closed, or on programmatic store updates', () => {
    const outsideButton = document.createElement('button');
    outsideButton.textContent = 'Outside control';
    document.body.appendChild(outsideButton);

    try {
      outsideButton.focus();
      expect(outsideButton).toHaveFocus();

      const { unmount } = render(<StepHarness step="Text" />);
      expect(outsideButton).toHaveFocus();
      expect(screen.getByRole('button', { name: HELP_RAIL.close })).not.toHaveFocus();

      act(() => {
        useDesignV2Store.getState().setHelpRailOpen(false);
      });
      expect(outsideButton).toHaveFocus();
      expect(screen.getByRole('button', { name: HELP_RAIL.reopen })).not.toHaveFocus();

      act(() => {
        useDesignV2Store.getState().setHelpRailOpen(true);
      });
      expect(outsideButton).toHaveFocus();
      expect(screen.getByRole('button', { name: HELP_RAIL.close })).not.toHaveFocus();

      unmount();

      useDesignV2Store.setState({ helpRailOpen: false });
      outsideButton.focus();
      const closedRender = render(<StepHarness step="Data" />);
      expect(outsideButton).toHaveFocus();
      expect(screen.getByRole('button', { name: HELP_RAIL.reopen })).not.toHaveFocus();

      closedRender.rerender(<StepHarness step="Logic" />);
      expect(outsideButton).toHaveFocus();
    } finally {
      outsideButton.remove();
    }
  });

  it.each([
    ['Enter', 'Enter'],
    ['Space', ' '],
  ] as const)('closing via %s key moves focus to the "? Help" reopen button', (_label, key) => {
    render(<StepHarness step="Text" />);

    const closeButton = screen.getByRole('button', { name: HELP_RAIL.close });
    activateButtonWithKey(closeButton, key);

    const reopenButton = screen.getByRole('button', { name: HELP_RAIL.reopen });
    expect(document.activeElement).toBe(reopenButton);
    expect(reopenButton).toHaveFocus();
    expect(screen.queryByRole('button', { name: HELP_RAIL.close })).not.toBeInTheDocument();
  });

  it('closing via click moves focus to the "? Help" reopen button', () => {
    render(<StepHarness step="Text" />);

    fireEvent.click(screen.getByRole('button', { name: HELP_RAIL.close }));

    const reopenButton = screen.getByRole('button', { name: HELP_RAIL.reopen });
    expect(document.activeElement).toBe(reopenButton);
  });

  it.each([
    ['Enter', 'Enter'],
    ['Space', ' '],
  ] as const)('reopening via %s key moves focus to the "Close help" button', (_label, key) => {
    useDesignV2Store.setState({ helpRailOpen: false });
    render(<StepHarness step="Data" />);

    const reopenButton = screen.getByRole('button', { name: HELP_RAIL.reopen });
    activateButtonWithKey(reopenButton, key);

    const closeButton = screen.getByRole('button', { name: HELP_RAIL.close });
    expect(document.activeElement).toBe(closeButton);
    expect(closeButton).toHaveFocus();
    expect(screen.queryByRole('button', { name: HELP_RAIL.reopen })).not.toBeInTheDocument();
  });

  it('reopening via click moves focus to the "Close help" button', () => {
    useDesignV2Store.setState({ helpRailOpen: false });
    render(<StepHarness step="Logic" />);

    fireEvent.click(screen.getByRole('button', { name: HELP_RAIL.reopen }));

    const closeButton = screen.getByRole('button', { name: HELP_RAIL.close });
    expect(document.activeElement).toBe(closeButton);
  });

  it('restores focus cleanly when HelpRail and HelpRailReopen are conditionally mounted', () => {
    render(<ConditionalHarness />);

    activateButtonWithKey(screen.getByRole('button', { name: HELP_RAIL.close }), 'Enter');
    expect(screen.getByRole('button', { name: HELP_RAIL.reopen })).toHaveFocus();

    activateButtonWithKey(screen.getByRole('button', { name: HELP_RAIL.reopen }), ' ');
    expect(screen.getByRole('button', { name: HELP_RAIL.close })).toHaveFocus();
  });

  it('does not trigger stale focus across step navigation or remounts', () => {
    const { rerender } = render(<StepHarness key="text" step="Text" />);

    // Close Help -> focus lands on "? Help"
    activateButtonWithKey(screen.getByRole('button', { name: HELP_RAIL.close }), 'Enter');
    expect(screen.getByRole('button', { name: HELP_RAIL.reopen })).toHaveFocus();

    // Move focus elsewhere, then navigate to another step (remounting a fresh view)
    const stepAction = screen.getByRole('button', { name: 'Step action' });
    stepAction.focus();
    expect(stepAction).toHaveFocus();

    rerender(<StepHarness key="data" step="Data" />);
    expect(screen.getByRole('button', { name: HELP_RAIL.reopen })).not.toHaveFocus();
    const nextStepAction = screen.getByRole('button', { name: 'Step action' });
    nextStepAction.focus();
    expect(nextStepAction).toHaveFocus();
    expect(screen.getByRole('button', { name: HELP_RAIL.reopen })).not.toHaveFocus();

    // Reopen Help -> focus lands on "Close help"
    activateButtonWithKey(screen.getByRole('button', { name: HELP_RAIL.reopen }), ' ');
    expect(screen.getByRole('button', { name: HELP_RAIL.close })).toHaveFocus();

    nextStepAction.focus();
    expect(nextStepAction).toHaveFocus();

    // Navigate to Logic step -> "Close help" must not steal focus
    rerender(<StepHarness key="logic" step="Logic" />);
    expect(screen.getByRole('button', { name: HELP_RAIL.close })).not.toHaveFocus();
  });

  it('clears unconsumed pending focus when counterpart is absent and component unmounts', async () => {
    // Only HelpRail mounted (no HelpRailReopen)
    const first = render(<HelpRail />);
    fireEvent.click(screen.getByRole('button', { name: HELP_RAIL.close }));
    first.unmount();

    await act(async () => {
      await Promise.resolve();
    });

    const reopenRender = render(<HelpRailReopen />);
    expect(screen.getByRole('button', { name: HELP_RAIL.reopen })).not.toHaveFocus();
    reopenRender.unmount();

    // Only HelpRailReopen mounted (no HelpRail)
    useDesignV2Store.setState({ helpRailOpen: false });
    const second = render(<HelpRailReopen />);
    fireEvent.click(screen.getByRole('button', { name: HELP_RAIL.reopen }));
    second.unmount();

    await act(async () => {
      await Promise.resolve();
    });

    render(<HelpRail />);
    expect(screen.getByRole('button', { name: HELP_RAIL.close })).not.toHaveFocus();
  });
});
