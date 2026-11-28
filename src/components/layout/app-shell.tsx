import { FolderGit2Icon, FolderOpenIcon, TerminalSquareIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useTheme } from "@/components/theme/theme-provider";
import { getIdeById } from "@/constants/ides";
import { useProjectStore } from "@/store/use-project-store";

/**
 * Root desktop layout skeleton inspired by GitHub Desktop:
 * - Left sidebar: workspace/folder navigation & app-level controls
 * - Right main pane: selected project details & editor launch actions
 */
export function AppShell() {
  const { theme, resolvedTheme } = useTheme();
  const defaultIde = useProjectStore((state) => state.defaultIde);
  const defaultIdeLabel = getIdeById(defaultIde).name;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      {/* Left Sidebar */}
      <aside
        aria-label="Project sidebar"
        className="flex w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground"
      >
        {/* Brand Header */}
        <header className="flex h-12 shrink-0 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <TerminalSquareIcon className="size-4" aria-hidden="true" />
            </div>
            <span className="text-sm font-semibold tracking-tight">OpenIn</span>
          </div>
          <Badge variant="secondary">v0.1</Badge>
        </header>

        <Separator />

        {/* Project List Placeholder (populated in Phase 2 & 3) */}
        <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-3">
          <div className="px-2 py-1 text-xs font-medium tracking-wider text-muted-foreground uppercase">
            Projects
          </div>
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border p-4 text-center">
            <FolderOpenIcon
              className="size-6 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-xs font-medium text-foreground">
              No projects yet
            </p>
            <p className="text-xs text-muted-foreground">
              Workspace folders will appear here.
            </p>
          </div>
        </div>

        <Separator />

        {/* Sidebar Footer: Theme Switcher */}
        <footer className="flex h-12 shrink-0 items-center justify-between px-3">
          <ThemeToggle />
          <span className="text-xs text-muted-foreground">
            Default: {defaultIdeLabel}
          </span>
        </footer>
      </aside>

      {/* Main Content Area */}
      <main
        aria-label="Workspace details"
        className="flex flex-1 flex-col overflow-hidden bg-background"
      >
        {/* Top Context Bar */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-6">
          <span className="text-sm font-medium text-muted-foreground">
            Workspace Overview
          </span>
          <Badge variant="outline" className="capitalize">
            Theme: {theme}
            {theme === "system" ? ` (${resolvedTheme})` : ""}
          </Badge>
        </header>

        {/* Main Pane Skeleton */}
        <section className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <FolderGit2Icon className="size-7" aria-hidden="true" />
          </div>
          <div className="flex max-w-md flex-col gap-1.5">
            <h1 className="text-xl font-semibold tracking-tight">
              Welcome to OpenIn
            </h1>
            <p className="text-sm text-muted-foreground">
              Select a project folder from the sidebar—or drag and drop a folder
              into this window—to launch it in your preferred code editor.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
