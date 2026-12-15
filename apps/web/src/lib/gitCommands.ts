import { msg, select } from "gt-react";
import { create } from "zustand";

export const gitCommands = [
  "git.commit",
  "git.push",
  "git.commitAndPush",
  "git.commitPushAndCreatePR",
] as const;

export type GitCommand = (typeof gitCommands)[number];

interface GitPaletteTarget {
  readonly threadKey: string;
  readonly enabled: Record<GitCommand, boolean>;
  readonly run: (command: GitCommand) => void;
}

export const useGitPaletteTarget = create<{ target: GitPaletteTarget | null }>(() => ({
  target: null,
}));

export const gitLabels = {
  "git.commit": msg({ context: "verb, git action" })`Commit`,
  "git.push": msg({ context: "verb, git action" })`Push`,
  "git.commitAndPush": msg("Commit & push"),
  "git.commitPushAndCreatePR": msg`Commit, push & create ${select(
    { term: "pr" },
    { mr: "MR", cr: "change request", other: "PR" },
  )}`,
};
