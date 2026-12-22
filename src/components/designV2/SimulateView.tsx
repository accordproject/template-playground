import { useMemo, useState } from "react";
import { Button, Dropdown, Modal, Tabs, message, type MenuProps } from "antd";
import JSONEditor from "../../editors/JSONEditor";
import ObligationsList from "../ObligationsList";
import useAppStore, { type LogicExecutionResult } from "../../store/store";
import useDesignV2Store from "../../store/designV2Store";
import { usePendingLogic } from "./useCompileOnArrival";
import { STEP_ID } from "../../types/designV2.types";
import { SIMULATE } from "./constants";
import { pretty, runStats, runSummary } from "./simulateRuns";
import { parseExecutionInputs } from "../../utils/executionInputs";

/*
 * Step 5: Simulate.
 *
 *   ┌ runs (46%) ───────────────┬ selected run (54%) ─────────────┐
 *   │ Simulate  [3 runs · 2 ok] │ #2  increment 2 → "…"   ✓ ok    │
 *   │ init  contract initialised│ ┌ Request ─────────────────────┐│
 *   │ #1    increment 1 → …     │ │ { "$class": …, "increment" }  ││
 *   │ #2    increment 2 → …  ●  │ ├ Response · State · Events ───┤│
 *   │ #3    increment 9 — threw │ │ { "message": … }              ││
 *   │ ┌ Send a message ─ reuse #2 ┐│ └───────────────────────────────┘│
 *   │ │ { … }          ▶ Send  ││                                  │
 *   └───────────────────────────┴─────────────────────────────────┘
 *
 * The logic is compiled before this step opens (see useCompileOnArrival.ts:
 * a compile error keeps the user on Logic), so the only thing that can be
 * missing here is the logic itself — a dialog says so and points at Logic.
 * Execution itself is the legacy runner's: initContract / triggerContract in
 * src/store/store.ts run inside the SandboxFrame and append to
 * executionHistory. This view only renders that history and the request
 * editor (the same JSONEditor the legacy ContractRequestEditor uses). The
 * Response / State / Events tabs mirror the legacy ContractExecutionTabs,
 * with ObligationsList rendering the events, but per run instead of only
 * the latest one. The selected run lives in useDesignV2Store so it survives
 * step changes.
 */

const RunChip = ({ run }: { run: LogicExecutionResult }) => (
  <span className={`nd-run-id ${run.error ? "nd-run-id-failed" : ""}`}>{run.id}</span>
);

const RunStatus = ({ run }: { run: LogicExecutionResult }) => (
  <span className={`nd-run-status ${run.error ? "nd-run-status-failed" : "nd-run-status-ok"}`}>
    {run.error ? SIMULATE.status.failed : SIMULATE.status.ok}
  </span>
);

interface RunRowProps {
  run: LogicExecutionResult;
  active: boolean;
  onSelect: () => void;
}

const RunRow = ({ run, active, onSelect }: RunRowProps) => (
  <button
    type="button"
    className={`nd-run ${active ? "nd-run-active" : ""} ${run.error ? "nd-run-failed" : ""}`}
    aria-pressed={active}
    onClick={onSelect}
  >
    <RunChip run={run} />
    <span className="nd-run-summary">{runSummary(run)}</span>
    <RunStatus run={run} />
  </button>
);

interface RunDetailProps {
  run: LogicExecutionResult;
  busy: boolean;
  isTemplateStateful: boolean;
  onRerun: () => void;
  onOpenLogic: () => void;
}

/**
 * A run's JSON (message, response, state) in a read-only Monaco JSON editor,
 * as in the legacy runner, so it is highlighted and foldable like the
 * request editor. Each pane has its own id: it names the editor's model.
 */
const JsonView = ({ id, value }: { id: string; value: string }) => (
  <div className="nd-sim-json">
    <JSONEditor id={id} value={value} readOnly />
  </div>
);

