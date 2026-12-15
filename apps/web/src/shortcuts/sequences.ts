import type { ResolvedKeybindingRule, ResolvedKeybindingsConfig } from "@t3tools/contracts";
import {
  createKeybindingShortcutMatcher,
  isMacPlatform,
  shortcutSteps,
} from "@t3tools/shared/keybindings";
import { isElectron } from "../env";
import { getKeyboardLayoutMap } from "../keyboardLayout";
import { matchesWhenClause, type ShortcutMatchContext } from "../keybindings";
import { isEditableFocused } from "../lib/editableFocus";
import { canRunWorkspaceAction } from "./actionFocus";

type ReadContext = (target: EventTarget | null) => ShortcutMatchContext | undefined;
const chatContexts = new WeakMap<Window, ReadContext>();

export function registerSequenceContext(view: Window, read: ReadContext) {
  chatContexts.set(view, read);
  return () => {
    if (chatContexts.get(view) === read) chatContexts.delete(view);
  };
}

export interface SequenceHint {
  readonly depth: number;
  readonly candidates: ResolvedKeybindingsConfig;
}

const modifiers = new Set(["Meta", "Alt", "Control", "Shift", "AltGraph", "CapsLock"]);

export function installShortcutSequences(
  view: Window,
  readBindings: () => ResolvedKeybindingsConfig,
  show: (hint: SequenceHint | null) => void,
) {
  let bindings: ResolvedKeybindingsConfig | undefined;
  let sequences: ResolvedKeybindingsConfig = [];
  let pending: SequenceHint | null = null;
  let timer: number | undefined;
  const replayed = new WeakSet<KeyboardEvent>();

  const cancel = () => {
    if (!pending) return;
    view.clearTimeout(timer);
    pending = null;
    show(null);
  };

  // Dispatch to the original target so existing window, chat and widget scopes still arbitrate.
  const replay = (source: KeyboardEvent, rule?: ResolvedKeybindingRule) => {
    const event = new KeyboardEvent(
      "keydown",
      rule
        ? { key: rule.shortcut.key, bubbles: true, cancelable: true, composed: true, view }
        : source,
    );
    replayed.add(event);
    source.target?.dispatchEvent(event);
  };

  const keydown = (event: KeyboardEvent) => {
    if (replayed.has(event) || modifiers.has(event.key)) return;
    const current = readBindings();
    if (current !== bindings) {
      cancel();
      bindings = current;
      sequences = current.filter((rule) => shortcutSteps(rule.shortcut).length > 1);
    }
    if (!sequences.length) return;
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) {
      cancel();
      return;
    }
    const depth = pending?.depth ?? 0;
    const matcher = createKeybindingShortcutMatcher(
      event,
      view.navigator.platform,
      getKeyboardLayoutMap(),
    );
    const matches = (pending?.candidates ?? sequences).filter((rule) => {
      const step = shortcutSteps(rule.shortcut)[depth];
      return step && matcher.matches(step);
    });
    if (!pending && (!matches.length || !canRunWorkspaceAction(event))) return;
    const context: ShortcutMatchContext = {
      terminalFocus: false,
      terminalOpen: false,
      previewFocus: false,
      previewOpen: false,
      isMac: isMacPlatform(view.navigator.platform),
      isDesktop: isElectron,
      isWeb: !isElectron,
      editableFocus: isEditableFocused(event.target),
      ...chatContexts.get(view)?.(event.target),
    };
    const active = matches.filter((rule) => matchesWhenClause(rule.whenAst, context));
    if (!pending && !active.length) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    cancel();
    if (depth && event.key === "Escape") return;
    const complete = active.findLast((rule) => shortcutSteps(rule.shortcut).length === depth + 1);
    const candidates = active.filter((rule) => shortcutSteps(rule.shortcut).length > depth + 1);
    if (!candidates.length) {
      if (complete) replay(event, complete);
      return;
    }
    pending = { depth: depth + 1, candidates };
    show(pending);
    timer = view.setTimeout(() => {
      cancel();
      if (readBindings() === current && (complete || !depth)) replay(event, complete);
    }, 1000);
  };
  view.addEventListener("keydown", keydown, true);
  view.addEventListener("blur", cancel);
  view.addEventListener("focusin", cancel, true);
  view.addEventListener("pointerdown", cancel, true);
  return () => {
    cancel();
    view.removeEventListener("keydown", keydown, true);
    view.removeEventListener("blur", cancel);
    view.removeEventListener("focusin", cancel, true);
    view.removeEventListener("pointerdown", cancel, true);
  };
}
