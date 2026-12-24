import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import Footer from '../../../components/designV2/Footer';
import { FOOTER } from '../../../components/designV2/constants';
import useAppStore from '../../../store/store';
import { STEP_ID } from '../../../types/designV2.types';
import { failedRun, initRun, okRun } from './runFixtures';

/**
 * The problems pill mirrors the app store's error: green when there is none,
 * red with the message otherwise. On Simulate it counts the failed runs.
 */
describe('Design v2 Footer', () => {
  const noop = vi.fn();
  beforeEach(() => {
    useAppStore.setState({ error: undefined, compilationErrors: [], executionHistory: [] });
  });

  it('on Simulate: names the failed runs, otherwise no problems', () => {
    useAppStore.setState({ executionHistory: [initRun, okRun] });
    const { rerender } = render(<Footer view={STEP_ID.simulate} onBack={noop} onNext={noop} />);
    expect(screen.getByText(FOOTER.noProblems)).toBeInTheDocument();

    useAppStore.setState({ executionHistory: [initRun, okRun, failedRun] });
    rerender(<Footer view={STEP_ID.simulate} onBack={noop} onNext={noop} />);
    expect(screen.getByText(FOOTER.failedRuns(1, '#2'))).toHaveClass('nd-problem-pill-err');
  });

  it('failed runs only show on the Simulate step', () => {
    useAppStore.setState({ executionHistory: [initRun, failedRun] });
    render(<Footer view={STEP_ID.logic} onBack={noop} onNext={noop} />);
    expect(screen.getByText(FOOTER.noProblems)).toBeInTheDocument();
  });

  it('on Simulate: shows the rebuild error instead of the failed-run count when both exist', () => {
    useAppStore.setState({
      error: 'Invalid JSON data: Unexpected end of JSON input',
      executionHistory: [initRun, okRun, failedRun],
    });
    render(<Footer view={STEP_ID.simulate} onBack={noop} onNext={noop} />);
    expect(screen.getByText(FOOTER.problem)).toBeInTheDocument();
    expect(screen.getByText('Invalid JSON data: Unexpected end of JSON input')).toBeInTheDocument();
    expect(screen.queryByText(FOOTER.failedRuns(1, '#2'))).not.toBeInTheDocument();
  });

  it('on Simulate: shows a real logic compile error instead of the failed-run count', () => {
    useAppStore.setState({
      compilationErrors: [
        { message: `Execution Error: ${failedRun.error ?? ''}` },
        { message: "Property 'foo' does not exist on type 'LatePaymentState'." },
      ],
      executionHistory: [initRun, okRun, failedRun],
    });
    render(<Footer view={STEP_ID.simulate} onBack={noop} onNext={noop} />);
    expect(screen.getByText(FOOTER.problem)).toBeInTheDocument();
    expect(screen.getByText("Property 'foo' does not exist on type 'LatePaymentState'.")).toBeInTheDocument();
    expect(screen.queryByText(FOOTER.failedRuns(1, '#2'))).not.toBeInTheDocument();
  });

  it('on Simulate: still shows the failed-run count when compilationErrors holds only a run error and there is no rebuild error', () => {
    useAppStore.setState({
      compilationErrors: [{ message: `Execution Error: ${failedRun.error ?? ''}` }],
      executionHistory: [initRun, okRun, failedRun],
    });
    render(<Footer view={STEP_ID.simulate} onBack={noop} onNext={noop} />);
    expect(screen.getByText(FOOTER.failedRuns(1, '#2'))).toHaveClass('nd-problem-pill-err');
    expect(screen.queryByText(FOOTER.problem)).not.toBeInTheDocument();
  });

  it('on Simulate: shows an Execution Error from compilationErrors when there are no failed runs', () => {
    useAppStore.setState({
      compilationErrors: [{ message: 'Execution Error: Contract must be initialized before triggering.' }],
    });
    render(<Footer view={STEP_ID.simulate} onBack={noop} onNext={noop} />);
    expect(screen.getByText(FOOTER.problem)).toBeInTheDocument();
    expect(screen.getByText('Execution Error: Contract must be initialized before triggering.')).toBeInTheDocument();
  });

  it('shows "no problems" while the store has no error', () => {
    render(<Footer view={STEP_ID.modelData} onBack={noop} onNext={noop} />);
    expect(screen.getByText(FOOTER.noProblems)).toBeInTheDocument();
    expect(screen.queryByText(FOOTER.problem)).not.toBeInTheDocument();
  });

  it("shows the store's full error message next to a red pill", () => {
    useAppStore.setState({ error: 'Invalid CTO model: Expected "-->", "@", "o"' });
    render(<Footer view={STEP_ID.modelData} onBack={noop} onNext={noop} />);
    expect(screen.getByText(FOOTER.problem)).toBeInTheDocument();
    expect(screen.getByText('Invalid CTO model: Expected "-->", "@", "o"')).toBeInTheDocument();
    expect(screen.queryByText(FOOTER.noProblems)).not.toBeInTheDocument();
  });

  it('keeps Back and Next together in one navigation group', () => {
    const { container } = render(<Footer view={STEP_ID.modelData} onBack={noop} onNext={noop} />);
    const nav = container.querySelector('.nd-footer-nav');
    expect(nav).not.toBeNull();
    const back = screen.getByRole('button', { name: FOOTER.back });
    const next = screen.getByRole('button', { name: FOOTER.next });
    expect(nav).toContainElement(back);
    expect(nav).toContainElement(next);
    expect(back.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the group on the first and last steps, with only the button that applies', () => {
    const { container, rerender } = render(<Footer view={STEP_ID.template} onBack={noop} onNext={noop} />);
    expect(container.querySelector('.nd-footer-nav')).toContainElement(screen.getByRole('button', { name: FOOTER.next }));
    expect(screen.queryByRole('button', { name: FOOTER.back })).not.toBeInTheDocument();

    rerender(<Footer view={STEP_ID.deploy} onBack={noop} onNext={noop} />);
    expect(container.querySelector('.nd-footer-nav')).toContainElement(screen.getByRole('button', { name: FOOTER.back }));
    expect(screen.queryByRole('button', { name: FOOTER.next })).not.toBeInTheDocument();
  });
});
