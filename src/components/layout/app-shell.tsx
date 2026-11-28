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
  const { isDragging } = useFolderDrop();

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-background text-foreground">
      <ProjectSidebar />
      <ProjectDetails />
      <DropOverlay visible={isDragging} />
    </div>
  );
}
