import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import MainContainer from '../../pages/MainContainer';

const pdf = vi.hoisted(() => {
  const calls: { exportStyles: string[] } = { exportStyles: [] };
  const worker = { set: vi.fn(), from: vi.fn(), save: vi.fn() };
  worker.set.mockReturnValue(worker);
  worker.from.mockImplementation((element: HTMLElement) => {
    calls.exportStyles = [element.style.backgroundColor, element.style.color];
    return worker;
  });
  return { calls, worker, factory: vi.fn(() => worker) };
});

const state = vi.hoisted(() => ({
  agreementHtml: '<p>Agreement</p>',
  backgroundColor: '#121212',
  textColor: '#ffffff',
  isEditorsVisible: false,
  isPreviewVisible: true,
  isProblemPanelVisible: false,
  isLogicPanelVisible: false,
  isContractRunnerVisible: false,
  isModelCollapsed: false,
  isTemplateCollapsed: false,
  isDataCollapsed: false,
  setSandboxRef: vi.fn(),
  setSandboxReady: vi.fn(),
  toggleModelCollapse: vi.fn(),
  toggleTemplateCollapse: vi.fn(),
  toggleDataCollapse: vi.fn(),
}));

vi.mock('html2pdf.js', () => ({ default: pdf.factory }));
vi.mock('../../store/store', () => ({
  default: vi.fn((selector: (store: Record<string, unknown>) => unknown) =>
    selector(state as Record<string, unknown>),
  ),
}));

describe('MainContainer PDF export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pdf.calls.exportStyles = [];
    pdf.worker.set.mockReturnValue(pdf.worker);
    pdf.worker.from.mockImplementation((element: HTMLElement) => {
      pdf.calls.exportStyles = [element.style.backgroundColor, element.style.color];
      return pdf.worker;
    });
    pdf.worker.save.mockResolvedValue(undefined);
    Object.assign(state, {
      agreementHtml: '<p>Agreement</p>',
      backgroundColor: '#121212',
      textColor: '#ffffff',
      isEditorsVisible: false,
      isPreviewVisible: true,
      isProblemPanelVisible: false,
      isLogicPanelVisible: false,
      isContractRunnerVisible: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const agreement = (): HTMLElement => {
    const element = document.querySelector<HTMLElement>('.main-container-preview-agreement');
    if (!element) throw new Error('Preview agreement was not rendered');
    return element;
  };

  it('restores the preview styles after a successful PDF export', async () => {
    render(<MainContainer />);
    const element = agreement();
    const originalStyles = [element.style.backgroundColor, element.style.color];

    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));

    await waitFor(() => expect(pdf.worker.save).toHaveBeenCalledOnce());
    await waitFor(() => {
      expect([element.style.backgroundColor, element.style.color]).toEqual(originalStyles);
    });
    expect(pdf.calls.exportStyles).toEqual(['rgb(255, 255, 255)', 'rgb(0, 0, 0)']);
  });

  it('restores the preview styles when PDF export rejects', async () => {
    pdf.worker.save.mockRejectedValue(new Error('PDF export failed'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<MainContainer />);
    const element = agreement();
    const originalStyles = [element.style.backgroundColor, element.style.color];

    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));

    await waitFor(() => expect(pdf.worker.save).toHaveBeenCalledOnce());
    await waitFor(() => {
      expect([element.style.backgroundColor, element.style.color]).toEqual(originalStyles);
    });
    expect(pdf.calls.exportStyles).toEqual(['rgb(255, 255, 255)', 'rgb(0, 0, 0)']);
    expect(console.error).toHaveBeenCalledWith('PDF generation failed:', expect.any(Error));
  });
});
