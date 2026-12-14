import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { Modal, message } from 'antd';
import LoadFailureProvider from '../../components/LoadFailureProvider';
import { useLoadFailure } from '../../utils/loadFailure';
import { APP_OFFLINE, APP_RECONNECTED, APP_UPDATED } from '../../utils/appUpdate';

/*
 * Design v2 reports code that could not load through one dialog host in its
 * layout, so the dialog still appears after the step that started the export
 * has been left.
 */

const chunkError = new TypeError('Failed to fetch dynamically imported module: https://playground.accordproject.org/assets/html2pdf-7faffc88.js');

let report: ReturnType<typeof useLoadFailure> | undefined;
const Step = () => {
  report = useLoadFailure();
  return <p>Deploy step</p>;
};
const Layout = ({ onStep }: { onStep: boolean }) => (
  <LoadFailureProvider>{onStep ? <Step /> : <p>Text step</p>}</LoadFailureProvider>
);

describe('useLoadFailure', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    report = undefined;
  });

  it('still shows the dialog when the step that failed has been left', async () => {
    // The unthemed static dialog would also outlive the step; the layout's host must be the one used.
    const staticConfirm = vi.spyOn(Modal, 'confirm');
    const { rerender } = render(<Layout onStep />);
    const reportFromDeploy = report!;
    rerender(<Layout onStep={false} />); // the user moved on while the PDF was loading

    expect(reportFromDeploy(chunkError)).toBe('updated');
    expect(await screen.findByText(APP_UPDATED.title)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: APP_UPDATED.reload })).toBeInTheDocument();
    expect(staticConfirm).not.toHaveBeenCalled();
  });

  it('says the browser is offline, with no reload dialog, when it is', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const toast = vi.spyOn(message, 'error');
    render(<Layout onStep />);

    expect(report!(chunkError)).toBe('offline');
    expect(toast).toHaveBeenCalledWith(APP_OFFLINE.toast);
    expect(screen.queryByText(APP_UPDATED.title)).not.toBeInTheDocument();
  });

  it('can leave the offline message to the caller', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const toast = vi.spyOn(message, 'error');
    render(<Layout onStep />);
    expect(report!(chunkError, { toast: false })).toBe('offline');
    expect(toast).not.toHaveBeenCalled();
  });

  it('once back online, says a file that failed offline needs the reload because of the lost connection', async () => {
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const lost = new TypeError('Failed to fetch dynamically imported module: https://playground.accordproject.org/assets/jszip.min-c93549b4.js');
    render(<Layout onStep />);
    expect(report!(lost)).toBe('offline');
    offline.mockReturnValue(true);

    expect(report!(lost)).toBe('reconnected');
    expect(await screen.findByText(APP_RECONNECTED.title)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: APP_UPDATED.reload })).toBeInTheDocument();
    expect(screen.queryByText(APP_UPDATED.title)).not.toBeInTheDocument();
  });

  it('leaves any other error to the caller', () => {
    const toast = vi.spyOn(message, 'error');
    render(<Layout onStep />);
    expect(report!(new Error('bad data'))).toBeNull();
    expect(toast).not.toHaveBeenCalled();
    expect(screen.queryByText(APP_UPDATED.title)).not.toBeInTheDocument();
  });
});
