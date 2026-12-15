import { shortcutSteps } from "@t3tools/shared/keybindings";
import { useMessages } from "gt-react";
import { useLayoutEffect, useState } from "react";
import { formatShortcutLabel } from "../keybindings";
import { useOwnerWindow } from "../lib/ownerWindow";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { installShortcutSequences, type SequenceHint } from "../shortcuts/sequences";
import { primaryServerKeybindingsAtom } from "../state/server";
import { commandLabel } from "./settings/KeybindingsSettings.logic";
import { Kbd } from "./ui/kbd";

export function ShortcutSequenceHint() {
  const view = useOwnerWindow();
  const m = useMessages();
  const [hint, setHint] = useState<SequenceHint | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- capture prefixes before the window's single-key handlers mount
  useLayoutEffect(
    () =>
      installShortcutSequences(
        view,
        () => appAtomRegistry.get(primaryServerKeybindingsAtom),
        setHint,
      ),
    [view],
  );
  if (!hint) return null;
  const rows = new Map<string, string>();
  for (const binding of hint.candidates) {
    const keys = shortcutSteps(binding.shortcut)
      .map((step) => formatShortcutLabel(step))
      .join(" → ");
    rows.set(keys, commandLabel(binding.command, m));
  }
  return (
    <div
      role="status"
      className="pointer-events-none fixed end-4 bottom-4 z-50 flex max-w-[90vw] flex-col gap-2 rounded-xl border bg-popover p-3 text-xs text-popover-foreground shadow-lg"
    >
      {[...rows].slice(0, 8).map(([keys, label]) => (
        <div key={keys} className="flex items-center justify-between gap-5">
          <span className="truncate">{label}</span>
          <Kbd>{keys}</Kbd>
        </div>
      ))}
    </div>
  );
}
