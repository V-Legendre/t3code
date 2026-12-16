# Keybindings

Customize keyboard shortcuts in **Settings → Keybindings** on web and desktop. That page lists every available command ID and default binding.

To free a default shortcut, choose **Unassign** from its row menu (**Reset to default** restores it).

> Note: `mod` means `Cmd` on macOS and `Ctrl` on Windows and Linux.

## Common composer shortcuts

For Ask User, bind `question.select1` through `question.select9` to choose an option by position. For example, `{ "key": "mod+alt+1", "command": "question.select1" }` replaces all shortcuts for the first option. Each command works only while that option is available. Use a single shortcut with a modifier in the answer box. By default, use Alt+1–9 (also Control+1–9 on Mac) there, or type the digit outside text fields.

| Action                      | Default         | Notes                                                                                                                                    |
| --------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Start / finish dictation    | `mod+shift+d`   | `Esc` discards. See [Voice input](./voice-input.md).                                                                                     |
| Opposite queue/steer action | `mod+Enter`     | Uses the non-default follow-up behavior while a turn runs.                                                                               |
| Start thread in background  | `mod+Alt+Enter` | Also `mod+Enter` in a new thread; opens a fresh draft immediately.                                                                       |
| Send and go to next thread  | `mod+Enter`     | In an idle thread. Add `Shift` if sending needs `mod+Enter`.                                                                             |
| Send first queued message   | `Ctrl+Enter`    | Empty or unfocused composer on Windows/Linux; `mod+Shift+Enter` also works while typing. Steers if running, or starts a turn if stopped. |
| Pick model                  | `mod+shift+m`   | `mod+shift+up/down` switches providers inside the picker.                                                                                |
| Pick host / environment     | `mod+shift+h`   | Bind **Composer: Cycle Host** to step without a menu.                                                                                    |
| Pick effort                 | `mod+shift+e`   | Use `ctrl+shift+,` to decrease effort or `ctrl+shift+.` to increase it without opening the picker. Use Control on Mac too.               |
| Pick permissions            | `mod+shift+a`   |                                                                                                                                          |
| Pick workspace mode         | `mod+shift+x`   | `mod+shift+l` reuses the previous worktree directly.                                                                                     |
| Pick Git branch             | `mod+shift+g`   |                                                                                                                                          |

Configure whether `Enter` sends or requires `mod+Enter` in **Settings → Chat → Send shortcut** (`Shift+Enter` always inserts a newline).

In the model picker, use `Left`/`Shift+Tab` to move to the provider list, `Right` to return to search or move into effort levels, and `Up`/`Down`/`Enter` to select.

## Copy pull request and thread references

- `mod+shift+c`: Copies the open PR's URL (or copies a thread chip link when no PR is open).
- `mod+shift+k`: Copies the open PR's `#number`.

Remap under **Copy Link or Thread** and **Copy Number** in **Settings → Keybindings**.

## Find

- **Current thread** (`chat.find`, default `mod+f` outside terminals/previews): Searches all messages and plans in the thread (requires an up-to-date server). Use `Enter` / `Shift+Enter` to step through matches and `Esc` to close.
- **Diffs** (`mod+f` inside a diff or PR Code tab): Searches all loaded files in the diff, unfolding matching files. Not configurable. Very large uncommitted diffs only search files loaded so far.
- **PDF** (`preview.find`, default `mod+f`): Search the loaded document with the PDF pane focused. Press Esc to close Find.
- **Browser page** (`preview.find`, default `mod+f` in a desktop browser tab): Searches the open page. If a page handles `mod+f` itself, use the browser's **⋮** menu. Not supported in web clients or streamed browser tabs.

## Hardware keyboards on iPad and Android

- **iPad**: `Cmd+1`–`Cmd+9` open the first nine visible threads; `Cmd+K` opens the command palette (prefix with `>` for actions only); `Cmd+Shift+H` cycles host on a new thread. `Return` sends (`Shift+Return` for newline; `Cmd+Return` for opposite follow-up). Change Return behavior in **Settings → Keyboard**.
- **Android**: Same composer Return behavior using `Ctrl` instead of `Cmd`. The on-screen keyboard's Return always inserts a newline.

## Edit the configuration file

Keybindings are stored on the environment's machine at `~/.t3/userdata/keybindings.json` as a JSON array:

```json
[
  { "key": "mod+g", "command": "terminal.toggle" },
  { "key": "mod+shift+g", "command": "terminal.new", "when": "terminalFocus" }
]
```

New default bindings are added on startup without overwriting customized commands. Invalid rules are ignored; an unparseable file falls back to defaults.

### Rule shape and key syntax

Each rule requires `key` and `command`, plus an optional `when` condition. Project scripts use `script.{id}.run` (e.g. `script.test.run`).

Join modifiers and keys with `+` (`mod`, `cmd`/`meta`, `ctrl`/`control`, `alt`/`option`, `shift`).

### Shortcut sequences

In **Settings → Keybindings**, record each combination in order, then tab out of the field and save. In JSON, separate the steps with spaces:

```json
[
  { "key": "mod+k a", "command": "thread.archive" },
  { "key": "mod+k g", "command": "thread.assignGroup" },
  { "key": "mod+k p", "command": "pullRequest.openList" }
]
```

