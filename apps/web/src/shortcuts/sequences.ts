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

type ReadContext = (
  target: EventTarget | null,
  palette?: boolean,
) => ShortcutMatchContext | undefined;
const chatContexts = new WeakMap<Window, ReadContext>();

export function registerSequenceContext(view: Window, read: ReadContext) {
  chatContexts.set(view, read);
  return () => {
    if (chatContexts.get(view) === read) chatContexts.delete(view);
  };
}

export function readPaletteChatContext(view: Window, target: EventTarget | null) {
  return chatContexts.get(view)?.(target, true);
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
  let release: ((event: KeyboardEvent) => void) | undefined;
  const replayed = new WeakSet<KeyboardEvent>();

  const cancel = () => {
    if (!pending) return;
    view.clearTimeout(timer);
    release = undefined;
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
    const matches: ResolvedKeybindingRule[] = [];
    const held: ResolvedKeybindingRule[] = [];
    for (const rule of pending?.candidates ?? sequences) {
      const steps = shortcutSteps(rule.shortcut);
      const step = steps[depth];
      if (!step) continue;
      if (matcher.matches(step)) {
        matches.push(rule);
        continue;
      }
      const prefix = steps[0];
      if (!depth || !prefix || !matcher.keys.has(step.key)) continue;
      const mac = isMacPlatform(view.navigator.platform);
      if (
        matcher.matches({
          ...step,
          metaKey: step.metaKey || (event.metaKey && (prefix.metaKey || (mac && prefix.modKey))),
          ctrlKey: step.ctrlKey || (event.ctrlKey && (prefix.ctrlKey || (!mac && prefix.modKey))),
          altKey: step.altKey || (event.altKey && prefix.altKey),
          shiftKey: step.shiftKey || (event.shiftKey && prefix.shiftKey),
        })
      )
        held.push(rule);
    }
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
    const enabled = (rule: ResolvedKeybindingRule) => matchesWhenClause(rule.whenAst, context);
    const exact = matches.filter(enabled);
    const active = exact.length ? exact : held.filter(enabled);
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
    const standalone =
      complete ||
      (!depth &&
        current.some(
          (rule) =>
            enabled(rule) &&
            shortcutSteps(rule.shortcut).length === 1 &&
            matcher.matches(rule.shortcut),
        ));
    release = (up) => {
      // macOS may omit the letter's keyup while Command is held.
      const releasedModifier =
        (event.metaKey && up.key === "Meta") ||
        (event.ctrlKey && up.key === "Control") ||
        (event.altKey && up.key === "Alt") ||
        (event.shiftKey && up.key === "Shift");
      if (!releasedModifier && !(event.code ? up.code === event.code : up.key === event.key))
        return;
      release = undefined;
      timer = view.setTimeout(
        () => {
          cancel();
          if (readBindings() === current && (complete || !depth)) replay(event, complete);
        },
        standalone ? 1000 : 3000,
      );
    };
  };
  const keyup = (event: KeyboardEvent) => release?.(event);
  view.addEventListener("keydown", keydown, true);
  view.addEventListener("keyup", keyup, true);
  view.addEventListener("blur", cancel);
  view.addEventListener("focusin", cancel, true);
  view.addEventListener("pointerdown", cancel, true);
  return () => {
    cancel();
    view.removeEventListener("keydown", keydown, true);
    view.removeEventListener("keyup", keyup, true);
    view.removeEventListener("blur", cancel);
    view.removeEventListener("focusin", cancel, true);
    view.removeEventListener("pointerdown", cancel, true);
  };
}
