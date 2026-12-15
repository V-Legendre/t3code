import { readIssueListPreferences } from "../components/issue/issueListPreferences";
import { pullRequestListLocation } from "../components/pullRequest/pullRequestListPreferences";

export const workspacePages = {
  "pullRequest.openList": pullRequestListLocation,
  "navigation.issues": () => ({ to: "/issues", search: readIssueListPreferences() }) as const,
  "navigation.workflows": () => ({ to: "/workflows" }) as const,
  "navigation.settings": () => ({ to: "/settings" }) as const,
  "navigation.keybindings": () => ({ to: "/settings/keybindings" }) as const,
  "navigation.archive": () => ({ to: "/settings/archived" }) as const,
};
