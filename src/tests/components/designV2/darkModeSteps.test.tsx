import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import { theme as antdTheme, type ConfigProvider, type ThemeConfig } from 'antd';
import DesignV2Layout from '../../../components/designV2/DesignV2Layout';
import { RAIL, START_SAMPLES } from '../../../components/designV2/constants';
import { V2_PALETTE } from '../../../components/designV2/theme';
import useAppStore from '../../../store/store';
import useDesignV2Store from '../../../store/designV2Store';
import { FIRST_STEP, STEP_ID } from '../../../types/designV2.types';
import * as latePayment from '../../../samples/latePaymentPenalty';

type ConfigProviderProps = ComponentProps<typeof ConfigProvider>;

const configProviderThemes = vi.hoisted(() => [] as ThemeConfig[]);
const monacoStub = vi.hoisted(() => ({
  editor: { defineTheme: vi.fn() },
  languages: {
    register: vi.fn(),
    setLanguageConfiguration: vi.fn(),
    setMonarchTokensProvider: vi.fn(),
  },
}));

vi.mock('antd', async (importOriginal) => {
  const actual = await importOriginal<typeof import('antd')>();
  const { createElement } = await import('react');
  const RecordingConfigProvider = Object.assign(
    (props: ConfigProviderProps) => {
      if (props.theme) configProviderThemes.push(props.theme);
      return createElement(actual.ConfigProvider, props);
    },
    actual.ConfigProvider,
  );
  return { ...actual, ConfigProvider: RecordingConfigProvider };
});

vi.mock('../../../ai-assistant/autocompletion', () => ({
  registerAutocompletion: vi.fn(),
}));

vi.mock('@monaco-editor/react', () => ({
  useMonaco: () => null,
  Editor: ({
    language,
    theme,
    beforeMount,
  }: {
    language?: string;
    theme?: string;
    beforeMount?: (m: unknown) => void;
  }) => {
    beforeMount?.(monacoStub);
    return <div data-testid={`monaco-${language}`} data-theme-name={theme} />;
  },
}));

const renderLayout = () =>
  render(
    <MemoryRouter>
      <DesignV2Layout />
    </MemoryRouter>,
  );

describe('DesignV2Layout — dark mode across steps without visiting Step 2 (#1150)', () => {
  const providedTheme = () => {
    const v2Themes = configProviderThemes.filter(
      (t) => t.token?.fontFamily === V2_PALETTE.fontFamily,
    );
    expect(v2Themes.length).toBeGreaterThan(0);
    return v2Themes[v2Themes.length - 1];
  };

  beforeEach(() => {
    configProviderThemes.length = 0;
    monacoStub.editor.defineTheme.mockClear();

    // Simulate reload (F5) with dark mode already persisted on Step 1 (Template).
    useAppStore.setState({
      backgroundColor: '#121212',
      textColor: '#ffffff',
      loadSample: vi.fn().mockResolvedValue(undefined),
      modelCto: latePayment.MODEL,
      editorModelCto: latePayment.MODEL,
      editorLogicTs: latePayment.LOGIC,
      logicTs: latePayment.LOGIC,
      compiledLogicJs: 'js',
      compiledModelCto: latePayment.MODEL,
      compilationErrors: [],
      isCompiling: false,
      executionHistory: [],
      executionState: '',
    });
    document.documentElement.setAttribute('data-theme', 'dark');
    useDesignV2Store.setState({
      view: FIRST_STEP,
      selectedTemplate: START_SAMPLES[2].name,
      previewOpen: false,
      helpRailOpen: true,
    });
  });

  it(
    'keeps dark theme on Steps 3, 4, and 5 and toggles live without Step 2 mounting',
    async () => {
      renderLayout();

      expect(providedTheme().algorithm).toBe(antdTheme.darkAlgorithm);

      // Jump straight from Step 1 (Template) to Step 3 (Data), skipping Step 2 (Text).
      fireEvent.click(screen.getByRole('button', { name: /Data/ }));
      expect(useDesignV2Store.getState().view).toBe(STEP_ID.modelData);
      expect(screen.queryByTestId('monaco-markdown')).not.toBeInTheDocument();

      const concertoEditor = await screen.findByTestId('monaco-concerto');
      const dataEditor = await screen.findByTestId('monaco-json');
      expect(concertoEditor).toHaveAttribute('data-theme-name', 'darkTheme');
      expect(dataEditor).toHaveAttribute('data-theme-name', 'darkTheme');
      expect(monacoStub.editor.defineTheme).toHaveBeenCalledWith(
        'darkTheme',
        expect.objectContaining({
          base: 'vs-dark',
          colors: expect.objectContaining({
            'editor.background': '#121212',
            'editor.lineHighlightBorder': '#2b3b42',
          }),
        }),
      );

      // Move to Step 4 (Logic) and toggle dark/light mode live.
      fireEvent.click(screen.getByRole('button', { name: /Logic/ }));
      expect(useDesignV2Store.getState().view).toBe(STEP_ID.logic);
      expect(screen.queryByTestId('monaco-markdown')).not.toBeInTheDocument();

      const logicEditor = await screen.findByTestId('monaco-typescript');
      expect(logicEditor).toHaveAttribute('data-theme-name', 'darkTheme');

      fireEvent.click(screen.getByRole('button', { name: RAIL.settings }));
      const darkSwitch = screen.getByRole('switch', { name: 'Toggle dark mode' });

      fireEvent.click(darkSwitch);
      expect(document.documentElement).toHaveAttribute('data-theme', 'light');
      expect(providedTheme().algorithm).toBe(antdTheme.defaultAlgorithm);
      expect(logicEditor).toHaveAttribute('data-theme-name', 'lightTheme');

      fireEvent.click(darkSwitch);
      expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
      expect(providedTheme().algorithm).toBe(antdTheme.darkAlgorithm);
      expect(logicEditor).toHaveAttribute('data-theme-name', 'darkTheme');

      // Move to Step 5 (Simulate) — Step 2 still has never mounted.
      fireEvent.click(screen.getByRole('button', { name: /Simulate/ }));
      await waitFor(() =>
        expect(useDesignV2Store.getState().view).toBe(STEP_ID.simulate),
      );
      expect(screen.queryByTestId('monaco-markdown')).not.toBeInTheDocument();
      expect(providedTheme().algorithm).toBe(antdTheme.darkAlgorithm);
      const simulateRequestEditor = await screen.findByTestId('monaco-json');
      expect(simulateRequestEditor).toHaveAttribute('data-theme-name', 'darkTheme');
    },
    15_000,
  );
});
