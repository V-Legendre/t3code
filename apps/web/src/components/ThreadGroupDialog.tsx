import { useAtomValue } from "@effect/atom-react";
import { randomUUID } from "../lib/utils";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  createListedThreadGroupsCache,
  listedThreadGroups,
} from "@t3tools/client-runtime/state/thread-groups";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { AuthOrchestrationOperateScope, type ThreadGroup } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { T, useGT, useMessages } from "gt-react";
import { ListTreeIcon } from "lucide-react";
import { lazy, Suspense, useId, useState } from "react";
import { create } from "zustand";

import { readEnvironmentThreadGroupsEnabled, readThreadShells } from "../state/entities";
import { readEnvironmentScope } from "../state/session";
import { environmentThreadShells, threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { textDirection } from "../textDirection";
import { Button } from "./ui/button";
import { DialogWindow } from "./DialogWindow";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogPanel,
  DialogFooter,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { toastManager } from "./ui/toast";
import { ThreadGroupIcon } from "./ProjectFavicon";

// The full Lucide set loads only when a group is edited.
const GroupIconEditor = lazy(() => import("./ThreadGroupIconEditor"));

type Thread = EnvironmentThreadShell;
type Request =
  | { kind: "add"; threads: readonly Thread[] }
  | { kind: "rename" | "dissolve"; threads: readonly Thread[]; group: ThreadGroup };

const useRequest = create<{ request: (Request & { key: string }) | null }>(() => ({
  request: null,
}));
export function openThreadGroupDialog(request: Request) {
  useRequest.setState({ request: { ...request, key: randomUUID() } });
}

export function assignThreadGroup(threads: readonly Thread[]) {
  if (
    !threads.length ||
    !threads.every(
      ({ environmentId }) =>
        readEnvironmentThreadGroupsEnabled(environmentId) &&
        readEnvironmentScope(environmentId, AuthOrchestrationOperateScope),
    )
  )
    return false;
  openThreadGroupDialog({ kind: "add", threads });
  return true;
}

export function ThreadGroupDialogHost() {
  const request = useRequest((s) => s.request);
  if (!request) return null;
  const close = () => {
    if (useRequest.getState().request === request) useRequest.setState({ request: null });
  };
  return (
    <DialogWindow key={request.key} onWindowClosed={close}>
      <ThreadGroupDialog request={request} close={close} />
    </DialogWindow>
  );
}

type GroupChange = { readonly thread: Thread; readonly group: ThreadGroup | null };

/** The changes that take each grouped thread out of its group. */
export function ungrouped(threads: readonly Thread[]): GroupChange[] {
  return threads.flatMap((thread) => (thread.group ? [{ thread, group: null }] : []));
}

/**
 * The groups a menu offers for `threads`, by name: each unsettled group that does not hold all
 * of them.
 * Null when a thread's machine has Thread groups off, so the menu has no group items.
 */
export function joinableGroups(threads: readonly Thread[]): ThreadGroup[] | null {
  if (!threads.every((thread) => readEnvironmentThreadGroupsEnabled(thread.environmentId)))
    return null;
  return listedThreadGroups(filterVisibleThreadListThreads(readThreadShells())).filter((group) =>
    threads.some((thread) => thread.group?.id !== group.id),
  );
}

/**
 * Moves threads into or out of groups, each on its own environment. A thread that changed group
 * since the caller read it keeps its newer group.
 */
export function useSetThreadGroups() {
  const gt = useGT();
  const m = useMessages();
  const setGroup = useOrchestrationCommand(threadEnvironment.setGroup, { reportFailure: false });
  return async (changes: readonly GroupChange[]) => {
    const results = await Promise.all(
      changes.map(({ thread, group }) =>
        setGroup({
          environmentId: thread.environmentId,
          input: { threadId: thread.id, group, expectedGroup: thread.group ?? null },
        }),
      ),
    );
    const failed = results.find((result) => result._tag === "Failure");
    if (failed) {
      toastManager.add({
        type: "error",
        title: gt`Some threads could not be updated`,
        description:
          thrownErrorMessage(squashAtomCommandFailure(failed), m) ??
          gt`Check the connection and try again.`,
      });
    }
  };
}

const EMPTY_THREAD_GROUPS_ATOM = Atom.make<ReadonlyArray<ThreadGroup>>(Object.freeze([]));
const ZERO_MEMBER_COUNT_ATOM = Atom.make(0);

const visibleThreadsAtom = Atom.make((get) =>
  filterVisibleThreadListThreads(get(environmentThreadShells.threadShellsAtom), {
    delegatedUnderParent: get(environmentThreadShells.delegatedUnderParentAtom),
  }),
);

const readListedThreadGroups = createListedThreadGroupsCache();
const listedThreadGroupsAtom = Atom.make((get) => readListedThreadGroups(get(visibleThreadsAtom)));

const visibleGroupMemberCountAtom = Atom.family((groupId: string) =>
  Atom.make(
    (get) => get(visibleThreadsAtom).filter((thread) => thread.group?.id === groupId).length,
  ),
);

function ThreadGroupDialog({ request, close }: { request: Request; close: () => void }) {
  const gt = useGT();
  const groups = useAtomValue(
    request.kind === "add" ? listedThreadGroupsAtom : EMPTY_THREAD_GROUPS_ATOM,
  );
  const memberCount = useAtomValue(
    request.kind === "rename"
      ? visibleGroupMemberCountAtom(request.group.id)
      : ZERO_MEMBER_COUNT_ATOM,
  );
  const [name, setName] = useState(request.kind === "rename" ? request.group.name : "");
  // The heading may miss the icon when a filter hides the member that holds it.
  const [icon, setIcon] = useState<ThreadGroup["icon"] | null>(() =>
    request.kind === "rename"
      ? (request.group.icon ??
        readThreadShells().find(
          (thread) => thread.group?.id === request.group.id && thread.group.icon,
        )?.group?.icon)
      : undefined,
  );
  const [busy, setBusy] = useState(false);
  const setGroups = useSetThreadGroups();
  const removing = request.kind === "dissolve";
  const listId = useId();
  const [activeId, setActiveId] = useState<ThreadGroup["id"] | null>(null);
  const query = name.trim().toLowerCase();
  const matches = groups.filter(
    (group) =>
      group.name.toLowerCase().includes(query) &&
      request.threads.some((thread) => thread.group?.id !== group.id),
  );
  // Match only offered groups so typing a name cannot silently reopen a settled group.
  const namedGroup = groups.find((group) => group.name.toLowerCase() === query);
  const activeGroup =
    matches.find((group) => group.id === activeId) ??
    (query
      ? (matches.find((group) => group.name.toLowerCase() === query) ?? matches[0])
      : undefined);

  const apply = async (target: ThreadGroup | null) => {
    setBusy(true);
    // A rename or ungroup covers every member, including threads a filter or the archive hides.
    const targets =
      request.kind === "add"
        ? request.threads
        : readThreadShells().filter((thread) => thread.group?.id === request.group.id);
    await setGroups(targets.map((thread) => ({ thread, group: target })));
    close();
  };

  const title =
    request.kind === "rename" ? gt`Edit group` : removing ? gt`Ungroup threads` : gt`Add to group`;
  const submit = () => {
    if (busy) return;
    if (removing) return void apply(null);
    if (!name.trim() || icon === null) return;
    void apply(
      request.kind === "rename"
        ? { id: request.group.id, name: name.trim(), ...(icon ? { icon } : {}) }
        : (namedGroup ?? { id: randomUUID(), name: name.trim() }),
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogPopup className={request.kind === "rename" ? "sm:w-[34rem]" : "sm:max-w-md"}>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <span className="flex items-center gap-2">
                <ListTreeIcon className="size-4" />
                {title}
              </span>
            </DialogTitle>
            {removing ? (
              <DialogDescription>
                <T>Threads stay in their current lists.</T>
              </DialogDescription>
            ) : request.kind === "rename" ? (
              <DialogDescription>
                <T>Change the group's name, icon, and color.</T>
              </DialogDescription>
            ) : null}
          </DialogHeader>
          <DialogPanel>
            {request.kind === "rename" ? (
              <Suspense fallback={<div className="h-[34rem]" />}>
                <GroupIconEditor
                  name={name}
                  onNameChange={setName}
                  fallbackName={request.group.name}
                  icon={icon}
                  onIconChange={setIcon}
                  count={memberCount}
                />
              </Suspense>
            ) : removing ? null : (
              <Input
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={matches.length > 0}
                aria-controls={matches.length ? listId : undefined}
                aria-activedescendant={activeGroup ? `${listId}-${activeGroup.id}` : undefined}
                aria-label={gt`Group name`}
                disabled={busy}
                dir="auto"
                autoFocus
                placeholder={gt`Group name`}
                value={name}
                maxLength={80}
                onChange={(event) => {
                  setName(event.target.value);
                  setActiveId(null);
                }}
                onKeyDown={(event) => {
                  if (busy || event.nativeEvent.isComposing) return;
                  if (event.key === "Enter" && activeGroup) {
                    event.preventDefault();
                    if (!event.repeat) void apply(activeGroup);
                    return;
                  }
                  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                  if (!matches.length) return;
                  event.preventDefault();
                  const down = event.key === "ArrowDown";
                  const index = activeGroup ? matches.indexOf(activeGroup) : down ? -1 : 0;
                  const next = matches[(index + (down ? 1 : -1) + matches.length) % matches.length];
                  if (next) setActiveId(next.id);
                }}
              />
            )}
            {matches.length > 0 ? (
              <div
                id={listId}
                role="listbox"
                aria-label={title}
                className="mt-3 flex max-h-64 flex-col overflow-y-auto"
              >
                {matches.map((g) => (
                  <button
                    key={g.id}
                    id={`${listId}-${g.id}`}
                    role="option"
                    aria-selected={g === activeGroup}
                    tabIndex={-1}
                    ref={
                      g === activeGroup
                        ? (node) => node?.scrollIntoView({ block: "nearest" })
                        : undefined
                    }
                    type="button"
                    disabled={busy}
                    onClick={() => void apply(g)}
                    className="flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent aria-selected:bg-accent"
                  >
                    <ThreadGroupIcon
                      icon={g.icon}
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                    <span className="truncate" dir={textDirection(g.name)}>
                      {g.name}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              <T>Cancel</T>
            </Button>
            <Button type="submit" disabled={busy || (!removing && (!name.trim() || icon === null))}>
              {removing
                ? title
                : request.kind === "rename"
                  ? gt`Save`
                  : namedGroup
                    ? gt`Add to group`
                    : gt`Create group`}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