Press `Cmd+K` on macOS (`Ctrl+K` elsewhere), release it, then press a letter. A hint shows the available sequences. Repeat the modifier in the second step if you want to hold it, for example `mod+k mod+p`. Use `space` for the spacebar.

Hold the shortcut to keep the choices visible. Once you release it, you have three seconds to choose the next key. When a shortcut also starts a longer sequence, the shorter command runs one second after release instead (here, opening the palette). Escape, an unmatched key, or a focus change cancels the sequence. Sequences stay out of terminals, previews, dialogs and ordinary text fields. In the message composer, start with Cmd or Ctrl.

### When conditions

Available context keys: `terminalFocus`, `terminalOpen`, `previewFocus`, `previewOpen`, `rightPanelOpen`, `modelPickerOpen`, `usagePageOpen`, `composerFocus`, `draftThreadRoute`, `turnRunning`, `composerEmpty`, `editableFocus`, `isMac`, `isWeb`, `isDesktop`. Unknown keys evaluate to `false`.

Combine with `!`, `&&`, `||`, and parentheses:

```json
{ "key": "mod+j", "command": "terminal.toggle", "when": "terminalOpen && !terminalFocus" }
```

> Tip: `mod+1`–`mod+9` default to `isDesktop` so they don't hijack browser tabs. Remove that condition in Settings if you want thread jumps on web.

## Precedence

The last matching rule in `keybindings.json` wins, even across different commands. Place more specific rules after general ones.

## Commands with special behavior

- `thread.stop` (`Escape`): Interrupts the running turn when no dialog, menu, Find bar, or text input (except an empty composer) has focus.
- `thread.popout` (desktop only) opens the thread in its own window or returns it to the main window. Enable **Settings → Labs → Thread pop-out windows** and assign a shortcut to use it.
- `thread.regenerateTitle`: Regenerates the focused thread's title (unbound by default).
- `thread.toggleRead` (unbound by default): Marks the focused thread's latest result read or unread.
- `thread.archive` (unbound by default): Archives the open thread using your confirmation preference. It skips running threads and never archives a sidebar selection.
- `thread.assignGroup` (unbound by default): With **Thread groups** enabled in Labs, opens the group picker for the sidebar selection or the open thread. Type to filter, use the arrow keys to choose a group, and press Enter to move the threads. Enter a new name and choose **Create group** to create one. Escape cancels.
- `pullRequest.openList` (unbound by default): Opens the global pull request list with your saved filters, even without an open thread.
- `chat.citeSelection`: Cites the text selected in an assistant message, like clicking **Cite** (unbound by default).
- `thread.undo` (`mod+z`): Undoes recent sidebar actions (unpin, settle, snooze, archive, discard draft) within 5 seconds, including consecutive actions of the same kind.
- `navigation.back` (`mod+[`) / `navigation.forward` (`mod+]`): Moves through visited pages.
- `thread.recent.next` (`ctrl+tab`) / `thread.recent.previous` (`ctrl+shift+tab`): Switches between recently used threads in this window. A quick press returns to the previous thread; hold Ctrl to see the list, press Tab to move, and release to open (Escape cancels). On by default in the desktop app only, because browsers reserve `Ctrl+Tab`; in a browser, bind another Ctrl shortcut. A binding without Ctrl switches straight to the previous thread.
- `chat.new` / `chat.newLocal` / `chat.newWithoutProject` (`mod+alt+n`): Start new threads using your [new-thread defaults](./thread-sidebar.md#start-a-thread) or [without a project](./thread-sidebar.md#start-without-a-project).

## Reserved and platform shortcuts

- `mod+w` (desktop) closes the focused terminal, the selected range of right-panel tabs, or the active tab if there is no range. On web, browsers intercept `mod+w`. Rebind `rightPanel.close` and `terminal.close` to a shortcut such as `alt+w`.
- `mod+shift+t`: Reopens the last closed panel tab (files, diffs, PRs, browsers, devices) in order. Browser tabs reopen as fresh sessions. Rebind on web if your browser intercepts it.
- Keep `!terminalFocus` when remapping shortcuts that shouldn't intercept terminal input. `sidebar.toggle` ignores `Ctrl+B` inside terminals so `tmux` keeps its prefix (`Cmd+B` still works on macOS).

## Desktop quit shortcut

`Cmd+Q` (macOS) or `Ctrl+Q` (Windows/Linux) defaults to **Hold** mode: hold for 1.2 seconds or press twice within 500 ms. Change this in **Settings → General → Confirmations → Quit shortcut** to **Direct** or **Double press**. Quitting from the application menu always exits immediately.

## Git

Search for Git in the palette or assign `git.commit`, `git.push`, `git.commitAndPush`, and `git.commitPushAndCreatePR` in Settings → Keybindings. They target the current thread's primary repository. Commit opens the file and message dialog. Push and combined actions can run immediately. The PR command requires a feature branch without an open PR.

## Workspace focus

Assign `thread.attention.next` and `thread.attention.previous` to cycle through other threads awaiting approval or an answer in the selected projects. Requests from subagents appear on their parent thread. These commands wrap around and never approve or answer a request.

Use F6 and Shift+F6 to cycle through visible areas. To jump directly, assign `workspace.focusSidebar`, `workspace.focusConversation`, `workspace.focusComposer`, or `workspace.focusPanel` in Settings → Keybindings. In a thread, focusing a collapsed sidebar or right panel opens it. Focusing the conversation or composer restores the chat when the right panel is maximized.
