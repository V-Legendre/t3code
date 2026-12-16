import { QUESTION_SELECT_COMMANDS, type ResolvedKeybindingsConfig } from "@t3tools/contracts";
import { isMacPlatform, shortcutSteps } from "@t3tools/shared/keybindings";
import { resolveShortcutCommand } from "../../keybindings";

export function questionBindings(
  bindings: ResolvedKeybindingsConfig,
  count: number,
  composerFocus: boolean,
) {
  return bindings.filter(({ command, shortcut }) => {
    if (!command.startsWith("question.select")) return true;
    if (
      Number(command.slice(-1)) > count ||
      shortcutSteps(shortcut).length !== 1 ||
      shortcut.key === "escape"
    )
      return false;
    return (
      !composerFocus || shortcut.modKey || shortcut.metaKey || shortcut.ctrlKey || shortcut.altKey
    );
  });
}

export function questionContext(composerFocus: boolean) {
  return { questionActive: true, composerFocus, editableFocus: composerFocus };
}

export function questionOptionIndex(
  event: KeyboardEvent,
  bindings: ResolvedKeybindingsConfig,
  composerFocus: boolean,
) {
  if (event.isComposing || event.keyCode === 229 || event.key === "Escape") return -1;
  if (event.altKey && !event.metaKey && !event.ctrlKey) {
    // Windows Alt+numpad enters character codes; Mac Option can type ASCII such as # or [.
    if (event.code.startsWith("Numpad")) return -1;
    if (isMacPlatform(navigator.platform) && /^[!-/:-~]$/.test(event.key)) return -1;
  }
  // AZERTY types digits with Shift. Don't take the unshifted symbol at the same position.
  const bare = !event.altKey && !event.metaKey && !event.ctrlKey;
  const input =
    bare && /^[1-9]$/.test(event.key)
      ? { key: event.key, metaKey: false, altKey: false, ctrlKey: false, shiftKey: false }
      : event;
  if (bare && /^Digit[1-9]$/.test(event.code) && !/^[1-9]$/.test(event.key)) return -1;
  const command = resolveShortcutCommand(input, bindings, {
    context: questionContext(composerFocus),
  });
  return QUESTION_SELECT_COMMANDS.findIndex((candidate) => candidate === command);
}
