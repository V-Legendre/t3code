import type { KeybindingCommand, ResolvedKeybindingsConfig } from "@t3tools/contracts";
import {
  effectiveShortcutsForCommand,
  threadJumpIndexFromCommand,
  type ShortcutMatchContext,
} from "../keybindings";
import type { CommandPaletteItem } from "./CommandPalette.logic";
import { commandLabel } from "./settings/KeybindingsSettings.logic";
import type { MessageResolver } from "../i18n/messages";

export function withShortcutTerms<T extends CommandPaletteItem>(
  item: T,
  resolve: MessageResolver,
): T {
  const command = item.shortcutCommand;
  if (!command) return item;
  return {
    ...item,
    searchTerms: [
      ...new Set([
        ...item.searchTerms,
        command,
        commandLabel(command),
        commandLabel(command, resolve),
      ]),
    ],
  };
}

// Native rows own their availability, including when a capability or permission hides them.
function available(
  command: KeybindingCommand,
  context: Partial<ShortcutMatchContext>,
  threadCount: number,
) {
  if (command.startsWith("usage.")) return command !== "usage.open" && context.usagePageOpen;
  if (command === "navigation.back" || command === "navigation.forward") return true;
  if (command === "appearance.cycle" || command === "commandPalette.toggle") return true;
  if (command.startsWith("modelPicker.") && command !== "modelPicker.toggle")
    return context.modelPickerOpen;
  if (context.modalPage) return false;
  const jump = threadJumpIndexFromCommand(command);
  if (jump !== null) return jump < threadCount;
  switch (command) {
    case "sidebar.toggle":
    case "chat.new":
    case "chat.newLocal":
      return true;
    case "thread.previous":
    case "thread.next":
    case "thread.recent.next":
    case "thread.recent.previous":
      return threadCount > 0;
    case "thread.undo":
      return context.canUndo;
    case "view.reopenClosed":
      return context.hasHistory;
    case "pullRequest.copyNumber":
      return context.pullRequestOpen;
    case "rightPanel.new":
    case "rightPanel.close":
      return context.rightPanelOpen;
    case "rightPanel.toggleMaximized":
      return context.canMaximizeRightPanel;
    case "thread.stop":
      return context.canInterruptRunningThread;
    case "thread.editQueuedMessage":
    case "thread.steerQueuedMessage":
      return context.hasQueuedTurns && context.canOperateThread;
    case "thread.toggleRead":
      return context.canToggleRead;
    case "composer.cycleHost":
      return context.canChangeEnvironment;
    case "preview.toggle":
      return context.canTogglePreview;
    case "preview.focusUrl":
    case "preview.refresh":
    case "preview.zoomIn":
    case "preview.zoomOut":
    case "preview.resetZoom":
      return context.canOperatePreview && context.previewFocus;
    case "editor.openFavorite":
      return context.chatMounted && context.hasProject;
    case "rightPanel.toggle":
    case "threadPanel.toggle":
      return context.chatMounted;
    case "diff.toggle":
      return context.canShowDiff;
    case "modelPicker.toggle":
      return context.composerMounted;
    default:
      if (command.startsWith("composer."))
        return context.composerMounted && context.canOperateThread;
      if (command.startsWith("terminal.") || command.startsWith("script."))
        return context.canOperateTerminal && context.hasProject;
      return false;
  }
}

export function additionalPaletteCommands(
  bindings: ResolvedKeybindingsConfig,
  items: readonly CommandPaletteItem[],
  context: Partial<ShortcutMatchContext>,
  threadCount: number,
  platform: string,
) {
  const represented = new Set(items.map((item) => item.shortcutCommand));
  return [...new Set(bindings.map((rule) => rule.command))].filter(
    (command) =>
      !represented.has(command) &&
      available(command, context, threadCount) &&
      effectiveShortcutsForCommand(bindings, command, { context, platform }).length > 0,
  );
}
