import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  ReactNode,
} from "react";
import type { FormattingState } from "../utils/markdownFormattingState";

export interface MarkdownEditorCommands {
  toggleBold: () => void;
  toggleItalic: () => void;
  insertLink: () => void;
  toggleHeading1: () => void;
  toggleHeading2: () => void;
  toggleHeading3: () => void;
  toggleUnorderedList: () => void;
  toggleOrderedList: () => void;
  insertImage: () => void;
}

interface MarkdownEditorContextType {
  commands: MarkdownEditorCommands | undefined;
  setCommands: (commands: MarkdownEditorCommands | undefined) => void;
  formattingState: FormattingState;
  setFormattingState: (formattingState: FormattingState) => void;
}

const MarkdownEditorContext = createContext<MarkdownEditorContextType | undefined>(
  undefined
);

function areFormattingStatesEqual(
  left: FormattingState,
  right: FormattingState
): boolean {
  return (
    left.heading1 === right.heading1 &&
    left.heading2 === right.heading2 &&
    left.heading3 === right.heading3 &&
    left.unorderedList === right.unorderedList &&
    left.orderedList === right.orderedList
  );
}

export const MarkdownEditorProvider = ({ children }: { children: ReactNode }) => {
  const [commands, setCommands] = useState<MarkdownEditorCommands | undefined>(
    undefined
  );
  const [formattingState, setFormattingState] = useState<FormattingState>({
    heading1: "unavailable",
    heading2: "unavailable",
    heading3: "unavailable",
    unorderedList: "unavailable",
    orderedList: "unavailable",
  });
  const publishFormattingState = useCallback(
    (nextFormattingState: FormattingState) => {
      setFormattingState((currentFormattingState) =>
        areFormattingStatesEqual(currentFormattingState, nextFormattingState)
          ? currentFormattingState
          : nextFormattingState
      );
    },
    []
  );
  const contextValue = useMemo(
    () => ({
      commands,
      setCommands,
      formattingState,
      setFormattingState: publishFormattingState,
    }),
    [commands, formattingState, publishFormattingState]
  );

  return (
    <MarkdownEditorContext.Provider
      value={contextValue}
    >
      {children}
    </MarkdownEditorContext.Provider>
  );
};

export const useMarkdownEditorContext = () => {
  const context = useContext(MarkdownEditorContext);
  if (context === undefined) {
    throw new Error(
      "useMarkdownEditorContext must be used within a MarkdownEditorProvider"
    );
  }
  return context;
};

