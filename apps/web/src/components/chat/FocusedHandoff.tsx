import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { ModelSelection, ScopedThreadRef } from "@t3tools/contracts";
import { pickModelSelection } from "@t3tools/shared/model";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useState } from "react";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { newMessageId, newThreadId } from "~/lib/utils";
import { getCustomModelOptionsByInstance } from "~/modelSelection";
import { providerInstanceEntriesFor } from "~/providerInstances";
import { useThreadShell } from "~/state/entities";
import { useEnvironmentProviders } from "~/state/environments";
import { EMPTY_SERVER_PROVIDERS } from "~/state/server";
import { focusedHandoffDialog, threadHandoffEnvironment } from "~/state/threadHandoff";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { buildThreadRouteParams } from "~/threadRoutes";
import { DialogWindow } from "../DialogWindow";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Textarea } from "../ui/textarea";
import { ProviderModelPicker } from "./ProviderModelPicker";

export function FocusedHandoffHost() {
  const request = useAtomValue(focusedHandoffDialog.atom);
  if (!request) return null;
  const close = () => focusedHandoffDialog.close(request);
  return (
    <DialogWindow key={request.id} onWindowClosed={close}>
      <FocusedHandoff threadRef={request.threadRef} close={close} />
    </DialogWindow>
  );
}

function FocusedHandoff({ threadRef, close }: { threadRef: ScopedThreadRef; close: () => void }) {
  const { environmentId, threadId } = threadRef;
  const thread = useThreadShell(threadRef);
  const gt = useGT();
  const navigate = useNavigate();
  const allowed = useAtomValue(threadHandoffEnvironment.prompt.permissionAtom(environmentId));
  const generate = useAtomCommand(threadHandoffEnvironment.prompt, { reportFailure: false });
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const providers = useEnvironmentProviders().get(environmentId) ?? EMPTY_SERVER_PROVIDERS;
  const settings = useEnvironmentSettings(environmentId);
  const [goal, setGoal] = useState("");
  const [prompt, setPrompt] = useState<string | null>(null);
  const [selected, setSelected] = useState<ModelSelection | null>(null);
  const [busy, setBusy] = useState<"generate" | "launch" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [targetId] = useState(newThreadId);
  const selection = selected ?? thread?.modelSelection;
  const submit = async () => {
    if (busy || !allowed || !thread || !selection || !goal.trim()) return;
    setError(null);
    try {
      if (prompt === null) {
        setBusy("generate");
        const result = await generate({ environmentId, input: { threadId, goal: goal.trim() } });
        if (result._tag === "Failure") throw squashAtomCommandFailure(result);
        setPrompt(result.value.prompt);
        return;
      }
      if (!prompt.trim()) return;
      setBusy("launch");
      const createdAt = new Date().toISOString();
      const title = goal.trim().replace(/\s+/g, " ").slice(0, 100);
      const { projectId, branch, worktreePath, runtimeMode, interactionMode } = thread;
      const result = await start({
        environmentId,
        input: {
          threadId: targetId,
          message: {
            messageId: newMessageId(),
            role: "user",
            text: prompt.trim(),
            attachments: [],
          },
          modelSelection: selection,
          runtimeMode,
          interactionMode,
          createdAt,
          titleSeed: title,
          bootstrap: {
            createThread: {
              projectId,
              title,
              modelSelection: selection,
              runtimeMode,
              interactionMode,
              branch,
              worktreePath,
              createdAt,
            },
          },
        },
      });
      if (result._tag === "Failure") throw squashAtomCommandFailure(result);
      close();
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(environmentId, targetId)),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : gt`Handoff failed`);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && busy !== "launch") close();
      }}
    >
      <DialogPopup
        className="max-w-xl"
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            (event.metaKey || event.ctrlKey) &&
            !event.nativeEvent.isComposing &&
            !event.repeat &&
            !event.defaultPrevented
          ) {
            event.preventDefault();
            void submit();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>
            <T>Focused handoff</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              Start a new thread in the same workspace. Only the prompt you approve will be sent.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {thread && selection && allowed ? (
            <div className="flex flex-col gap-4">
              <div className="truncate text-sm text-muted-foreground">
                {thread.title}
                {thread.branch ? ` · ${thread.branch}` : null}
              </div>
              {prompt === null ? (
                <label className="grid gap-2 text-sm">
                  <T>What should the new thread accomplish?</T>
                  <Textarea
                    autoFocus
                    rows={4}
                    maxLength={4000}
                    value={goal}
                    disabled={!!busy}
                    onChange={(event) => setGoal(event.target.value)}
                  />
                </label>
              ) : (
                <label className="grid gap-2 text-sm">
                  <T>Review and edit the prompt</T>
                  <Textarea
                    autoFocus
                    rows={12}
                    maxLength={12000}
                    value={prompt}
                    disabled={!!busy}
                    onChange={(event) => setPrompt(event.target.value)}
                  />
                </label>
              )}
              <div className="flex items-center justify-between gap-2 text-sm">
                <T>New thread model</T>
                <ProviderModelPicker
                  environmentId={environmentId}
                  activeInstanceId={selection.instanceId}
                  model={selection.model}
                  lockedProvider={null}
                  disabled={!!busy}
                  isComposerOwned={false}
                  instanceEntries={providerInstanceEntriesFor(
                    providers,
                    settings,
                    thread.projectId,
                  )}
                  modelOptionsByInstance={getCustomModelOptionsByInstance(
                    settings,
                    providers,
                    selection.instanceId,
                    selection.model,
                  )}
                  onInstanceModelChange={(instanceId, model) =>
                    setSelected(pickModelSelection(selection, instanceId, model))
                  }
                />
              </div>
            </div>
          ) : (
            <T>Handoff unavailable for this thread.</T>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" disabled={busy === "launch"} onClick={close}>
            <T>Cancel</T>
          </Button>
          {prompt !== null && (
            <Button
              variant="outline"
              disabled={!!busy}
              onClick={() => {
                setPrompt(null);
                setError(null);
              }}
            >
              <T>Back</T>
            </Button>
          )}
          <Button
            disabled={!thread || !allowed || !!busy || !(prompt ?? goal).trim()}
            onClick={() => void submit()}
          >
            {busy === "generate"
              ? gt`Generating…`
              : prompt === null
                ? gt`Generate prompt`
                : gt`Start new thread`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
