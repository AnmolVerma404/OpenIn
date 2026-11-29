import {
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  TerminalSquareIcon,
  Trash2Icon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { pickProjectFolders } from "@/lib/folder-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { DefaultIdeSelector } from "@/components/ide/default-ide-selector";
import { getIdeById } from "@/constants/ides";
import { useProjectStore } from "@/store/use-project-store";

/**
 * GitHub Desktop-inspired left sidebar listing tracked project folders,
 * supporting selection, removal, and global theme/IDE configuration.
 */
export function ProjectSidebar() {
  const projects = useProjectStore((state) => state.projects);
  const selectedProjectId = useProjectStore((state) => state.selectedProjectId);
  const selectProject = useProjectStore((state) => state.selectProject);
  const addProject = useProjectStore((state) => state.addProject);
  const removeProject = useProjectStore((state) => state.removeProject);

  const handleAddFolder = async () => {
    const paths = await pickProjectFolders();
    for (const folderPath of paths) {
      addProject({ path: folderPath });
    }
  };

  return (
    <aside
      aria-label="Project sidebar"
      className="flex w-68 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground"
    >
      {/* Brand Header */}
      <header className="flex h-12 shrink-0 items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <TerminalSquareIcon className="size-4" aria-hidden="true" />
          </div>
          <span className="text-sm font-semibold tracking-tight">OpenIn</span>
        </div>
        <Badge variant="secondary">{projects.length}</Badge>
      </header>

      <Separator />

      {/* Project List */}
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-3">
        <div className="flex items-center justify-between px-2 py-1">
          <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
            Projects
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Add project folder"
            title="Add project folder"
            onClick={handleAddFolder}
          >
            <FolderPlusIcon />
          </Button>
        </div>

        {projects.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border p-4 text-center">
            <FolderOpenIcon
              className="size-6 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-xs font-medium text-foreground">
              No projects yet
            </p>
            <p className="text-xs text-muted-foreground">
              Drag and drop a folder into this window to add it.
            </p>
          </div>
        ) : (
          <nav aria-label="Workspace projects">
            <ul className="flex flex-col gap-1">
              {projects.map((project) => {
                const isSelected = project.id === selectedProjectId;
                const overrideIde = project.defaultIde
                  ? getIdeById(project.defaultIde)
                  : null;

                return (
                  <li key={project.id} className="group relative flex items-center">
                    <button
                      type="button"
                      onClick={() => selectProject(project.id)}
                      aria-current={isSelected ? "true" : undefined}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 pr-8 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                        isSelected
                          ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                          : "text-sidebar-foreground hover:bg-sidebar-accent/60",
                      )}
                    >
                      {isSelected ? (
                        <FolderOpenIcon
                          className="size-4 shrink-0 text-sidebar-primary"
                          aria-hidden="true"
                        />
                      ) : (
                        <FolderIcon
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate text-sm">{project.name}</span>
                        {overrideIde && (
                          <span className="truncate text-[11px] text-muted-foreground">
                            {overrideIde.name}
                          </span>
                        )}
                      </div>
                    </button>

                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove ${project.name}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        removeProject(project.id);
                      }}
                      className="absolute right-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2Icon />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>

      <Separator />

      {/* Sidebar Footer: Theme Switcher & Global Default IDE */}
      <footer className="flex h-12 shrink-0 items-center justify-between gap-2 px-3">
        <ThemeToggle />
        <DefaultIdeSelector />
      </footer>
    </aside>
  );
}
