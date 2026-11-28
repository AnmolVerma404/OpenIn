import { AlertCircleIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFolderDrop } from "@/hooks/use-folder-drop";
import { DropOverlay } from "@/components/layout/drop-overlay";
import { ProjectSidebar } from "@/components/sidebar/project-sidebar";
import { ProjectDetails } from "@/components/workspace/project-details";

/**
 * Root desktop layout inspired by GitHub Desktop:
 * - Global OS folder drag-and-drop listener + visual drop overlay
 * - Left sidebar: workspace/folder navigation & app-level controls
 * - Right main pane: selected project details & editor launch actions
 */
export function AppShell() {
  const { isDragging, dropError, clearDropError } = useFolderDrop();

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-background text-foreground">
      <ProjectSidebar />
      <ProjectDetails />
      <DropOverlay visible={isDragging} />

      {dropError && (
        <div
          role="alert"
          className="fixed right-4 bottom-4 z-50 flex max-w-md items-center gap-2.5 rounded-lg border border-destructive/30 bg-card px-3.5 py-2.5 text-xs text-foreground shadow-lg"
        >
          <AlertCircleIcon
            className="size-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <span className="flex-1">{dropError}</span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Dismiss drop error"
            onClick={clearDropError}
          >
            <XIcon />
          </Button>
        </div>
      )}
    </div>
  );
}
