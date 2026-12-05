import { useEffect, useState, type FormEvent } from "react";
import { AlertCircleIcon, CheckIcon, FolderIcon, LayersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/use-project-store";

export interface CreateGroupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Modal dialog for creating a new Workspace Group (launch macro) and selecting
 * its initial member project folders.
 */
export function CreateGroupDialog({
  open,
  onOpenChange,
}: CreateGroupDialogProps) {
  const projects = useProjectStore((state) => state.projects);
  const addGroup = useProjectStore((state) => state.addGroup);

  const [name, setName] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setName("");
      setSelectedIds([]);
      setError(null);
    }
  }, [open]);

  const toggleProject = (projectId: string) => {
    setSelectedIds((prev) =>
      prev.includes(projectId)
        ? prev.filter((id) => id !== projectId)
        : [...prev, projectId],
    );
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Group name cannot be empty.");
      return;
    }

    try {
      addGroup({ name: trimmed, projectIds: selectedIds });
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create workspace group.",
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create Workspace Group</DialogTitle>
          <DialogDescription>
            Group related project folders together so you can open all of them
            simultaneously in one click.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="workspace-group-name"
              className="text-xs font-medium text-foreground"
            >
              Group Name
            </label>
            <Input
              id="workspace-group-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
              placeholder="e.g., Full-Stack App, Payments Platform"
              autoComplete="off"
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground">
              Member Folders{" "}
              <span className="font-normal text-muted-foreground">
                ({selectedIds.length} selected)
              </span>
            </span>

            {projects.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                No project folders added yet. You can create the group now and
                add folders later.
              </p>
            ) : (
              <ul className="flex max-h-52 flex-col gap-1 overflow-y-auto rounded-lg border border-border bg-muted/20 p-1.5">
                {projects.map((project) => {
                  const checked = selectedIds.includes(project.id);
                  return (
                    <li key={project.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => toggleProject(project.id)}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          checked
                            ? "bg-accent text-accent-foreground font-medium"
                            : "text-foreground hover:bg-muted/70",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-4 shrink-0 items-center justify-center rounded border",
                            checked
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-input bg-background",
                          )}
                          aria-hidden="true"
                        >
                          {checked && <CheckIcon className="size-3" />}
                        </span>
                        <FolderIcon
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {project.name}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-destructive"
            >
              <AlertCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm">
              <LayersIcon data-icon="inline-start" />
              Create Group
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
