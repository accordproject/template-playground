import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { DirectoryHandle } from '../../../utils/saveToFolder';
import { buildSavedFolderCommands } from '../../../utils/saveToFolder';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { message } from 'antd';
import { DeployView } from '../../../components/designV2/DeployView';
import { DEPLOY, DEPLOY_CARDS } from '../../../components/designV2/constants';
import useAppStore, { SourcesChangedError, currentExportRevision } from '../../../store/store';
import useDesignV2Store from '../../../store/designV2Store';
import { decompress } from '../../../utils/compression/compression';
import * as counterLogic from '../../../samples/counterLogic';
import * as latePayment from '../../../samples/latePaymentPenalty';

/** html2pdf.js draws with a real canvas; record what it is asked to do instead. */
const pdf = vi.hoisted(() => {
  const calls: { options?: Record<string, unknown>; source?: HTMLElement; saved: number } = { saved: 0 };
  const worker = {
    set: (options: Record<string, unknown>) => ((calls.options = options), worker),
    from: (source: HTMLElement) => ((calls.source = source), worker),
    save: () => (calls.saved++, Promise.resolve()),
  };
  return { calls, html2pdf: () => worker };
});
vi.mock('html2pdf.js', () => ({ default: pdf.html2pdf }));

/** Building or reading an archive loads Concerto, which is slow on a busy CI runner. */
const SLOW = { timeout: 15_000 };

/**
 * Wraps the real `message.useMessage()` hook so tests can assert on message API
 * calls while still rendering the real context holder.
 */
const spyOnMessage = () => {
  const original = message.useMessage.bind(message);
  const success = vi.fn();
  const error = vi.fn();
  const warning = vi.fn();
  const spy = vi.spyOn(message, 'useMessage').mockImplementation((...args) => {
    const [api, contextHolder] = original(...args);
    const wrappedApi = {
      ...api,
      success: (...callArgs: Parameters<typeof api.success>) => {
        success(...callArgs);
        return api.success(...callArgs);
      },
      error: (...callArgs: Parameters<typeof api.error>) => {
        error(...callArgs);
        return api.error(...callArgs);
      },
      warning: (...callArgs: Parameters<typeof api.warning>) => {
        warning(...callArgs);
        return api.warning(...callArgs);
      },
    };
    return [wrappedApi, contextHolder];
  });
  return { success, error, warning, restore: () => spy.mockRestore() };
};

