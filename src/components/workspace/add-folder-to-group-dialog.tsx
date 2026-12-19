import { FolderIcon, FolderPlusIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { pickProjectFolders } from "@/lib/folder-picker";
import { useProjectStore } from "@/store/use-project-store";

export interface AddFolderToGroupDialogProps {
  groupId: string | null;
  onOpenChange: (open: boolean) => void;
  /** Optional callback fired whenever one or more folders are added to the group. */
  onFolderAdded?: (groupId: string) => void;
}

/**
 * Dialog for adding either existing saved OpenIn projects or newly browsed
 * filesystem folders directly into a specific Workspace Group.
 */
export function AddFolderToGroupDialog({
  groupId,
  onOpenChange,
  onFolderAdded,
}: AddFolderToGroupDialogProps) {
  const projects = useProjectStore((state) => state.projects);
  const groups = useProjectStore((state) => state.groups);
  const selectedGroupId = useProjectStore((state) => state.selectedGroupId);
  const addProject = useProjectStore((state) => state.addProject);
  const addProjectToGroup = useProjectStore((state) => state.addProjectToGroup);
  const selectGroup = useProjectStore((state) => state.selectGroup);

  const group = groupId
    ? (groups.find((item) => item.id === groupId) ?? null)
    : null;

  const availableProjects = group
    ? projects.filter((project) => !group.projectIds.includes(project.id))
    : [];

  const handleAddExistingProject = (projectId: string) => {
    if (!group) {
      return;
    }
    addProjectToGroup(group.id, projectId);
    onFolderAdded?.(group.id);
  };

  const handleBrowseFolder = async () => {
    if (!group) {
      return;
    }
    const paths = await pickProjectFolders();
    if (paths.length === 0) {
      return;
    }
    const wasGroupSelected = selectedGroupId === group.id;
    for (const folderPath of paths) {
      const project = addProject({ path: folderPath });
      addProjectToGroup(group.id, project.id);
    }
    if (wasGroupSelected) {
      selectGroup(group.id);
    }
    onFolderAdded?.(group.id);
  };

  return (
    <Dialog open={group !== null} onOpenChange={onOpenChange}>
      <DialogContent className="grid-cols-1 overflow-hidden sm:max-w-lg">
        <DialogHeader className="min-w-0 pr-6">
          <DialogTitle className="truncate">
            Add Folder to {group ? `"${group.name}"` : "Group"}
          </DialogTitle>
          <DialogDescription>
            Choose from your saved OpenIn projects or browse for a new folder on
            disk to add it directly to this workspace group.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleBrowseFolder()}
            className="w-full justify-center gap-2"
          >
            <FolderPlusIcon className="size-4" aria-hidden="true" />
            Browse Folder from Disk
          </Button>

          <Separator />

          <div className="flex min-w-0 flex-col gap-2">
            <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
              Saved Projects
            </span>

            {availableProjects.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                All saved projects are already in this group. Use{" "}
                <strong className="font-medium text-foreground">
                  Browse Folder from Disk
                </strong>{" "}
                above to add a new folder.
              </p>
            ) : (
              <ul
                aria-label="Available saved projects"
                className="flex max-h-56 min-w-0 flex-col gap-1.5 overflow-x-hidden overflow-y-auto pr-1"
              >
                {availableProjects.map((project) => (
                  <li
                    key={project.id}
                    className="flex min-w-0 items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3 py-2"
                  >
                    <FolderIcon
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-foreground">
                        {project.name}
                      </p>
                      <p
                        className="truncate font-mono text-[11px] text-muted-foreground"
                        title={project.path}
                      >
                        {project.path}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      className="shrink-0"
                      aria-label={`Add ${project.name} to ${group?.name ?? "group"}`}
                      onClick={() => handleAddExistingProject(project.id)}
                    >
                      <PlusIcon data-icon="inline-start" />
                      Add
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
