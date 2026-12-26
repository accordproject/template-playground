import { create } from "zustand";
import useAppStore, { currentRenderRevision } from "../store/store";
import { pendingLogic } from "../editors/logicSource";
import { ensureLogicCompiles } from "../components/designV2/useCompileOnArrival";

/**
 * The changes the user's agent applied with playground_apply_draft since
 * the user last touched the draft, kept as one change so the user can undo
 * them all from the notice it shows (draftWrites.ts joins each apply to the
 * one before while the draft is as the agent left it).
 *
 * Undo is offered only while the draft is exactly as the agent left it.
 * Once the user (or anything else) changes the text, model or data, the
 * change is forgotten: undoing it then would throw away their edit.
 */

type Field = "text" | "model" | "data";

export interface AgentChange {
  /** The values the changed fields had before the agent wrote them. */
  previous: Partial<Record<Field, string>>;
  /** The fields the agent changed, in draft order. */
  fields: Field[];
  /** currentRenderRevision() right after the change was committed. */
  revision: number;
}

interface AgentChangeState {
  change: AgentChange | null;
}

export const useAgentChangeStore = create<AgentChangeState>(() => ({ change: null }));

export function recordAgentChange(change: AgentChange | null): void {
  useAgentChangeStore.setState({ change });
}

export function dismissAgentChange(): void {
  useAgentChangeStore.setState({ change: null });
}

/**
 * Writes the fields to the store in one update: the committed source and
 * the editor buffer together, as the editors do, so no editor is left
 * showing the old text.
 */
export function commitDraft(edit: Partial<Record<Field, string>>): void {
  useAppStore.setState({
    ...(edit.text !== undefined ? { templateMarkdown: edit.text, editorValue: edit.text } : {}),
    ...(edit.model !== undefined ? { modelCto: edit.model, editorModelCto: edit.model } : {}),
    ...(edit.data !== undefined ? { data: edit.data, editorAgreementData: edit.data } : {}),
  });
}

/**
 * Puts back what the agent's changes replaced and re-renders. Returns
 * false, changing nothing, when there is no change to undo or the draft has
 * moved on since.
 */
export function undoAgentChange(): boolean {
  const { change } = useAgentChangeStore.getState();
  if (!change || currentRenderRevision() !== change.revision) {
    dismissAgentChange();
    return false;
  }
  dismissAgentChange();
  commitDraft(change.previous);
  void useAppStore.getState().rebuild();
  // Putting the old model back invalidates logic compiled against the agent's, as applying it did.
  if (change.previous.model !== undefined && pendingLogic(useAppStore.getState().editorLogicTs) !== null) {
    void ensureLogicCompiles();
  }
  return true;
}

/*
 * Forget the change as soon as the draft moves on. The store's own
 * subscription, registered when store.ts loaded, has already bumped the
 * revision by the time this one runs.
 */
useAppStore.subscribe((state, previous) => {
  const { change } = useAgentChangeStore.getState();
  if (!change) return;
  const sourcesChanged =
    state.templateMarkdown !== previous.templateMarkdown ||
    state.modelCto !== previous.modelCto ||
    state.data !== previous.data;
  if (sourcesChanged && currentRenderRevision() !== change.revision) dismissAgentChange();
});
