import { useEffect, useLayoutEffect } from "react";
import { create } from "zustand";

import {
  type CommandPaletteUiAction,
  type CommandPaletteUiState,
  reduceCommandPaletteUiState,
} from "./components/CommandPalette.logic";
import { getWorkspaceFocusRequestVersion } from "./lib/workspaceFocus";
import { readPaletteChatContext } from "./shortcuts/sequences";
import { isModelPickerOpen } from "./modelPickerVisibility";
import { isEditableFocused } from "./lib/editableFocus";
import { isPreviewFocused } from "./lib/previewFocus";
import { isTerminalFocused } from "./lib/terminalFocus";
import type { ShortcutMatchContext } from "./keybindings";

const INITIAL_STATE: CommandPaletteUiState = {
  open: false,
  mode: "command",
  openIntent: null,
  session: 0,
};

export const useCommandPaletteStore = create<CommandPaletteUiState>(() => INITIAL_STATE);

let returnFocus: { element: HTMLElement | null; href: string; focusRequest: number } | null = null;
let openerContext: Partial<ShortcutMatchContext> = {};
let pendingShortcut: ((target: HTMLElement) => void) | null = null;

export function paletteShortcutContext() {
  return openerContext;
}

export function afterPaletteClose(run: (target: HTMLElement) => void) {
  pendingShortcut = run;
}

export function hasPendingPaletteShortcut() {
  return pendingShortcut !== null;
}

export function dispatchCommandPalette(action: CommandPaletteUiAction): void {
  const state = useCommandPaletteStore.getState();
  const next = reduceCommandPaletteUiState(state, action);
  if (!state.open && next.open) {
    pendingShortcut = null;
    const target = document.activeElement;
    const chat = readPaletteChatContext(window, target);
    openerContext = {
      editableFocus: isEditableFocused(target),
      terminalFocus: isTerminalFocused(document),
      previewFocus: isPreviewFocused(document),
      chatMounted: chat !== undefined,
      ...chat,
      modelPickerOpen: isModelPickerOpen(),
      usagePageOpen: window.location.pathname === "/usage",
    };
    // The workspace turns inert before the popup mounts, which blurs the opener.
    returnFocus = {
      element: document.activeElement instanceof HTMLElement ? document.activeElement : null,
      href: window.location.href,
      focusRequest: getWorkspaceFocusRequestVersion(),
    };
  }
  useCommandPaletteStore.setState(next, true);
}

/**
 * Where the closing palette should return focus: `false` when a command navigated or asked
 * for workspace focus (the destination owns it), else the opener, or `true` for the default.
 */
export function getCommandPaletteReturnFocus(): HTMLElement | boolean {
  if (
    !returnFocus ||
    window.location.href !== returnFocus.href ||
    getWorkspaceFocusRequestVersion() !== returnFocus.focusRequest
  )
    return false;
  const { element } = returnFocus;
  return element?.isConnected && !element.matches(":disabled") ? element : true;
}

/** The element the palette opened from, while focus is still inside the palette. */
export function getCommandPaletteOpener(): HTMLElement | null {
  const active = document.activeElement;
  if (!returnFocus || !active?.closest("[data-command-palette]")) return null;
  return returnFocus.element;
}

let mountedPopups = 0;

/** True while the palette popup is on screen, including its closing animation. */
export function isCommandPalettePopupMounted(): boolean {
  return mountedPopups > 0;
}

function releasePalettePopup() {
  mountedPopups -= 1;
  const run = pendingShortcut;
  if (!run || mountedPopups !== 0 || useCommandPaletteStore.getState().open) return;
  pendingShortcut = null;
  const origin = returnFocus;
  // Wait until the closing dialog has released inert and removed its floating layer.
  queueMicrotask(() => {
    if (origin !== returnFocus || mountedPopups || !isCommandPaletteMounted()) return;
    const target = getCommandPaletteReturnFocus();
    if (!(target instanceof HTMLElement)) return;
    target.focus({ preventScroll: true });
    run(target);
  });
}

/** Called from inside the popup, so it counts exactly while the popup element is in the DOM. */
export function useCommandPalettePopupMount(): void {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Every keydown listener asks whether the popup is on screen; a counter kept at commit time spares them a document query per keystroke.
  useLayoutEffect(() => {
    mountedPopups += 1;
    return releasePalettePopup;
  }, []);
}

// The palette is only mounted on app-shell routes (not /pair, sign-in or
// landings), so its shortcuts must stay inert elsewhere.
let mountedPalettes = 0;

export function isCommandPaletteMounted(): boolean {
  return mountedPalettes > 0;
}

/**
 * Marks the palette as mounted while the calling component is. An unmounted
 * palette cannot stay open, so the last unmount resets the store.
 */
export function useCommandPaletteMount(): void {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The palette's mount gates its global shortcuts, and leaving the route while it is open calls no close handler, so only unmount can reset the store.
  useEffect(() => {
    mountedPalettes += 1;
    return () => {
      mountedPalettes -= 1;
      if (mountedPalettes === 0) {
        useCommandPaletteStore.setState(
          (state) => ({ ...INITIAL_STATE, session: state.session + 1 }),
          true,
        );
      }
    };
  }, []);
}
