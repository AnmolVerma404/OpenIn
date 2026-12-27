import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircleIcon,
  ExternalLinkIcon,
  GlobeIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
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
import {
  generateCustomLinkId,
  getCustomLinks,
  mergeCustomLinks,
  normalizeCustomLinkUrl,
} from "@/lib/git-remotes";
import { openExternalUrl } from "@/lib/ide-discovery";
import { useProjectStore } from "@/store/use-project-store";
import type { Project, ProjectLink } from "@/types/project";

export interface ManageProjectLinksDialogProps {
  project: Project;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Dialog for adding, editing, opening, and removing custom web links
 * (Docs, Staging, Production, Jira/Linear, Figma, etc.) attached to a project folder.
 */
export function ManageProjectLinksDialog({
  project,
  open,
  onOpenChange,
}: ManageProjectLinksDialogProps) {
  const updateProject = useProjectStore((state) => state.updateProject);
  const customLinks = getCustomLinks(project);

  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setLabel("");
      setUrl("");
      setEditingId(null);
      setError(null);
    }
  }, [open, project.id]);

  const resetForm = () => {
    setLabel("");
    setUrl("");
    setEditingId(null);
    setError(null);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setError("Please enter a short label (e.g., Docs, Staging, Production).");
      return;
    }

    const normalizedUrl = normalizeCustomLinkUrl(url);
    if (!normalizedUrl) {
      setError("Please enter a valid http:// or https:// URL.");
      return;
    }

    const urlLower = normalizedUrl.toLowerCase();
    const duplicate = (project.links ?? []).find(
      (existing) =>
        existing.id !== editingId && existing.url.toLowerCase() === urlLower,
    );
    if (duplicate) {
      setError(`This URL is already saved under "${duplicate.label}".`);
      return;
    }

    let nextCustomLinks: ProjectLink[];
    if (editingId) {
      nextCustomLinks = customLinks.map((item) =>
        item.id === editingId
          ? { ...item, label: trimmedLabel, url: normalizedUrl }
          : item,
      );
    } else {
      nextCustomLinks = [
        ...customLinks,
        {
          id: generateCustomLinkId(),
          label: trimmedLabel,
          url: normalizedUrl,
          kind: "custom",
        },
      ];
    }

    const merged = mergeCustomLinks(project.links, nextCustomLinks);
    updateProject(project.id, {
      links: merged.length > 0 ? merged : undefined,
    });
    resetForm();
  };

  const handleStartEdit = (link: ProjectLink) => {
    setEditingId(link.id);
    setLabel(link.label);
    setUrl(link.url);
    setError(null);
  };

  const handleDelete = (linkId: string) => {
    const nextCustomLinks = customLinks.filter((item) => item.id !== linkId);
    const merged = mergeCustomLinks(project.links, nextCustomLinks);
    updateProject(project.id, {
      links: merged.length > 0 ? merged : undefined,
    });
    if (editingId === linkId) {
      resetForm();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid-cols-1 overflow-hidden sm:max-w-lg">
        <DialogHeader className="min-w-0 pr-6">
          <DialogTitle className="truncate">
            Links for &ldquo;{project.name}&rdquo;
          </DialogTitle>
          <DialogDescription>
            Attach quick web links (such as Docs, Staging, Production, Jira, or
            Figma) to open directly from this project&apos;s details card.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="project-link-label"
                className="text-xs font-medium text-foreground"
              >
                Label
              </label>
              <input
                id="project-link-label"
                type="text"
                value={label}
                onChange={(event) => {
                  setLabel(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="Docs"
                autoFocus
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
              <label
                htmlFor="project-link-url"
                className="text-xs font-medium text-foreground"
              >
                URL
              </label>
              <input
                id="project-link-url"
                type="text"
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="https://docs.example.com"
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            {editingId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetForm}
              >
                Cancel Edit
              </Button>
            )}
            <Button type="submit" size="sm">
              <PlusIcon data-icon="inline-start" />
              {editingId ? "Save Link" : "Add Link"}
            </Button>
          </div>
        </form>

        {customLinks.length > 0 && (
          <>
            <Separator />
            <div className="flex min-w-0 flex-col gap-2">
              <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                Saved Links ({customLinks.length})
              </span>
              <ul
                aria-label="Saved custom links"
                className="flex max-h-48 min-w-0 flex-col gap-1.5 overflow-x-hidden overflow-y-auto pr-1"
              >
                {customLinks.map((link) => (
                  <li
                    key={link.id}
                    className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2"
                  >
                    <GlobeIcon
                      className="size-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-foreground">
                        {link.label}
                      </p>
                      <p
                        className="truncate font-mono text-[11px] text-muted-foreground"
                        title={link.url}
                      >
                        {link.url}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Open ${link.label}`}
                        title={`Open ${link.url}`}
                        onClick={() => void openExternalUrl(link.url)}
                      >
                        <ExternalLinkIcon />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Edit ${link.label}`}
                        title="Edit link"
                        onClick={() => handleStartEdit(link)}
                      >
                        <PencilIcon />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Remove ${link.label}`}
                        title="Remove link"
                        onClick={() => handleDelete(link.id)}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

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
