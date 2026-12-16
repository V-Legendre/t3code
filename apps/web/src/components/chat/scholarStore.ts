import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useRightPanelStore } from "../../rightPanelStore";
import { create } from "zustand";

export type ScholarAction = {
  key: string;
  title: string;
  run: () => void;
};

export const useScholarActions = create<{
  target: { threadKey: string; actions: readonly ScholarAction[]; title: string } | null;
}>(() => ({ target: null }));

const readers = new Map<string, () => void>();

export function registerScholarReader(threadKey: string, showLibrary: () => void) {
  readers.set(threadKey, showLibrary);
  return () => {
    if (readers.get(threadKey) === showLibrary) readers.delete(threadKey);
  };
}

export function openScholar(ref: ScopedThreadRef) {
  useRightPanelStore.getState().open(ref, "scholar");
  readers.get(scopedThreadKey(ref))?.();
}
