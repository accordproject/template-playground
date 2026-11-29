import { Button, message } from "antd";
import useAppStore from "../../store/store";
import TemplateMarkdown from "../../editors/editorsContainer/TemplateMarkdown";
import {
  MarkdownEditorProvider,
  useMarkdownEditorContext,
  type MarkdownEditorCommands,
} from "../../contexts/MarkdownEditorContext";
import type { FormattingStatus } from "../../utils/markdownFormattingState";
import HelpRail, { HelpRailReopen, type ChecklistItem } from "./HelpRail";
import PreviewToggle from "./PreviewToggle";
import PreviewPane from "./PreviewPane";
import useDesignV2Store from "../../store/designV2Store";
import { TEXT } from "./constants";

const getAriaPressed = (
  state: FormattingStatus | undefined
): boolean | "mixed" | undefined => {
  if (state === undefined || state === "unavailable") return undefined;
  if (state === "mixed") return "mixed";
  return state === "active";
};

/**
 * Formatting buttons of the text editor. They call the same commands the
 * legacy toolbar uses (MarkdownEditorContext), so bold / heading / list
 * behave exactly as in the old layout; only the look is new.
 */
const TextToolbar = () => {
  const { commands, formattingState } = useMarkdownEditorContext();
  const formattingStateByCommand: Partial<
    Record<keyof MarkdownEditorCommands, FormattingStatus>
  > = {
    toggleHeading1: formattingState.heading1,
    toggleHeading2: formattingState.heading2,
    toggleUnorderedList: formattingState.unorderedList,
  };
  const run = (key: keyof MarkdownEditorCommands) => () => commands?.[key]();
  return (
    <div className="nd-text-toolbar" role="toolbar" aria-label={TEXT.toolbarLabel}>
      {TEXT.toolbar.map(({ key, label, title, className }) => {
        const state = formattingStateByCommand[key];
        return (
          <Button
            key={key}
            type="text"
            size="small"
            className={className}
            title={title}
            aria-label={title}
            disabled={!commands}
            data-format-state={state}
            aria-pressed={getAriaPressed(state)}
            onClick={run(key)}
          >
            {label}
          </Button>
        );
      })}
    </div>
  );
};

/**
 * Step "Text" — text.md in the TemplateMark editor.
 *
 * The editor is the legacy TemplateMarkdown container, so edits flow through
 * the app store and rebuild the agreement as in the old layout. The status
 * bar mirrors the store's error; the full message is in the footer. The
 * title row carries the Write | Preview switch: this is where the rendered
 * text matters. Preview shows the agreement in the editor's place; the
 * editor stays mounted (only hidden), so its undo history survives.
 */
export const TextView = () => {
  const editorValue = useAppStore((s) => s.editorValue);
  const error = useAppStore((s) => s.error);
  const previewOpen = useDesignV2Store((s) => s.previewOpen);

  const copyText = async () => {
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(editorValue);
      void message.success(TEXT.copied);
    } catch {
      void message.error(TEXT.copyFailed);
    }
  };

  const checklist: ChecklistItem[] = [{ label: TEXT.help.checks.renders, tone: error ? "error" : "done" }];

  return (
    <MarkdownEditorProvider>
      <div className="nd-view nd-view-editor nd-view-text">
        <div className="nd-editor-column">
          <div className="nd-editor-title">
            <div className="nd-editor-icon nd-editor-icon-amber">{TEXT.icon}</div>
            <div className="nd-editor-title-text">
              <h1>{TEXT.title}</h1>
              <p className="nd-editor-subtitle">{TEXT.subtitle}</p>
            </div>
            <PreviewToggle />
            <HelpRailReopen />
          </div>

          {previewOpen && <PreviewPane />}
          <section className="nd-editor-card nd-pane nd-pane-amber" aria-label={TEXT.paneLabel} hidden={previewOpen}>
            <div className="nd-editor-card-head">
              <span className="nd-mono nd-editor-file">{TEXT.file}</span>
              <span className="nd-badge nd-badge-amber">{TEXT.badge}</span>
              <div className="nd-spacer" />
              <TextToolbar />
              <Button type="text" size="small" onClick={() => void copyText()}>
                {TEXT.copy}
              </Button>
            </div>
            <div className="nd-editor-card-body nd-editor-card-body-editor">
              <TemplateMarkdown />
            </div>
            <div className="nd-editor-card-foot" role="status">
              {error ? (
                <span className="nd-status-err" title={error}>{TEXT.error}</span>
              ) : (
                <span className="nd-status-ok">{TEXT.ok}</span>
              )}
            </div>
          </section>
        </div>
        <HelpRail
          checklist={{ title: TEXT.help.checklistTitle, items: checklist }}
          why={TEXT.help.why}
          how={TEXT.help.how}
        />
      </div>
    </MarkdownEditorProvider>
  );
};

export default TextView;