/** Right-hand column: the run's request on top, then Response / State after / Events tabs. */
const RunDetail = ({ run, busy, isTemplateStateful, onRerun, onOpenLogic }: RunDetailProps) => {
  const [copied, setCopied] = useState(false);
  const copyRequest = async () => {
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(pretty(run.request));
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      void message.error(SIMULATE.copyFailed);
    }
  };

  const failed = run.error !== null;
  // A contract state is meaningful only if it is non-empty.
  // Empty state objects ({}) produced by stateless triggers or empty inits should display the noState message.
  const hasState = Boolean(run.stateAfter && Object.keys(run.stateAfter).length > 0);
  const tabs = [
    {
      key: "response",
      label: failed ? SIMULATE.errorTab : SIMULATE.response,
      children: failed ? (
        <div className="nd-sim-error">
          <span className="nd-sim-error-message">{run.error}</span>
          <span className="nd-mono nd-sim-error-at">
            {run.stage === "parse" ? SIMULATE.notSent : SIMULATE.thrownIn(run.method)}
          </span>
          <Button type="link" size="small" className="nd-sim-error-link" onClick={onOpenLogic}>
            {SIMULATE.openTrigger}
          </Button>
        </div>
      ) : (
        <JsonView id="simulate-response" value={pretty(run.response)} />
      ),
    },
    {
      key: "state",
      label: SIMULATE.stateAfter,
      children: (
        <div className="nd-sim-tab-body">
          {failed && <div className="nd-sim-note">{SIMULATE.stateUnchanged}</div>}
          {hasState ? (
            <JsonView id="simulate-state" value={pretty(run.stateAfter)} />
          ) : (
            <pre className="nd-sim-code">
              {isTemplateStateful ? SIMULATE.noState : SIMULATE.noStateStateless}
            </pre>
          )}
        </div>
      ),
    },
    {
      key: "events",
      label: SIMULATE.eventsTab(run.events.length),
      children: (
        <div className="nd-sim-events">
          <ObligationsList eventsJson={pretty(run.events)} />
        </div>
      ),
    },
  ];

  return (
    <div className="nd-sim-detail">
      <div className="nd-sim-detail-head">
        <RunChip run={run} />
        <span className="nd-sim-detail-summary">{runSummary(run)}</span>
        <RunStatus run={run} />
        <Button type="link" size="small" onClick={onRerun} disabled={busy}>
          {SIMULATE.rerun}
        </Button>
      </div>

      <section className="nd-sim-pane" aria-label={SIMULATE.request}>
        <div className="nd-sim-pane-head">
          <span className="nd-sim-pane-title">{SIMULATE.request}</span>
          <span className="nd-mono nd-muted">{SIMULATE.json}</span>
          <span className="nd-spacer" />
          <Button type="link" size="small" onClick={() => void copyRequest()}>
            {copied ? SIMULATE.copied : SIMULATE.requestActions}
          </Button>
        </div>
        <JsonView id="simulate-message" value={pretty(run.request)} />
      </section>

      <section
        className={`nd-sim-pane nd-sim-pane-tabs ${failed ? "nd-sim-pane-failed" : "nd-sim-pane-ok"}`}
        aria-label={SIMULATE.resultLabel}
      >
        {/* Remount on run change so the tabs go back to Response */}
        <Tabs key={run.id} size="small" items={tabs} className="nd-sim-tabs" />
      </section>
    </div>
  );
};

