import { TYPE_TO_FOCUS_FLOATING_LAYER_SELECTOR } from "../components/chat/composerFocusRedirect";
import { isContextMenuOpen } from "../contextMenuFallback";
import { isEditableFocused } from "../lib/editableFocus";
import { eventDocument } from "../lib/ownerWindow";
import { isPreviewFocused } from "../lib/previewFocus";
import { isTerminalFocused } from "../lib/terminalFocus";
import { isModelPickerOpen } from "../modelPickerVisibility";

export function canRunWorkspaceAction(event: KeyboardEvent) {
  const doc = eventDocument(event);
  return (
    !event.isComposing &&
    event.keyCode !== 229 &&
    !isTerminalFocused(doc) &&
    !isPreviewFocused(doc) &&
    (!isEditableFocused(event.target) ||
      ((event.metaKey || event.ctrlKey || (event.key.length > 1 && event.key.includes(" "))) &&
        doc.activeElement?.getAttribute("data-testid") === "composer-editor")) &&
    !isContextMenuOpen() &&
    !isModelPickerOpen(doc) &&
    !doc.querySelector(TYPE_TO_FOCUS_FLOATING_LAYER_SELECTOR)
  );
}
