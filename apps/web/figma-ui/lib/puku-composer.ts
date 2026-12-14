export interface PukuComposer {
  draft: string;
  pending?: string;
  failed?: { text: string; reason: string };
}

type Action =
  | { type: "edit"; value: string }
  | { type: "send"; text: string; fromDraft: boolean }
  | { type: "failed"; reason: string }
  | { type: "answered" };

export function pukuComposer(state: PukuComposer, action: Action): PukuComposer {
  switch (action.type) {
    case "edit":
      return { ...state, draft: action.value };
    case "send":
      // Suggestions and retries belong to the conversation, not the text being edited.
      return { draft: action.fromDraft ? "" : state.draft, pending: action.text };
    case "failed":
      if (!state.pending) return state;
      return { draft: state.draft, failed: { text: state.pending, reason: action.reason } };
    case "answered":
      return { draft: state.draft };
  }
}
