import { msg } from "gt-react";

export const focusLabels = {
  "workspace.focusSidebar": msg("Focus sidebar"),
  "workspace.focusConversation": msg("Focus conversation"),
  "workspace.focusComposer": msg("Focus composer"),
  "workspace.focusPanel": msg("Focus right panel"),
};

export const focusDestinations = [
  ["workspace.focusSidebar", "sidebar"],
  ["workspace.focusConversation", "conversation"],
  ["workspace.focusComposer", "composer"],
  ["workspace.focusPanel", "panel"],
] as const;
export type WorkspaceMove = 1 | -1 | (typeof focusDestinations)[number][1];
