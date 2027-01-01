import { Button } from "antd";
import useAppStore from "../../store/store";
import { FIRST_STEP, LAST_STEP, STEP_ID, type DesignV2View } from "../../types/designV2.types";
import { FOOTER } from "./constants";
import { runStats } from "./simulateRuns";

/*
 * The store keeps compiler diagnostics and run failures in one list,
 * compilationErrors, and marks run failures with this prefix (#1200).
 * Mirrors RUN_ERROR_PREFIX in src/webmcp/tools.ts.
 */
const RUN_ERROR_PREFIX = "Execution Error: ";

interface FooterProps {
  view: DesignV2View;
  onBack: () => void;
  onNext: () => void;
}

/**
 * Bottom bar: problems pill on the left, Back / Next on the right (kept
 * together in `.nd-footer-nav`, so on a narrow screen they wrap as a pair).
 * The pill mirrors the app store: green "no problems", or a red "✕ error"
 * followed by the store's full message — `error` from the rebuild, or the
 * first compilation error on the Logic and Simulate steps (the logic is
 * compiled when Simulate opens; there is no compile button). On Simulate
 * the pill counts the failed runs instead ("✕ 1 failed run · run #3") when
 * there is no rebuild error or logic compile error.
 */
const Footer = ({ view, onBack, onNext }: FooterProps) => {
  const rebuildError = useAppStore((s) => s.error);
  const compilationErrors = useAppStore((s) => s.compilationErrors);
  const isCompiling = useAppStore((s) => s.isCompiling);
  const executionHistory = useAppStore((s) => s.executionHistory);
  const canBack = view !== FIRST_STEP;
  const canNext = view !== LAST_STEP;
  const isLogic = view === STEP_ID.logic;
  const isSimulate = view === STEP_ID.simulate;
  const showCompilation = isLogic || isSimulate;
  const compileError = showCompilation
    ? compilationErrors.find((e) => !e.message.startsWith(RUN_ERROR_PREFIX))?.message
    : undefined;
  const fallbackCompilationError = showCompilation ? compilationErrors[0]?.message : undefined;
  const runs = runStats(executionHistory);
  const failedRuns = isSimulate && runs.lastFailedId ? FOOTER.failedRuns(runs.failed, runs.lastFailedId) : undefined;
  // Rebuild errors and real logic compile errors outrank Simulate's failed-run
  // pill so they are never hidden; "Execution Error: ..." entries stay behind
  // failedRuns so the concise run summary is preserved (#1200).
  const error = rebuildError ?? compileError ?? (failedRuns ? undefined : fallbackCompilationError);

  return (
    <footer className="nd-footer">
      {error ? (
        <div className="nd-problem" role="status" aria-label={FOOTER.problemLabel}>
          <span className="nd-problem-pill nd-problem-pill-err">{FOOTER.problem}</span>
          <span className="nd-problem-text" title={error}>{error}</span>
        </div>
      ) : failedRuns ? (
        <span className="nd-problem-pill nd-problem-pill-err" role="status">{failedRuns}</span>
      ) : (
        <span className="nd-problem-pill nd-problem-pill-ok" role="status">{FOOTER.noProblems}</span>
      )}
      {/* Back and Next stay together on the right, even when a narrow footer wraps. */}
      <div className="nd-footer-nav">
        {canBack && (
          <Button type="text" onClick={onBack}>
            {FOOTER.back}
          </Button>
        )}
        {canNext && (
          <Button type="primary" size="large" onClick={onNext} loading={isCompiling}>
            {FOOTER.next}
          </Button>
        )}
      </div>
    </footer>
  );
};

export default Footer;