/** Step 5: Simulate — runs list, request editor and the selected run's request / result. */
const SimulateView = () => {
  const compiledLogicJs = useAppStore((s) => s.compiledLogicJs);
  const history = useAppStore((s) => s.executionHistory);
  const isTemplateStateful = useAppStore((s) => s.isTemplateStateful);
  const isContractInitialized = useAppStore((s) => s.isContractInitialized);
  const isExecuting = useAppStore((s) => s.isExecuting);
  const requestJson = useAppStore((s) => s.requestJson);
  const setRequestJson = useAppStore((s) => s.setRequestJson);
  const initContract = useAppStore((s) => s.initContract);
  const resetExecution = useAppStore((s) => s.resetExecution);
  const triggerContract = useAppStore((s) => s.triggerContract);
  const data = useAppStore((s) => s.data);

  const selectedRunId = useDesignV2Store((s) => s.selectedRunId);
  const selectRun = useDesignV2Store((s) => s.selectRun);
  const setView = useDesignV2Store((s) => s.setView);

  const [modal, modalContext] = Modal.useModal();
  const [blockedDismissed, setBlockedDismissed] = useState(false);

  const compiled = Boolean(compiledLogicJs);
  const noLogic = usePendingLogic() === null;
  const stats = runStats(history);
  const selected = history.find((run) => run.id === selectedRunId) ?? history[history.length - 1] ?? null;
  const canSend = !isTemplateStateful || isContractInitialized;
  // The same check the store makes before init() and trigger(): invalid data stops both
  const dataInvalid = useMemo(() => Boolean(parseExecutionInputs({ data }).failed), [data]);
  const triggerRuns = history.filter((run) => run.method === "trigger");
  const lastTrigger = triggerRuns[triggerRuns.length - 1];

  const openLogic = () => setView(STEP_ID.logic);

  const restart = () => {
    const startNewContract = async () => {
      if (isTemplateStateful) {
        await initContract();
      } else {
        resetExecution();
      }
      selectRun(null);
    };

    if (!isContractInitialized && history.length === 0) {
      void startNewContract();
      return;
    }

    void modal.confirm({
      title: SIMULATE.restartConfirm.title,
      content: SIMULATE.restartConfirm.content,
      okText: SIMULATE.restartConfirm.okText,
      cancelText: SIMULATE.restartConfirm.cancelText,
      okButtonProps: { danger: true },
      onOk: startNewContract,
    });
  };

  const send = async () => {
    await triggerContract();
    selectRun(null);
  };

  const rerun = async (run: LogicExecutionResult) => {
    if (run.method === "init") {
      restart();
      return;
    }
    setRequestJson(pretty(run.request));
    await send();
  };

  const reuseItems: MenuProps["items"] = triggerRuns.map((run) => ({
    key: run.id,
    label: `${run.id} · ${runSummary(run)}`,
    onClick: () => setRequestJson(pretty(run.request)),
  }));

  return (
    <div className="nd-view nd-view-simulate">
      {modalContext}
      <div className="nd-sim-runs">
        <div className="nd-sim-head">
          <h1>{SIMULATE.title}</h1>
          <span className="nd-badge nd-badge-grey">{SIMULATE.stats(stats.runs, stats.ok, stats.failed)}</span>
          <span className="nd-spacer" />
          <Button
            size="small"
            onClick={() => { void restart(); }}
            disabled={!compiled || isExecuting || (isTemplateStateful && dataInvalid)}
            title={isTemplateStateful ? (dataInvalid ? SIMULATE.invalidData : SIMULATE.restartHint) : SIMULATE.restartHintStateless}
          >
            {SIMULATE.restart}
          </Button>
        </div>

        <div className="nd-sim-list">
          {history.length === 0 ? (
            <div className="nd-sim-empty" role="status">
                <span>
                    {isTemplateStateful
                        ? SIMULATE.noRuns
                        : SIMULATE.noRunsStateless}
                </span>

                {isTemplateStateful && (
                    <Button
                        type="primary"
                        ghost
                        size="small"
                        onClick={() => { void restart(); }}
                        disabled={!compiled || isExecuting || dataInvalid}
                        title={dataInvalid ? SIMULATE.invalidData : undefined}
                    >
                        {SIMULATE.init}
                    </Button>
                )}
            </div>
          ) : (
            <div className="nd-sim-run-list" role="list" aria-label={SIMULATE.runsLabel}>
              {history.map((run) => (
                <div key={run.id} role="listitem">
                  <RunRow
                    run={run}
                    active={selected?.id === run.id}
                    onSelect={() => selectRun(run.id)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="nd-card nd-sim-request">
          <div className="nd-card-head nd-card-head-bordered">
            <span className="nd-card-title-strong">{SIMULATE.newRequest}</span>
            <span className="nd-mono nd-muted">{SIMULATE.json}</span>
            <span className="nd-spacer" />
            {lastTrigger && (
              <Dropdown menu={{ items: reuseItems }} trigger={["click"]} placement="bottomRight">
                <Button type="text" size="small" aria-label={SIMULATE.reuseMenuLabel}>
                  {SIMULATE.reuse(lastTrigger.id)}
                </Button>
              </Dropdown>
            )}
          </div>
          {dataInvalid && (
            <div className="nd-sim-note" role="note">
              {SIMULATE.invalidData}{" "}
              <Button type="link" size="small" onClick={() => setView(STEP_ID.modelData)}>
                {SIMULATE.openData}
              </Button>
            </div>
          )}
          <div className="nd-sim-request-body">
            <div className="nd-sim-request-editor">
              <JSONEditor id="request" value={requestJson} onChange={(val) => setRequestJson(val || "")} />
            </div>
            <Button
              type="primary"
              onClick={() => { void send(); }}
              loading={isExecuting}
              disabled={!compiled || !canSend || isExecuting || dataInvalid}
              title={dataInvalid ? SIMULATE.invalidData : compiled && !canSend ? SIMULATE.sendHintNoInit : undefined}
            >
              {SIMULATE.send}
            </Button>
          </div>
        </div>
      </div>

      {selected ? (
        <RunDetail
          key={selected.id}
          run={selected}
          busy={isExecuting}
          isTemplateStateful={isTemplateStateful}
          onRerun={() => { void rerun(selected); }}
          onOpenLogic={openLogic}
        />
      ) : (
        <div className="nd-sim-detail nd-sim-detail-empty">{SIMULATE.noSelection}</div>
      )}

      <Modal
        open={noLogic && !blockedDismissed}
        closable={false}
        maskClosable={false}
        width={440}
        title={
          <span className="nd-blocked-title">
            <span className="nd-blocked-icon" aria-hidden="true">⚠</span>
            {SIMULATE.blocked.title}
          </span>
        }
        footer={[
          <Button key="stay" onClick={() => setBlockedDismissed(true)}>
            {SIMULATE.blocked.stay}
          </Button>,
          <Button key="jump" type="primary" onClick={openLogic}>
            {SIMULATE.blocked.openLogic}
          </Button>,
        ]}
      >
        <p className="nd-blocked-body">{SIMULATE.blocked.body}</p>
      </Modal>
    </div>
  );
};

export default SimulateView;