describe('DeployView', () => {
  beforeEach(() => {
    useDesignV2Store.setState({ savedFolder: null });
    useAppStore.setState({
      agreementHtml: '<p>Stale</p>',
      renderAgreement: vi.fn((format?: string) => Promise.resolve(format === 'text' ? 'Hello Ana' : '<p>Hello <b>Ana</b></p>')),
      sampleName: 'My Template',
      error: undefined,
    });
  });

  it('gives every card a description', () => {
    expect(DEPLOY_CARDS).toHaveLength(9);
    for (const card of DEPLOY_CARDS) expect(card.description.trim().length, card.title).toBeGreaterThan(20);
    render(<DeployView />);
    for (const card of DEPLOY_CARDS) {
      expect(screen.getByRole('heading', { name: card.title })).toBeInTheDocument();
      expect(screen.getByText(card.description)).toBeInTheDocument();
      if (card.title === 'Open in an editor') expect(card.details).toHaveLength(0);
      else expect(card.details.length, card.title).toBeGreaterThanOrEqual(2);
    }
    for (const group of DEPLOY.groups) {
      expect(screen.getByRole('region', { name: group.title })).toBeInTheDocument();
    }
  });

  it('names each button by its visible label', () => {
    render(<DeployView />);
    for (const card of DEPLOY_CARDS) {
      const card_ = within(screen.getByRole('article', { name: card.title }));
      const control = card.href
        ? card_.getByRole('link')
        : card_.getByRole('button', {
            name: card.title === 'Open in an editor' ? 'Save as folder' : undefined,
          });
      expect(control.getAttribute('aria-label') ?? control.textContent).toMatch(new RegExp(`^${card.button}`));
    }
  });

  it('opens docs-only cards in a new tab', () => {
    render(<DeployView />);
    for (const card of DEPLOY_CARDS.filter((c) => 'href' in c)) {
      const link = within(screen.getByRole('article', { name: card.title })).getByRole('link', { name: new RegExp(`^${card.button}`) });
      expect(link).toHaveAttribute('href', 'href' in card ? card.href : '');
      expect(link).toHaveAttribute('target', '_blank');
    }
    expect(DEPLOY_CARDS.filter((c) => 'href' in c).map((c) => c.title)).toEqual([
      'Deploy to an APAP server',
      'Embed in your app',
      'Deploy to an MCP server',
    ]);
  });

  it('copies the rendered agreement text', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<DeployView />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy text' }));
    await waitFor(() => expect(writeText).toHaveBeenCalled(), SLOW);
    // Rendered afresh as plain text (markdown-transform's plaintext target), not the agreementHtml still catching up with an edit.
    expect(useAppStore.getState().renderAgreement).toHaveBeenCalledWith('text');
    expect(String((writeText.mock.calls as unknown[][])[0][0])).toBe('Hello Ana');
  }, 30_000);

  it('downloads the template as a .cta named after the template', async () => {
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => (created.push(b), 'blob:x'));
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    render(<DeployView />);
    fireEvent.click(screen.getByRole('button', { name: 'Download .cta' }));
    await waitFor(() => expect(click).toHaveBeenCalled(), SLOW);
    expect(created[0].size).toBeGreaterThan(100);
    click.mockRestore();
  }, 30_000);

  it('downloads the freshly rendered agreement as Markdown', async () => {
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => (created.push(b), 'blob:x'));
    URL.revokeObjectURL = vi.fn();
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    const renderAgreement = vi.fn((format?: string) =>
      Promise.resolve(format === 'markdown' ? '# Agreement\n\nHello **Ana**\n' : '<p>Hello <b>Ana</b></p>'),
    );
    useAppStore.setState({ renderAgreement });
    render(<DeployView />);
    fireEvent.click(screen.getByRole('button', { name: 'Download .md' }));
    await waitFor(() => expect(click).toHaveBeenCalled(), SLOW);
    expect(renderAgreement).toHaveBeenCalledWith('markdown');
    expect(names).toEqual(['agreement.md']);
    expect(created[0].type).toMatch(/^text\/markdown/);
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(created[0]);
    });
    expect(text).toBe('# Agreement\n\nHello **Ana**\n');
    click.mockRestore();
  }, 30_000);

  it('exports the logic as edited, not the last compiled one', async () => {
    const zips: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => (zips.push(b), 'blob:x'));
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    useAppStore.setState({ logicTs: 'old', editorLogicTs: 'class Edited {}' });
    render(<DeployView />);
    fireEvent.click(screen.getByRole('button', { name: 'Download .cta' }));
    await waitFor(() => expect(click).toHaveBeenCalled(), SLOW);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(
      await new Promise<ArrayBuffer>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.readAsArrayBuffer(zips[0]);
      }),
    );
    expect(await zip.file('logic/logic.ts')!.async('string')).toBe('class Edited {}');
    click.mockRestore();
  }, 30_000);

  it('starts the clipboard write inside the click, for Safari', async () => {
    let resolveRender: (html: string) => void = () => undefined;
    useAppStore.setState({ renderAgreement: () => new Promise<string>((r) => (resolveRender = r)) });
    const items: { types: Record<string, Promise<Blob>> }[] = [];
    const write = vi.fn((list: { types: Record<string, Promise<Blob>> }[]) => {
      items.push(...list);
      return Promise.all(list.map((i) => i.types['text/plain'])).then(() => undefined);
    });
    Object.assign(navigator, { clipboard: { write, writeText: vi.fn() } });
    vi.stubGlobal('ClipboardItem', class {
      constructor(public types: Record<string, Promise<Blob>>) {}
    });
    render(<DeployView />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy text' }));
    // Called synchronously from the click, before the render finished.
    expect(write).toHaveBeenCalledTimes(1);
    resolveRender('Hello Bob');
    const blob = await items[0].types['text/plain'];
    const text = await new Promise<string>((r) => {
      const reader = new FileReader();
      reader.onload = () => r(String(reader.result));
      reader.readAsText(blob);
    });
    expect(text).toBe('Hello Bob');
    vi.unstubAllGlobals();
  }, 30_000);

  it('downloads the freshly rendered, sanitised agreement as an A4 PDF', async () => {
    pdf.calls.saved = 0;
    useAppStore.setState({
      renderAgreement: vi.fn().mockResolvedValue('<p>Signed by <b>Bob</b></p><img src="x" onerror="alert(1)">'),
    });
    render(<DeployView />);
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(pdf.calls.saved).toBe(1), SLOW);
    expect(pdf.calls.source?.textContent).toBe('Signed by Bob');
    expect(pdf.calls.source?.innerHTML).not.toContain('onerror');
    expect(pdf.calls.options).toMatchObject({
      filename: 'agreement.pdf',
      html2canvas: { useCORS: true },
      jsPDF: { format: 'a4' },
    });
  });

  it('does not produce a PDF when the current sources do not render', async () => {
    pdf.calls.saved = 0;
    const msg = spyOnMessage();
    useAppStore.setState({ renderAgreement: vi.fn().mockRejectedValue(new Error('bad data')) });
    render(<DeployView />);
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(msg.error).toHaveBeenCalled(), SLOW);
    expect(String((msg.error.mock.calls as unknown[][])[0][0])).toContain('bad data');
    expect(pdf.calls.saved).toBe(0);
    msg.restore();
  });

  describe('Share link', () => {
    const linkFrom = async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText } });
      render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
      await waitFor(() => expect(writeText).toHaveBeenCalled(), SLOW);
      const url = String((writeText.mock.calls as unknown[][])[0][0]);
      expect(url.startsWith(`${window.location.origin}/#data=`)).toBe(true);
      return decompress(url.split('#data=')[1]);
    };

    beforeEach(() => {
      useAppStore.setState({
        templateMarkdown: 'Hello {{name}}',
        modelCto: 'namespace org.example@1.0.0',
        data: '{"name":"Bob"}',
        logicTs: 'class Old {}',
        editorLogicTs: 'class Edited {}',
        agreementHtml: '<p>Hello Alice, confidential</p>',
        renderAgreement: vi.fn().mockResolvedValue('<p>Hello Bob</p>'),
      });
    });

    it('carries the current sources, the edited logic and a freshly rendered agreement', async () => {
      const payload = await linkFrom();
      expect(payload).toMatchObject({
        templateMarkdown: 'Hello {{name}}',
        modelCto: 'namespace org.example@1.0.0',
        data: '{"name":"Bob"}',
        logicTs: 'class Edited {}',
        agreementHtml: '<p>Hello Bob</p>',
      });
      expect(JSON.stringify(payload)).not.toContain('confidential');
    }, 30_000);

    it('leaves deleted logic out', async () => {
      useAppStore.setState({ editorLogicTs: '' });
      expect((await linkFrom()).logicTs).toBeUndefined();
    }, 30_000);

    it('copies nothing when the sources changed while the link was being rendered', async () => {
      // renderAgreement reports an edit made during the render (even one undone since) this way.
      useAppStore.setState({ renderAgreement: vi.fn().mockRejectedValue(new SourcesChangedError()) });
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText } });
      const msg = spyOnMessage();
      render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
      await waitFor(() => expect(msg.error).toHaveBeenCalled(), SLOW);
      expect(writeText).not.toHaveBeenCalled();
      expect(String((msg.error.mock.calls as unknown[][])[0][0])).toMatch(/changed while it was being rendered/);
      msg.restore();
    }, 30_000);

    it('copies nothing when the logic is edited while the link is being rendered, even if undone', async () => {
      // The link carries the logic as edited when the button was clicked.
      useAppStore.setState({
        renderAgreement: vi.fn(() => {
          useAppStore.setState({ editorLogicTs: 'class Changed {}' });
          useAppStore.setState({ editorLogicTs: 'class Edited {}' });
          return Promise.resolve('<p>Hello Bob</p>');
        }),
      });
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText } });
      const msg = spyOnMessage();
      render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
      await waitFor(() => expect(msg.error).toHaveBeenCalled(), SLOW);
      expect(writeText).not.toHaveBeenCalled();
      msg.restore();
    }, 30_000);

    it('never falls back to the stale agreement when the sources do not render', async () => {
      useAppStore.setState({ renderAgreement: vi.fn().mockRejectedValue(new Error('bad data')) });
      const payload = await linkFrom();
      expect(payload.agreementHtml).toBeUndefined();
      expect(JSON.stringify(payload)).not.toContain('confidential');
    }, 30_000);
  });

  it('refuses to export when the current sources do not render', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    useAppStore.setState({ renderAgreement: vi.fn().mockRejectedValue(new Error('Unexpected token in data.json')) });
    render(<DeployView />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy text' }));
    expect(await screen.findByText(new RegExp(DEPLOY.renderError.slice(0, 30)), undefined, SLOW)).toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalled();
  }, 30_000);

  describe('Open in an editor', () => {
    const files: string[] = [];
    const occupiedFolders = new Set<string>();
    const dir = (path: string): DirectoryHandle => ({
      name: path.split('/').pop() ?? path,
      getDirectoryHandle: (child: string, options?: { create?: boolean }) =>
        options?.create
          ? Promise.resolve(dir(`${path}/${child}`))
          : path === 'Documents' && occupiedFolders.has(child)
            ? Promise.resolve(dir(`${path}/${child}`))
            : Promise.reject(new DOMException('missing', 'NotFoundError')),
      getFileHandle: (file: string) =>
        Promise.resolve({
          createWritable: () =>
            Promise.resolve({ write: () => Promise.resolve(files.push(`${path}/${file}`)).then(() => undefined), close: () => Promise.resolve() }),
        }),
    });
    const open = vi.fn();

    beforeEach(() => {
      files.length = 0;
      occupiedFolders.clear();
      open.mockReset();
      vi.stubGlobal('open', open);
      // A real template: Cicero loads it to export it.
      useAppStore.setState({
        templateMarkdown: latePayment.TEMPLATE,
        modelCto: latePayment.MODEL,
        data: JSON.stringify(latePayment.DATA),
        editorLogicTs: latePayment.LOGIC,
        requestJson: '',
      });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
    });

    it('builds unquoted commands for slug folder names', () => {
      expect(buildSavedFolderCommands('my-template-2')).toEqual({
        vscode: 'code my-template-2',
        powershell: {
          claude: 'cd -LiteralPath my-template-2; if ($?) { claude }',
        },
        bashZsh: {
          claude: 'cd my-template-2 && claude',
        },
      });
    });

    it('opens the folder picker inside the click, then saves the template there', async () => {
      const picker = vi.fn().mockResolvedValue(dir('Documents'));
      Object.assign(window, { showDirectoryPicker: picker });
      const msg = spyOnMessage();
      render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: 'Save as folder' }));
      // Synchronously from the click, before the archive is built (user activation).
      expect(picker).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(msg.success).toHaveBeenCalled(), SLOW);
      // Saving leaves the editor guidance in the card instead of opening another page.
      expect(open).not.toHaveBeenCalled();
      msg.restore();
      expect(files).toEqual(expect.arrayContaining([
        'Documents/my-template/package.json',
        'Documents/my-template/text/grammar.tem.md',
        'Documents/my-template/model/model.cto',
        'Documents/my-template/AGENTS.md',
        'Documents/my-template/.vscode/extensions.json',
      ]));
    }, 30_000);

    it('writes no request.json for a template without logic, even when the store holds the Counter default', async () => {
      const picker = vi.fn().mockResolvedValue(dir('Documents'));
      Object.assign(window, { showDirectoryPicker: picker });
      const success = vi.spyOn(message, 'success');
      useAppStore.setState({
        logicTs: '',
        editorLogicTs: '',
        requestJson: '{"$class":"org.acme.counter@1.0.0.CounterRequest","increment":1}',
      });
      render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: '1. Save as folder' }));
      await waitFor(() => expect(success).toHaveBeenCalled(), SLOW);
      expect(files.some((file) => file.endsWith('/request.json'))).toBe(false);
      success.mockRestore();
    }, 30_000);

    it('does nothing when the folder picker is closed', async () => {
      const picker = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'));
      Object.assign(window, { showDirectoryPicker: picker });
      const msg = spyOnMessage();
      render(<DeployView />);
      const button = screen.getByRole('button', { name: 'Save as folder' });
      fireEvent.click(button);
      await waitFor(() => expect(picker).toHaveBeenCalled(), SLOW);
      await waitFor(() => expect(button).not.toBeDisabled(), SLOW);
      expect(open).not.toHaveBeenCalled();
      expect(msg.error).not.toHaveBeenCalled();
      expect(msg.success).not.toHaveBeenCalled();
      msg.restore();
    }, 30_000);

    it('downloads a .cta and explains when the browser cannot save folders', async () => {
      URL.createObjectURL = vi.fn(() => 'blob:x');
      URL.revokeObjectURL = vi.fn();
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      render(<DeployView />);
      expect(screen.getByText(/Save as folder works in Chrome or Edge/)).toBeInTheDocument();
      expect(screen.getByText(/Firefox and Safari download a \.cta/)).toBeInTheDocument();
      // Keep the card compact and avoid duplicate role="status" outside the modal.
      expect(screen.queryByRole('status')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'View editor instructions' }));
      const dialog = within(screen.getByRole('dialog'));
      expect(screen.getAllByRole('status')).toHaveLength(1);
      expect(dialog.getByRole('status')).toHaveTextContent(
        'Firefox and Safari cannot open local folders in VS Code Web',
      );
      expect(dialog.getByRole('status')).toHaveTextContent('ZIP archive');
      expect(dialog.queryByRole('link', { name: 'Open VS Code for the Web' })).not.toBeInTheDocument();
      fireEvent.click(dialog.getAllByRole('button', { name: 'Close' })[0]);

      fireEvent.click(screen.getByRole('button', { name: 'Save as folder' }));
      expect(await screen.findByText(DEPLOY.noFolderSupport, undefined, SLOW)).toBeInTheDocument();
      expect(click).toHaveBeenCalled();
      click.mockRestore();
    }, 30_000);

    it('writes nothing when the logic is edited while the folder is being prepared, even if undone', async () => {
      const picker = vi.fn().mockResolvedValue(dir('Documents'));
      Object.assign(window, { showDirectoryPicker: picker });
      const msg = spyOnMessage();
      render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: 'Save as folder' }));
      // The build is still pending: edit, then undo.
      useAppStore.setState({ editorLogicTs: latePayment.LOGIC + '\n// edited' });
      useAppStore.setState({ editorLogicTs: latePayment.LOGIC });
      await waitFor(() => expect(msg.error).toHaveBeenCalledWith(expect.stringMatching(/changed while it was being exported/)), SLOW);
      expect(files).toEqual([]);
      msg.restore();
    }, 30_000);

    it('downloads nothing in the no-folder fallback when the text changes while it builds', async () => {
      URL.createObjectURL = vi.fn(() => 'blob:x');
      URL.revokeObjectURL = vi.fn();
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      const msg = spyOnMessage();
      render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: 'Save as folder' }));
      useAppStore.setState({ templateMarkdown: latePayment.TEMPLATE + '\nMore.' });
      await waitFor(() => expect(msg.error).toHaveBeenCalledWith(expect.stringMatching(/changed while it was being exported/)), SLOW);
      expect(click).not.toHaveBeenCalled();
      click.mockRestore();
      msg.restore();
    }, 30_000);

    it('refuses malformed data before the folder picker opens', async () => {
      const picker = vi.fn().mockResolvedValue(dir('Documents'));
      Object.assign(window, { showDirectoryPicker: picker });
      const msg = spyOnMessage();
      useAppStore.setState({ data: '{"amount":' });
      render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: 'Save as folder' }));
      await waitFor(() => expect(msg.error).toHaveBeenCalledWith(expect.stringMatching(/data isn't valid JSON/)), SLOW);
      expect(picker).not.toHaveBeenCalled();
      expect(files).toEqual([]);
      msg.restore();
    }, 30_000);

    it('updates selector guidance and copies commands using the actual saved folder name', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText } });
      occupiedFolders.add('my-template');
      Object.assign(window, { showDirectoryPicker: vi.fn().mockResolvedValue(dir('Documents')) });
      const msg = spyOnMessage();

      render(<DeployView />);
      const card = within(screen.getByRole('article', { name: 'Open in an editor' }));
      const selector = card.getByRole('combobox', { name: 'Choose an editor' });
      fireEvent.click(card.getByRole('button', { name: 'View editor instructions' }));
      const dialog = within(screen.getByRole('dialog'));
      const editors = ['VS Code for the Web', 'Desktop VS Code', 'Claude Code'];
      let selectedEditorIndex = 0;
      const chooseEditor = (label: string) => {
        const nextIndex = editors.indexOf(label);
        fireEvent.keyDown(selector, { key: 'Enter', keyCode: 13 });
        for (let index = 0; index < (nextIndex - selectedEditorIndex + editors.length) % editors.length; index += 1) {
          fireEvent.keyDown(selector, { key: 'ArrowDown', keyCode: 40 });
        }
        fireEvent.keyDown(selector, { key: 'Enter', keyCode: 13 });
        selectedEditorIndex = nextIndex;
      };

      expect(dialog.getByRole('status')).toHaveTextContent('Save the template as a folder first');
      expect(dialog.getByRole('status')).toHaveTextContent(
        'In vscode.dev, choose File > Open Folder',
      );
      chooseEditor('Desktop VS Code');
      expect(dialog.getByRole('status')).toHaveTextContent('Save the template as a folder first');
      expect(dialog.getByRole('status')).toHaveTextContent('open it in VS Code');
      expect(dialog.getByRole('status')).toHaveTextContent('File > Open Folder');
      const macOSSummary = dialog.getByText('macOS: code command may need setup');
      expect(macOSSummary).toBeInTheDocument();
      fireEvent.click(macOSSummary);
      expect(dialog.getByText(/Command Palette/)).toHaveTextContent(
        "Shell Command: Install 'code' command in PATH",
      );
      expect(dialog.getByText(/Command Palette/)).toHaveTextContent('Cmd+Shift+P');
      expect(dialog.getByText(/Command Palette/)).toHaveTextContent('File > Open Folder');
      chooseEditor('Claude Code');
      expect(dialog.getByRole('status')).toHaveTextContent('Save the template as a folder first');
      expect(dialog.getByRole('status')).toHaveTextContent('Run claude from a terminal inside the saved folder');
      expect(dialog.getByRole('status').textContent).not.toContain('`');
      expect(dialog.getByRole('status').querySelector('code')?.textContent).toBe('claude');
      expect(dialog.queryByText('macOS: `code` may not be available by default')).not.toBeInTheDocument();
      chooseEditor('VS Code for the Web');
      expect(dialog.getByRole('status')).toHaveTextContent(
        'In vscode.dev, choose File > Open Folder',
      );

      fireEvent.click(card.getByRole('button', { name: 'Save as folder' }));
      const savedGroup = await dialog.findByRole('group', { name: 'Saved folder' });
      expect(card.getByText('Saved')).toBeInTheDocument();
      expect(dialog.getByRole('status')).not.toHaveTextContent('Save the template as a folder first');
      expect(dialog.getByRole('status')).toHaveTextContent(
        'In vscode.dev, choose File > Open Folder and select the saved folder',
      );
      expect(savedGroup).toHaveTextContent('Saved folder: my-template-2 in Documents');
      // VS Code for the Web needs neither a terminal hint nor shell commands.
      expect(savedGroup).not.toHaveTextContent('Open a terminal in');
      expect(savedGroup.querySelectorAll('code')).toHaveLength(0);

      chooseEditor('Desktop VS Code');
      expect(dialog.getByRole('status')).not.toHaveTextContent('Save the template as a folder first');
      expect(dialog.getByRole('status')).toHaveTextContent('Open the saved folder in VS Code (File > Open Folder)');
      const desktopCommands = dialog.getByRole('group', { name: 'Saved folder commands' });
      expect(desktopCommands).toHaveTextContent(
        'Open a terminal in Documents (browsers only share the parent folder name, not its full path) before running the command.',
      );
      expect(within(desktopCommands).queryByRole('group', { name: 'Claude Code commands' })).not.toBeInTheDocument();
      const vscodeGroup = within(desktopCommands).getByRole('group', { name: 'Desktop VS Code command' });
      const vscodeCodes = vscodeGroup.querySelectorAll('code');
      expect(vscodeCodes).toHaveLength(1);
      expect(vscodeCodes[0].textContent).toBe('code my-template-2');
      fireEvent.click(dialog.getByRole('button', { name: 'Copy Desktop VS Code command' }));
      await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('code my-template-2'));
      expect(msg.success).toHaveBeenCalledWith('Desktop VS Code command copied');

      chooseEditor('Claude Code');
      expect(dialog.getByRole('status')).not.toHaveTextContent('Save the template as a folder first');
      expect(dialog.getByRole('status')).toHaveTextContent('Run claude from a terminal inside the saved folder');
      const claudeCommands = dialog.getByRole('group', { name: 'Saved folder commands' });
      expect(within(claudeCommands).queryByRole('group', { name: 'Desktop VS Code command' })).not.toBeInTheDocument();
      const claudeGroup = within(claudeCommands).getByRole('group', { name: 'Claude Code commands' });
      const claudeCodes = claudeGroup.querySelectorAll('code');
      expect(claudeCodes).toHaveLength(2);
      expect(claudeCodes[0].textContent).toBe('cd -LiteralPath my-template-2; if ($?) { claude }');
      expect(claudeCodes[1].textContent).toBe('cd my-template-2 && claude');
      fireEvent.click(dialog.getByRole('button', { name: 'Copy Claude Code command (Windows PowerShell)' }));
      await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(claudeCodes[0].textContent));
      expect(msg.success).toHaveBeenCalledWith('Claude Code (Windows PowerShell) command copied');
      fireEvent.click(dialog.getByRole('button', { name: 'Copy Claude Code command (Bash/Zsh)' }));
      await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(claudeCodes[1].textContent));
      expect(msg.success).toHaveBeenCalledWith('Claude Code (Bash/Zsh) command copied');
      msg.restore();
    }, 30_000);

    it('keeps the saved folder state when leaving Deploy and coming back, and clears it on reset or template switch', async () => {
      useDesignV2Store.setState({ selectedTemplate: 'Consulting Agreement', savedFolder: null });
      Object.assign(window, { showDirectoryPicker: vi.fn().mockResolvedValue(dir('Documents')) });
      const msg = spyOnMessage();

      const savedRevision = currentExportRevision();
      const first = render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: 'Save as folder' }));
      await waitFor(
        () =>
          expect(useDesignV2Store.getState().savedFolder).toEqual({
            name: 'my-template',
            parent: 'Documents',
            revision: savedRevision,
          }),
        SLOW,
      );
      expect(within(screen.getByRole('article', { name: 'Open in an editor' })).getByText('Saved')).toBeInTheDocument();
      first.unmount();

      // Re-mount DeployView (simulates leaving Deploy for another step and coming back).
      render(<DeployView />);
      const card = within(screen.getByRole('article', { name: 'Open in an editor' }));
      expect(card.getByText('Saved')).toBeInTheDocument();
      fireEvent.click(card.getByRole('button', { name: 'View editor instructions' }));
      const dialog = within(screen.getByRole('dialog'));
      expect(dialog.getByRole('status')).not.toHaveTextContent('Save the template as a folder first');
      expect(dialog.getByRole('group', { name: 'Saved folder' })).toHaveTextContent('Saved folder: my-template in Documents');

      // Switching templates clears saved state.
      useDesignV2Store.getState().selectTemplate('Residential Lease');
      expect(useDesignV2Store.getState().savedFolder).toBeNull();
      // Selecting the same template preserves saved state; resetFlow clears it.
      const currentRevision = currentExportRevision();
      useDesignV2Store.getState().setSavedFolder({ name: 'lease', parent: 'Documents', revision: currentRevision });
      useDesignV2Store.getState().selectTemplate('Residential Lease');
      expect(useDesignV2Store.getState().savedFolder).toEqual({
        name: 'lease',
        parent: 'Documents',
        revision: currentRevision,
      });
      useDesignV2Store.getState().resetFlow();
      expect(useDesignV2Store.getState().savedFolder).toBeNull();
      msg.restore();
    }, 30_000);

    it('hides stale Saved status and commands after editing the Text step until saved again', async () => {
      Object.assign(window, { showDirectoryPicker: vi.fn().mockResolvedValue(dir('Documents')) });
      const msg = spyOnMessage();
      const selectDesktopVscode = (cardElement: HTMLElement) => {
        const selector = within(cardElement).getByRole('combobox', { name: 'Choose an editor' });
        fireEvent.keyDown(selector, { key: 'Enter', keyCode: 13 });
        fireEvent.keyDown(selector, { key: 'ArrowDown', keyCode: 40 });
        fireEvent.keyDown(selector, { key: 'Enter', keyCode: 13 });
      };

      const initialRevision = currentExportRevision();
      const first = render(<DeployView />);
      const firstCard = within(screen.getByRole('article', { name: 'Open in an editor' }));
      fireEvent.click(firstCard.getByRole('button', { name: 'Save as folder' }));
      await waitFor(() => expect(firstCard.getByText('Saved')).toBeInTheDocument(), SLOW);
      expect(useDesignV2Store.getState().savedFolder).toEqual({
        name: 'my-template',
        parent: 'Documents',
        revision: initialRevision,
      });
      first.unmount();

      // Simulate leaving Deploy, editing the Text step, and returning to Deploy.
      useAppStore.setState({ templateMarkdown: latePayment.TEMPLATE + '\nEdited.' });
      const editedRevision = currentExportRevision();
      expect(editedRevision).toBeGreaterThan(initialRevision);
      occupiedFolders.add('my-template');

      render(<DeployView />);
      const cardElement = screen.getByRole('article', { name: 'Open in an editor' });
      const card = within(cardElement);
      expect(card.queryByText('Saved')).not.toBeInTheDocument();
      selectDesktopVscode(cardElement);
      fireEvent.click(card.getByRole('button', { name: 'View editor instructions' }));
      const dialog = within(screen.getByRole('dialog'));
      expect(dialog.getByRole('status')).toHaveTextContent('Save the template as a folder first');
      expect(dialog.queryByRole('group', { name: 'Saved folder commands' })).not.toBeInTheDocument();
      expect(dialog.queryByText('code my-template')).not.toBeInTheDocument();

      // Saving again restores Saved status and commands for the new folder.
      fireEvent.click(card.getByRole('button', { name: 'Save as folder' }));
      const commands = await dialog.findByRole('group', { name: 'Saved folder commands' }, SLOW);
      expect(card.getByText('Saved')).toBeInTheDocument();
      expect(useDesignV2Store.getState().savedFolder).toEqual({
        name: 'my-template-2',
        parent: 'Documents',
        revision: editedRevision,
      });
      expect(dialog.getByRole('status')).not.toHaveTextContent('Save the template as a folder first');
      expect(commands).toHaveTextContent('code my-template-2');
      msg.restore();
    }, 30_000);

    it('hides stale Saved status and commands after loading another sample in the classic playground until saved again', async () => {
      const originalRebuild = useAppStore.getState().rebuild;
      useAppStore.setState({ rebuild: vi.fn().mockResolvedValue(undefined) });
      useDesignV2Store.setState({ selectedTemplate: 'Late Payment Penalty', savedFolder: null });
      Object.assign(window, { showDirectoryPicker: vi.fn().mockResolvedValue(dir('Documents')) });
      const msg = spyOnMessage();
      const selectDesktopVscode = (cardElement: HTMLElement) => {
        const selector = within(cardElement).getByRole('combobox', { name: 'Choose an editor' });
        fireEvent.keyDown(selector, { key: 'Enter', keyCode: 13 });
        fireEvent.keyDown(selector, { key: 'ArrowDown', keyCode: 40 });
        fireEvent.keyDown(selector, { key: 'Enter', keyCode: 13 });
      };

      try {
        const initialRevision = currentExportRevision();
        const first = render(<DeployView />);
        const firstCard = within(screen.getByRole('article', { name: 'Open in an editor' }));
        fireEvent.click(firstCard.getByRole('button', { name: 'Save as folder' }));
        await waitFor(() => expect(firstCard.getByText('Saved')).toBeInTheDocument(), SLOW);
        expect(useDesignV2Store.getState().savedFolder).toEqual({
          name: 'my-template',
          parent: 'Documents',
          revision: initialRevision,
        });
        first.unmount();

        // Simulate switching to the classic playground, loading another sample, and returning to Deploy.
        await useAppStore.getState().loadSample(counterLogic.NAME);
        const loadedRevision = currentExportRevision();
        expect(loadedRevision).toBeGreaterThan(initialRevision);

        render(<DeployView />);
        const cardElement = screen.getByRole('article', { name: 'Open in an editor' });
        const card = within(cardElement);
        expect(card.queryByText('Saved')).not.toBeInTheDocument();
        selectDesktopVscode(cardElement);
        fireEvent.click(card.getByRole('button', { name: 'View editor instructions' }));
        const dialog = within(screen.getByRole('dialog'));
        expect(dialog.getByRole('status')).toHaveTextContent('Save the template as a folder first');
        expect(dialog.queryByRole('group', { name: 'Saved folder commands' })).not.toBeInTheDocument();
        expect(dialog.queryByText('code my-template')).not.toBeInTheDocument();

        // Saving again restores Saved status and commands for the newly loaded sample.
        fireEvent.click(card.getByRole('button', { name: 'Save as folder' }));
        const commands = await dialog.findByRole('group', { name: 'Saved folder commands' }, SLOW);
        expect(card.getByText('Saved')).toBeInTheDocument();
        expect(useDesignV2Store.getState().savedFolder).toEqual({
          name: 'counter-contract-with-logic',
          parent: 'Documents',
          revision: loadedRevision,
        });
        expect(dialog.getByRole('status')).not.toHaveTextContent('Save the template as a folder first');
        expect(commands).toHaveTextContent('code counter-contract-with-logic');
      } finally {
        useAppStore.setState({ rebuild: originalRebuild });
        msg.restore();
      }
    }, 30_000);

    it('reports clipboard failures when copying a saved command', async () => {
      Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
      Object.assign(window, { showDirectoryPicker: vi.fn().mockResolvedValue(dir('Documents')) });
      const msg = spyOnMessage();
      render(<DeployView />);
      const card = within(screen.getByRole('article', { name: 'Open in an editor' }));
      fireEvent.click(card.getByRole('button', { name: 'Save as folder' }));
      await waitFor(() => expect(card.getByText('Saved')).toBeInTheDocument(), SLOW);

      const selector = card.getByRole('combobox', { name: 'Choose an editor' });
      fireEvent.keyDown(selector, { key: 'Enter', keyCode: 13 });
      fireEvent.keyDown(selector, { key: 'ArrowDown', keyCode: 40 });
      fireEvent.keyDown(selector, { key: 'Enter', keyCode: 13 });

      fireEvent.click(card.getByRole('button', { name: 'View editor instructions' }));
      const dialog = within(screen.getByRole('dialog'));
      await dialog.findByRole('group', { name: 'Saved folder commands' });

      fireEvent.click(dialog.getByRole('button', { name: 'Copy Desktop VS Code command' }));
      await waitFor(() => expect(msg.error).toHaveBeenCalledWith(DEPLOY.commandCopyFailed));
      msg.restore();
    }, 30_000);
  });

  describe('Download template archive', () => {
    const saved: { blob: Blob; fileName: string }[] = [];
    let click: { mockRestore: () => void };

    beforeEach(() => {
      saved.length = 0;
      const blobs = new Map<string, Blob>();
      // jsdom has no object URLs: record each Blob under a made-up one.
      URL.createObjectURL = vi.fn((blob: Blob) => {
        const url = `blob:test/${blobs.size}`;
        blobs.set(url, blob);
        return url;
      });
      URL.revokeObjectURL = vi.fn();
      click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        saved.push({ blob: blobs.get(this.href)!, fileName: this.download });
      });
      useAppStore.setState({
        sampleName: latePayment.NAME,
        templateMarkdown: latePayment.TEMPLATE,
        modelCto: latePayment.MODEL,
        logicTs: latePayment.LOGIC,
        editorLogicTs: latePayment.LOGIC + '\n// edited',
        data: JSON.stringify(latePayment.DATA),
        requestJson: '',
      });
    });
    afterEach(() => click.mockRestore());

    const download = async () => {
      render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: 'Download .cta' }));
      await waitFor(() => expect(saved).toHaveLength(1), SLOW);
      const buffer = await new Promise<ArrayBuffer>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.readAsArrayBuffer(saved[0].blob);
      });
      const JSZip = (await import('jszip')).default;
      return { fileName: saved[0].fileName, zip: await JSZip.loadAsync(buffer) };
    };

    it('saves a .cta named after the sample, with the text, model and the edited logic', async () => {
      const { fileName, zip } = await download();
      expect(fileName).toBe('late-payment-penalty-with-logic.cta');
      expect(await zip.file('text/grammar.tem.md')!.async('string')).toBe(latePayment.TEMPLATE);
      expect(await zip.file('model/model.cto')!.async('string')).toBe(latePayment.MODEL);
      expect(await zip.file('logic/logic.ts')!.async('string')).toBe(latePayment.LOGIC + '\n// edited');
    }, 30_000);

    it('downloads nothing when the request is edited while the archive builds, even if undone', async () => {
      const msg = spyOnMessage();
      render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: 'Download .cta' }));
      // The build is still pending: edit, then undo.
      useAppStore.setState({ requestJson: '{"$class":"x"}' });
      useAppStore.setState({ requestJson: '' });
      await waitFor(() => expect(msg.error).toHaveBeenCalledWith(expect.stringMatching(/changed while it was being exported/)), SLOW);
      expect(saved).toHaveLength(0);
      msg.restore();
    }, 30_000);

    it('refuses a malformed Simulate request rather than leaving it out', async () => {
      useAppStore.setState({ requestJson: '{"$class":' });
      const msg = spyOnMessage();
      render(<DeployView />);
      fireEvent.click(screen.getByRole('button', { name: 'Download .cta' }));
      await waitFor(() => expect(msg.error).toHaveBeenCalledWith(expect.stringMatching(/Simulate request isn't valid JSON/)), SLOW);
      expect(saved).toHaveLength(0);
      msg.restore();
    }, 30_000);

    it('leaves logic out of a template without logic', async () => {
      useAppStore.setState({ logicTs: '', editorLogicTs: '' });
      const { zip } = await download();
      expect(zip.file('logic/logic.ts')).toBeNull();
    }, 30_000);

    it('leaves request.json out of a template without logic, even when the store holds the Counter default', async () => {
      useAppStore.setState({
        logicTs: '',
        editorLogicTs: '',
        requestJson: '{\n  "$class": "org.acme.counter@1.0.0.CounterRequest",\n  "increment": 1\n}',
      });
      const { zip } = await download();
      expect(zip.file('request.json')).toBeNull();
    }, 30_000);
  });
});
