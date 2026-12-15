import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { render } from "../../test/render";
import { startWorkspaceFocusIn } from "../lib/workspaceFocus";
import { RightPanelSheet } from "./RightPanelSheet";
import { useState } from "react";
import { SidebarFooter, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "./ui/sidebar";
import { __setClientSettingsForTests } from "../hooks/useSettings";

vi.mock(import("../state/server"), async (original) => {
  const actual = await original();
  const { Atom } = await import("effect/reactivity");
  const { compileResolvedKeybindingsConfig } = await import("@t3tools/shared/keybindings");
  const keybindings = compileResolvedKeybindingsConfig([
    { key: "mod+b", command: "sidebar.toggle", when: "!terminalFocus" },
    { key: "mod+ctrl+j", command: "workspace.focusComposer" },
    { key: "mod+ctrl+l", command: "workspace.focusPanel" },
  ]);
  return { ...actual, primaryServerKeybindingsAtom: Atom.make(keybindings) };
});
// The thread list needs live environments; the shortcut lives in the shell around it.
vi.mock(import("./Sidebar"), () => ({ default: (() => null) as never }));

import { AppSidebarLayout } from "./AppSidebarLayout";

describe("sidebar toggle shortcut", () => {
  it("dismisses the narrow right panel before moving to the composer", async () => {
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    using cleanup = new DisposableStack();
    cleanup.defer(startWorkspaceFocusIn(document));
    function Layout() {
      const [open, setOpen] = useState(true);
      return (
        <AppSidebarLayout>
          <div data-workspace-area="composer">
            <textarea data-workspace-focus-default aria-label="Message" />
          </div>
          <RightPanelSheet open={open} animationDurationMs={0} onClose={() => setOpen(false)}>
            <button type="button">Open a surface</button>
          </RightPanelSheet>
        </AppSidebarLayout>
      );
    }
    await using screen = await render(<Layout />);
    await userEvent.click(page.getByRole("button", { name: "Open a surface" }));
    await userEvent.keyboard("{Control>}{Meta>}j{/Meta}{/Control}");
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("textbox", { name: "Message" }).element(),
      ),
    );
  });

  it("moves between the composer and a terminal that consumes keydowns on Mac", async () => {
    await page.viewport(1280, 800);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    using cleanup = new DisposableStack();
    cleanup.defer(startWorkspaceFocusIn(document));
    await using screen = await render(
      <AppSidebarLayout>
        <div data-workspace-area="composer">
          <textarea data-workspace-focus-default aria-label="Message" />
        </div>
        <div data-workspace-area="panel" data-terminal-owner="drawer">
          <textarea
            data-workspace-focus-default
            aria-label="Shell"
            onKeyDown={(e) => e.stopPropagation()}
          />
        </div>
      </AppSidebarLayout>,
    );
    const composer = screen.getByRole("textbox", { name: "Message" });
    const shell = screen.getByRole("textbox", { name: "Shell" });
    await userEvent.click(composer);
    await userEvent.keyboard("{Control>}{Meta>}l{/Meta}{/Control}");
    expect(document.activeElement).toBe(shell.element());
    await userEvent.keyboard("{Control>}{Meta>}j{/Meta}{/Control}");
    expect(document.activeElement).toBe(composer.element());
  });

  it("leaves the key to a focused terminal when its rule excludes terminalFocus", async () => {
    await page.viewport(1280, 800);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    await using screen = await render(
      <AppSidebarLayout>
        <div data-terminal-owner="drawer">
          <textarea aria-label="Terminal input" />
        </div>
        <button type="button">Outside</button>
      </AppSidebarLayout>,
    );
    const wrapper = screen.container.querySelector('[data-slot="sidebar-wrapper"]')!;

    await userEvent.click(screen.getByRole("textbox", { name: "Terminal input" }));
    await userEvent.keyboard("{Control>}b{/Control}");
    expect(wrapper.getAttribute("data-sidebar-state")).toBe("expanded");

    await userEvent.click(screen.getByRole("button", { name: "Outside" }));
    await userEvent.keyboard("{Control>}b{/Control}");
    await vi.waitFor(() => expect(wrapper.getAttribute("data-sidebar-state")).toBe("collapsed"));
  });

  it("aligns the sidebar toggle icon with the sidebar icon column on Linux", async () => {
    await page.viewport(1280, 800);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    document.documentElement.classList.add("wco");
    const previousFontSize = document.documentElement.style.fontSize;
    try {
      await using screen = await render(
        <AppSidebarLayout>
          <div className="fixed bottom-0 left-0 w-64">
            <SidebarFooter>
              <SidebarMenu className="flex-row items-center">
                <SidebarMenuItem>
                  <SidebarMenuButton aria-label="Settings" size="icon">
                    <svg className="size-4" data-testid="footer-icon" />
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarFooter>
          </div>
        </AppSidebarLayout>,
      );

      const triggerIcon = screen.container.querySelector<SVGElement>(
        '[data-sidebar="trigger"] svg',
      )!;
      const footerIcon = screen.container.querySelector<SVGElement>('[data-testid="footer-icon"]')!;

      for (const fontSize of [16, 18]) {
        document.documentElement.style.fontSize = `${fontSize}px`;
        await vi.waitFor(() => {
          const triggerRect = triggerIcon.getBoundingClientRect();
          const footerRect = footerIcon.getBoundingClientRect();
          expect(triggerRect.left + triggerRect.width / 2).toBeCloseTo(
            footerRect.left + footerRect.width / 2,
            1,
          );
        });
      }

      document.documentElement.style.fontSize = "16px";
      await page.viewport(375, 800);
      await vi.waitFor(() => {
        const mobileTriggerRect = triggerIcon.getBoundingClientRect();
        const mobileFooterRect = footerIcon.getBoundingClientRect();
        expect(mobileTriggerRect.left + mobileTriggerRect.width / 2).toBeCloseTo(
          mobileFooterRect.left + mobileFooterRect.width / 2,
          1,
        );
      });
    } finally {
      document.documentElement.classList.remove("wco");
      document.documentElement.style.fontSize = previousFontSize;
    }
  });
});
