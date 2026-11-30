import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { message } from 'antd';
import MainContainer from '../../pages/MainContainer';
import useAppStore from '../../store/store';

const html2pdf = vi.hoisted(() => {
  const chain = { set: vi.fn(), from: vi.fn(), save: vi.fn() };
  chain.set.mockReturnValue(chain);
  chain.from.mockReturnValue(chain);
  chain.save.mockResolvedValue(undefined);
  return { chain, factory: vi.fn(() => chain) };
});

vi.mock('html2pdf.js', () => ({ default: html2pdf.factory }));
vi.mock('../../editors/editorsContainer/AgreementData', () => ({ default: () => <div data-testid="agreement-data" /> }));
vi.mock('../../editors/editorsContainer/TemplateModel', () => ({ default: () => <div data-testid="template-model" /> }));
vi.mock('../../editors/editorsContainer/TemplateMarkdown', () => ({ default: () => <div data-testid="template-markdown" /> }));
vi.mock('../../editors/LogicEditor', () => ({ default: () => <div data-testid="logic-editor" /> }));
vi.mock('../../components/AIChatPanel', () => ({ AIChatPanel: () => <div data-testid="ai-chat-panel" /> }));
vi.mock('../../components/ProblemPanel', () => ({ default: () => <div data-testid="problem-panel" /> }));
vi.mock('../../components/SandboxFrame', () => ({ default: () => <div data-testid="sandbox-frame" /> }));
vi.mock('../../components/ContractRunnerPanel', () => ({ default: () => <div data-testid="contract-runner" /> }));
vi.mock('../../components/ConcertoFormatButton', () => ({ default: () => <button type="button">Format</button> }));
vi.mock('../../components/TemplateMarkdownToolbar', () => ({ TemplateMarkdownToolbar: () => <div data-testid="markdown-toolbar" /> }));

describe('MainContainer PDF export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    html2pdf.chain.set.mockReturnValue(html2pdf.chain);
    html2pdf.chain.from.mockReturnValue(html2pdf.chain);
    html2pdf.chain.save.mockResolvedValue(undefined);

    useAppStore.setState({
      agreementHtml: '<p>Confidential Agreement</p>',
      backgroundColor: '#121212',
      textColor: '#ffffff',
      isEditorsVisible: false,
      isPreviewVisible: true,
      isLogicPanelVisible: false,
      isContractRunnerVisible: false,
      isAIChatOpen: false,
      isProblemPanelVisible: false,
    });
  });

  it('keeps the visible preview in dark mode during PDF export and exports an isolated white-on-black clone', async () => {
    let resolveSave!: () => void;
    html2pdf.chain.save.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        })
    );

    const { container } = render(<MainContainer />);
    const previewElement = container.querySelector('.main-container-agreement') as HTMLElement;
    expect(previewElement).toHaveStyle({
      backgroundColor: '#1a1f2e',
      color: '#ffffff',
    });

    const downloadBtn = screen.getByRole('button', { name: 'Download PDF' });
    fireEvent.click(downloadBtn);

    await waitFor(() => expect(html2pdf.chain.from).toHaveBeenCalledTimes(1));

    // Visible preview must remain in dark mode while PDF generation is in flight
    expect(previewElement).toHaveStyle({
      backgroundColor: '#1a1f2e',
      color: '#ffffff',
    });

    const exportedElement = (html2pdf.chain.from.mock.calls as HTMLElement[][])[0][0];
    expect(exportedElement).not.toBe(previewElement);
    expect(exportedElement.style.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(exportedElement.style.color).toBe('rgb(0, 0, 0)');
    expect(exportedElement.innerHTML).toContain('Confidential Agreement');

    resolveSave();
    await waitFor(() => expect(downloadBtn).not.toHaveClass('ant-btn-loading'));
    expect(previewElement).toHaveStyle({
      backgroundColor: '#1a1f2e',
      color: '#ffffff',
    });
  });

  it('keeps the visible preview theme intact when PDF generation fails', async () => {
    const showError = vi.spyOn(message, 'error').mockImplementation(() => (() => undefined) as unknown as ReturnType<typeof message.error>);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    html2pdf.chain.save.mockRejectedValue(new Error('Canvas error'));

    const { container } = render(<MainContainer />);
    const previewElement = container.querySelector('.main-container-agreement') as HTMLElement;

    const downloadBtn = screen.getByRole('button', { name: 'Download PDF' });
    fireEvent.click(downloadBtn);

    await waitFor(() => expect(showError).toHaveBeenCalledWith('Failed to generate PDF. Please check the console.'));
    expect(downloadBtn).not.toHaveClass('ant-btn-loading');
    expect(previewElement).toHaveStyle({
      backgroundColor: '#1a1f2e',
      color: '#ffffff',
    });

    showError.mockRestore();
    consoleError.mockRestore();
  });
});
