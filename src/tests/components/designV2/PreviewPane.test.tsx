import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { Modal, message } from 'antd';
import PreviewPane from '../../../components/designV2/PreviewPane';
import { PREVIEW } from '../../../components/designV2/constants';
import useAppStore from '../../../store/store';
import { APP_UPDATED } from '../../../utils/appUpdate';

/*
 * The preview shows the agreement the store last rendered, sanitised, and
 * saves it as a PDF; before anything has rendered it says why it is empty.
 */
const html2pdf = vi.hoisted(() => {
  const chain = { set: vi.fn(), from: vi.fn(), save: vi.fn() };
  chain.set.mockReturnValue(chain);
  chain.from.mockReturnValue(chain);
  chain.save.mockResolvedValue(undefined);
  return { chain, factory: vi.fn(() => chain) };
});
vi.mock('html2pdf.js', () => ({ default: html2pdf.factory }));

const renderPane = () => render(<PreviewPane />);
const pdfButton = () => screen.getByRole('button', { name: PREVIEW.pdf });

describe('PreviewPane', () => {
  afterEach(() => {
    // Rendered without the v2 layout, the reload dialog uses antd's static Modal, which outlives the render.
    Modal.destroyAll();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({ agreementHtml: '', agreementRevision: 0, error: undefined });
  });

  it('shows the rendered agreement', () => {
    useAppStore.setState({ agreementHtml: '<h1>Consulting Agreement</h1><p>Made between <strong>Northwind</strong>.</p>' });
    renderPane();
    expect(screen.getByRole('heading', { name: 'Consulting Agreement' })).toBeInTheDocument();
    expect(screen.getByText('Northwind')).toBeInTheDocument();
    expect(pdfButton()).toBeEnabled();
  });

  it('sanitises the agreement before showing it', () => {
    useAppStore.setState({ agreementHtml: '<p>Terms</p><img src="x" onerror="alert(1)"><script>alert(2)</script>' });
    const { container } = renderPane();
    expect(screen.getByText('Terms')).toBeInTheDocument();
    expect(container.ownerDocument.querySelector('.nd-preview-page script')).toBeNull();
    expect(container.ownerDocument.querySelector('.nd-preview-page img')).not.toHaveAttribute('onerror');
  });

  it('keeps the last good agreement when a later render fails', () => {
    useAppStore.setState({ agreementHtml: '<p>Last good render</p>', error: 'Unknown variable' });
    renderPane();
    expect(screen.getByText('Last good render')).toBeInTheDocument();
  });

  it('indicates that the preview is out of date and disables download buttons when there is an error', () => {
    useAppStore.setState({
      agreementHtml: '<p>Last good render</p>',
      agreementRevision: 0,
      error: 'Unknown property: notAField',
    });
    const { container } = renderPane();
    const badge = screen.getByText(PREVIEW.staleBadge);
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveAttribute('aria-live', 'polite');
    expect(screen.queryByText(PREVIEW.liveBadge)).not.toBeInTheDocument();
    expect(screen.getByText('Last good render')).toBeInTheDocument();
    expect(container.querySelector('.nd-preview-page-stale')).toBeInTheDocument();

    const mdBtn = screen.getByRole('button', { name: PREVIEW.markdown });
    expect(mdBtn).toBeDisabled();
    expect(mdBtn).toHaveAttribute('title', PREVIEW.disabledStale);
    expect(pdfButton()).toBeDisabled();
    expect(pdfButton()).toHaveAttribute('title', PREVIEW.disabledStale);
  });

  it('marks preview as stale immediately if agreement revision lags source revision before rebuild finishes', () => {
    useAppStore.setState({
      agreementHtml: '<p>Old render</p>',
      agreementRevision: -1,
      error: undefined,
    });
    const { container } = renderPane();
    expect(screen.getByText(PREVIEW.staleBadge)).toBeInTheDocument();
    expect(container.querySelector('.nd-preview-page-stale')).toBeInTheDocument();
    expect(pdfButton()).toBeDisabled();
  });

  it('shows the live badge when rendering has no error and is up to date', () => {
    useAppStore.setState({
      agreementHtml: '<p>Good render</p>',
      agreementRevision: 0,
      error: undefined,
    });
    renderPane();
    expect(screen.getByText(PREVIEW.liveBadge)).toBeInTheDocument();
    expect(screen.queryByText(PREVIEW.staleBadge)).not.toBeInTheDocument();
    expect(pdfButton()).toBeEnabled();
  });

  it('says it is rendering until the first render arrives', () => {
    renderPane();
    expect(screen.getByText(PREVIEW.rendering)).toBeInTheDocument();
    expect(pdfButton()).toBeDisabled();
  });

  it('points at the problem when nothing has rendered and the render failed', () => {
    useAppStore.setState({ error: 'Unknown variable' });
    renderPane();
    expect(screen.getByText(PREVIEW.failed)).toBeInTheDocument();
    expect(screen.queryByText(PREVIEW.rendering)).not.toBeInTheDocument();
  });

  it('saves the agreement, rendered afresh, as Markdown', async () => {
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => (created.push(b), 'blob:x'));
    URL.revokeObjectURL = vi.fn();
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    const renderAgreement = vi.fn().mockResolvedValue('# Terms\n');
    useAppStore.setState({ agreementHtml: '<p>Terms</p>', agreementRevision: 0, renderAgreement });
    renderPane();
    fireEvent.click(screen.getByRole('button', { name: PREVIEW.markdown }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(renderAgreement).toHaveBeenCalledWith('markdown');
    expect(names).toEqual(['agreement.md']);
    expect(created[0].type).toMatch(/^text\/markdown/);
    click.mockRestore();
  });

  it('cannot save Markdown before anything has rendered', () => {
    renderPane();
    expect(screen.getByRole('button', { name: PREVIEW.markdown })).toBeDisabled();
  });

  it('saves the agreement, rendered afresh, as a PDF rather than the page on screen', async () => {
    // The page still shows an older render; the current sources render differently.
    useAppStore.setState({ agreementHtml: '<p>Stale terms</p>', agreementRevision: 0, renderAgreement: vi.fn().mockResolvedValue('<p>Fresh terms</p><script>x()</script>') });
    renderPane();
    fireEvent.click(pdfButton());
    await waitFor(() => expect(html2pdf.chain.save).toHaveBeenCalledTimes(1));
    expect(html2pdf.chain.set).toHaveBeenCalledWith(expect.objectContaining({ filename: PREVIEW.pdfFile }));
    const page = (html2pdf.chain.from.mock.calls as unknown[][])[0][0] as HTMLElement;
    expect(page.innerHTML).toContain('Fresh terms');
    expect(page.innerHTML).not.toContain('Stale terms');
    expect(page.querySelector('script')).toBeNull();
  });

  it('saves no PDF when the current sources do not render', async () => {
    const showError = vi.spyOn(message, 'error');
    useAppStore.setState({ agreementHtml: '<p>Stale terms</p>', agreementRevision: 0, renderAgreement: vi.fn().mockRejectedValue(new Error('bad data')) });
    renderPane();
    fireEvent.click(pdfButton());
    await waitFor(() => expect(showError).toHaveBeenCalledWith(PREVIEW.pdfFailed));
    expect(html2pdf.chain.save).not.toHaveBeenCalled();
    showError.mockRestore();
  });

  it('offers to reload, keeping the work, when a deploy removed the PDF library', async () => {
    const showError = vi.spyOn(message, 'error');
    html2pdf.factory.mockImplementationOnce(() => {
      throw new TypeError('Failed to fetch dynamically imported module: https://playground.accordproject.org/assets/html2pdf-7faffc88.js');
    });
    useAppStore.setState({ agreementHtml: '<p>Terms</p>', agreementRevision: 0, renderAgreement: vi.fn().mockResolvedValue('<p>Terms</p>') });
    renderPane();
    fireEvent.click(pdfButton());
    expect(await screen.findByText(APP_UPDATED.title)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: APP_UPDATED.reload })).toBeInTheDocument();
    expect(showError).not.toHaveBeenCalled();
    expect(html2pdf.chain.save).not.toHaveBeenCalled();
    showError.mockRestore();
  });
});
