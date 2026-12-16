import type { KeybindingCommand, ResolvedKeybindingsConfig } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { compileResolvedKeybindingsConfig } from "@t3tools/shared/keybindings";
import { fakeTimers } from "../../test/render";
import { installShortcutSequences } from "./sequences";

import {
  dispatchMenuAction,
  hasCommandForKeyDown,
  registerCommands,
  runMainWindowCommand,
  registerMenuAction,
} from "./dispatcher";

function bindings(entries: ReadonlyArray<[string, KeybindingCommand]>): ResolvedKeybindingsConfig {
  return entries.map(([key, command]) => ({
    command,
    shortcut: {
      key,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      modKey: false,
    },
  }));
}

const keybindings = () =>
  bindings([
    ["k", "chat.new"],
    ["j", "chat.newLocal"],
  ]);

function press(key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, cancelable: true, bubbles: true });
  window.dispatchEvent(event);
  return event;
}

describe("command dispatcher", () => {
  it("waits for the longest active shortcut, cancels cleanly and falls back to the palette", () => {
    using _clock = fakeTimers();
    using stack = new DisposableStack();
    const config = compileResolvedKeybindingsConfig([
      { key: "ctrl+k", command: "commandPalette.toggle" },
      { key: "ctrl+k a", command: "thread.archive" },
      { key: "ctrl+k a g", command: "thread.assignGroup" },
      { key: "ctrl+k a g", command: "thread.stop", when: "false" },
      { key: "ctrl+k ctrl+p", command: "pullRequest.openList" },
      { key: "ctrl+k p", command: "thread.archive" },
      { key: "alt+meta+b n", command: "thread.assignGroup" },
    ]);
    const palette = vi.fn();
    const archive = vi.fn();
    const group = vi.fn();
    const prs = vi.fn();
    const hint = vi.fn();
    stack.defer(installShortcutSequences(window, () => config, hint));
    stack.defer(
      registerCommands(
        {
          "commandPalette.toggle": palette,
          "thread.archive": archive,
          "thread.assignGroup": group,
          "pullRequest.openList": prs,
        },
        { keybindings: () => config },
      ),
    );
    const ctrl = (key: string) =>
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key, ctrlKey: true, cancelable: true, bubbles: true }),
      );
    expect(ctrl("k")).toBe(false);
    expect(hint).toHaveBeenLastCalledWith(expect.objectContaining({ depth: 1 }));
    expect(palette).not.toHaveBeenCalled();
    press("a");
    press("g");
    expect(group).toHaveBeenCalledTimes(1);
    expect(archive).not.toHaveBeenCalled();
    expect(hint).toHaveBeenLastCalledWith(null);
    ctrl("k");
    press("Escape");
    ctrl("k");
    press("x");
    ctrl("k");
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(1100);
    expect(palette).not.toHaveBeenCalled();
    ctrl("k");
    ctrl("p");
    expect(prs).toHaveBeenCalledTimes(1);
    expect(archive).not.toHaveBeenCalled();
    for (const modifiers of [{}, { metaKey: true }, { metaKey: true, altKey: true }]) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "b", altKey: true, metaKey: true }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "n", ...modifiers }));
    }
    expect(group).toHaveBeenCalledTimes(4);
    ctrl("k");
    ctrl("a");
    ctrl("g");
    expect(group).toHaveBeenCalledTimes(5);
    ctrl("k");
    press("a");
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "a" }));
    vi.advanceTimersByTime(1100);
    expect(archive).toHaveBeenCalledTimes(1);
    ctrl("k");
    vi.advanceTimersByTime(5000);
    expect(palette).not.toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "k" }));
    vi.advanceTimersByTime(1100);
    expect(palette).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "b", altKey: true, metaKey: true }));
    vi.advanceTimersByTime(5000);
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Meta" }));
    vi.advanceTimersByTime(2999);
    expect(hint).toHaveBeenLastCalledWith(expect.objectContaining({ depth: 1 }));
    vi.advanceTimersByTime(1);
    expect(hint).toHaveBeenLastCalledWith(null);
  });

  it("runs the newest scope's handler and nothing below it", () => {
    const global = vi.fn();
    const outer = vi.fn();
    const inner = vi.fn();
    using stack = new DisposableStack();
    stack.defer(registerCommands({ "chat.new": global }, { keybindings }));
    stack.defer(registerCommands({ "chat.new": outer }, { keybindings }));
    stack.defer(registerCommands({ "chat.new": inner }, { keybindings }));

    press("k");

    expect(inner).toHaveBeenCalledOnce();
    expect(outer).not.toHaveBeenCalled();
    expect(global).not.toHaveBeenCalled();
  });

  it("falls through scopes that return false, skip the command, or fail their guard", () => {
    const global = vi.fn();
    const declined = vi.fn(() => false);
    const guarded = vi.fn();
    using stack = new DisposableStack();
    stack.defer(registerCommands({ "chat.new": global }, { keybindings }));
    stack.defer(registerCommands({ "chat.new": declined }, { keybindings }));
    stack.defer(registerCommands({ "chat.newLocal": vi.fn() }, { keybindings }));
    stack.defer(registerCommands({ "chat.new": guarded }, { keybindings, when: () => false }));

    press("k");

    expect(guarded).not.toHaveBeenCalled();
    expect(declined).toHaveBeenCalledOnce();
    expect(global).toHaveBeenCalledOnce();
  });

  it("stops once a handler prevents default, and unregisters on cleanup", () => {
    const lower = vi.fn();
    const upper = vi.fn((event: KeyboardEvent) => {
      event.preventDefault();
      return false;
    });
    using stack = new DisposableStack();
    stack.defer(registerCommands({ "chat.new": lower }, { keybindings }));
    const unregisterUpper = registerCommands({ "chat.new": upper }, { keybindings });

    press("k");
    expect(lower).not.toHaveBeenCalled();

    unregisterUpper();
    press("k");
    expect(upper).toHaveBeenCalledOnce();
    expect(lower).toHaveBeenCalledOnce();
  });

  it.each([{ key: "k", isComposing: true, keyCode: 75 }])(
    "leaves a composing keydown to the IME: %o",
    (composition) => {
      const command = vi.fn();
      using stack = new DisposableStack();
      stack.defer(registerCommands({ "chat.new": command }, { keybindings }));

      const event = new KeyboardEvent("keydown", {
        ...composition,
        cancelable: true,
        bubbles: true,
      });
      window.dispatchEvent(event);

      expect(command).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
      expect(hasCommandForKeyDown(event)).toBe(false);
    },
  );

  it("consumes a command chord pressed inside a confirmation without running its handler", () => {
    const command = vi.fn();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "alertdialog");
    const cancel = document.createElement("button");
    dialog.append(cancel);
    document.body.append(dialog);
    using stack = new DisposableStack();
    stack.defer(() => dialog.remove());
    stack.defer(registerCommands({ "chat.new": command }, { keybindings }));
    cancel.focus();

    const event = new KeyboardEvent("keydown", { key: "k", cancelable: true, bubbles: true });
    cancel.dispatchEvent(event);

    expect(command).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it("gives a scope only the keys of its own window", () => {
    // A thread pop-out's composer registers after the main window's; it must not take their keys.
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const popout = frame.contentWindow as Window & typeof globalThis;
    const main = vi.fn();
    const other = vi.fn();
    using stack = new DisposableStack();
    stack.defer(() => frame.remove());
    stack.defer(registerCommands({ "chat.new": main }, { keybindings }));
    stack.defer(registerCommands({ "chat.new": other }, { keybindings, view: popout }));

    press("k");
    expect(main).toHaveBeenCalledOnce();
    expect(other).not.toHaveBeenCalled();

    popout.dispatchEvent(
      new popout.KeyboardEvent("keydown", { key: "k", cancelable: true, bubbles: true }),
    );
    expect(other).toHaveBeenCalledOnce();
    expect(main).toHaveBeenCalledOnce();
  });

  it("runs only the named main-window command for a key pressed in a pop-out", () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const popout = frame.contentWindow as Window & typeof globalThis;
    const main = vi.fn();
    const mainThread = vi.fn();
    const inPopout = vi.fn();
    using stack = new DisposableStack();
    stack.defer(() => frame.remove());
    stack.defer(
      registerCommands({ "chat.new": main, "thread.settle": mainThread }, { keybindings }),
    );
    stack.defer(registerCommands({ "chat.new": inPopout }, { keybindings, view: popout }));
    const event = new popout.KeyboardEvent("keydown", { key: "k", cancelable: true });

    expect(runMainWindowCommand("chat.new", event)).toBe(true);
    expect(main).toHaveBeenCalledOnce();
    // Not the pop-out's own scope, and not a command of the main window's thread.
    expect(inPopout).not.toHaveBeenCalled();
    expect(mainThread).not.toHaveBeenCalled();
    expect(runMainWindowCommand("commandPalette.toggle", event)).toBe(false);
  });

  it("routes a menu action to its newest handler", () => {
    const older = vi.fn();
    const newer = vi.fn();
    using stack = new DisposableStack();
    stack.defer(registerMenuAction("test-action", older));
    const unregisterNewer = registerMenuAction("test-action", newer);

    dispatchMenuAction("test-action");
    unregisterNewer();
    dispatchMenuAction("test-action");

    expect(newer).toHaveBeenCalledOnce();
    expect(older).toHaveBeenCalledOnce();
  });
});
