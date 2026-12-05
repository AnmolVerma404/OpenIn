import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  CheckIcon,
  DatabaseBackupIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  LayersIcon,
  PinIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { openFolderInFileManager } from "@/lib/file-manager";
import { pickProjectFolders } from "@/lib/folder-picker";
import { openGroupInIde } from "@/lib/tauri-launcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { OpenInLogo } from "@/components/brand/openin-logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { DefaultIdeSelector } from "@/components/ide/default-ide-selector";
import { CreateGroupDialog } from "@/components/workspace/create-group-dialog";
import { GroupActionsMenu } from "@/components/workspace/group-actions-menu";
import { ProjectActionsMenu } from "@/components/workspace/project-actions-menu";
import { WorkspaceBackupDialog } from "@/components/workspace/workspace-backup-dialog";
import { getIdeById } from "@/constants/ides";
import { useProjectStore } from "@/store/use-project-store";
import type { Project } from "@/types/project";

/**
 * GitHub Desktop-inspired left sidebar listing tracked project folders,
 * supporting pinning, selection, inline rename, removal, and global theme/IDE configuration.
 */
export function ProjectSidebar() {
  const projects = useProjectStore((state) => state.projects);
  const selectedProjectId = useProjectStore((state) => state.selectedProjectId);
  const groups = useProjectStore((state) => state.groups);
  const selectedGroupId = useProjectStore((state) => state.selectedGroupId);
  const defaultIde = useProjectStore((state) => state.defaultIde);
  const customIdes = useProjectStore((state) => state.customIdes);
  const selectProject = useProjectStore((state) => state.selectProject);
  const selectGroup = useProjectStore((state) => state.selectGroup);
  const addProject = useProjectStore((state) => state.addProject);
  const updateProject = useProjectStore((state) => state.updateProject);
  const togglePinProject = useProjectStore((state) => state.togglePinProject);
  const removeProject = useProjectStore((state) => state.removeProject);
  const updateGroup = useProjectStore((state) => state.updateGroup);
  const removeGroup = useProjectStore((state) => state.removeGroup);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [draftGroupName, setDraftGroupName] = useState("");
  const [backupOpen, setBackupOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const groupInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingId]);

  useEffect(() => {
    if (editingGroupId) {
      groupInputRef.current?.focus();
      groupInputRef.current?.select();
    }
  }, [editingGroupId]);

  const handleAddFolder = async () => {
    const paths = await pickProjectFolders();
    for (const folderPath of paths) {
      addProject({ path: folderPath });
    }
  };

  const startEditing = (id: string, currentName: string) => {
    setEditingId(id);
    setDraftName(currentName);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setDraftName("");
  };

  const handleRenameSubmit = (event: FormEvent, id: string, currentName: string) => {
    event.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed) {
      return;
    }
    if (trimmed !== currentName) {
      updateProject(id, { name: trimmed });
    }
    cancelEditing();
  };

  const handleRenameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEditing();
    }
  };

  const startEditingGroup = (id: string, currentName: string) => {
    setEditingGroupId(id);
    setDraftGroupName(currentName);
  };

  const cancelEditingGroup = () => {
    setEditingGroupId(null);
    setDraftGroupName("");
  };

  const handleGroupRenameSubmit = (
    event: FormEvent,
    id: string,
    currentName: string,
  ) => {
    event.preventDefault();
    const trimmed = draftGroupName.trim();
    if (!trimmed) {
      return;
    }
    if (trimmed !== currentName) {
      updateGroup(id, { name: trimmed });
    }
    cancelEditingGroup();
  };

  const handleGroupRenameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEditingGroup();
    }
  };

  const pinnedProjects = projects.filter((project) => project.pinned);
  const unpinnedProjects = projects.filter((project) => !project.pinned);

  const renderProjectRow = (project: Project) => {
    const isSelected = project.id === selectedProjectId;
    const isEditing = editingId === project.id;
    const overrideIde = project.defaultIde
      ? getIdeById(project.defaultIde, customIdes)
      : null;

    if (isEditing) {
      const trimmedDraft = draftName.trim();
      return (
        <li key={project.id}>
          <form
            onSubmit={(event) =>
              handleRenameSubmit(event, project.id, project.name)
            }
            className="flex items-center gap-1 rounded-lg bg-sidebar-accent px-2 py-1.5"
          >
            <input
              ref={inputRef}
              type="text"
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              onKeyDown={handleRenameKeyDown}
              aria-label={`Edit name for ${project.name}`}
              className="h-6 min-w-0 flex-1 rounded-sm border border-input bg-background px-1.5 text-xs font-medium text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            />
            <Button
              type="submit"
              variant="ghost"
              size="icon-xs"
              disabled={!trimmedDraft}
              aria-label={`Save name for ${project.name}`}
              title="Save"
            >
              <CheckIcon />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={cancelEditing}
              aria-label={`Cancel rename for ${project.name}`}
              title="Cancel"
            >
              <XIcon />
            </Button>
          </form>
        </li>
      );
    }

    return (
      <li key={project.id} className="group relative flex items-center">
        <button
          type="button"
          onClick={() => selectProject(project.id)}
          aria-current={isSelected ? "true" : undefined}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 pr-9 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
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

        <div className="absolute right-1.5 flex items-center opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 has-data-popup-open:opacity-100">
          <ProjectActionsMenu
            project={project}
            onOpenInFileManager={() => {
              void openFolderInFileManager(project.path).catch(() => {
                // Non-blocking error; detailed feedback is shown in the details pane.
              });
            }}
            onCopyPath={() => {
              void navigator.clipboard?.writeText(project.path).catch(() => {});
            }}
            onTogglePin={() => togglePinProject(project.id)}
            onRename={() => startEditing(project.id, project.name)}
            onRemove={() => removeProject(project.id)}
          />
        </div>
      </li>
    );
  };

  return (
    <aside
      aria-label="Project sidebar"
      className="flex w-68 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground"
    >
      {/* Brand Header */}
      <header className="flex h-12 shrink-0 items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <OpenInLogo className="size-7" />
          <span className="text-sm font-semibold tracking-tight">OpenIn</span>
        </div>
        <Badge variant="secondary">{projects.length}</Badge>
      </header>

      <Separator />

      {/* Project List */}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
        {projects.length === 0 ? (
          <>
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
          </>
        ) : (
          <nav aria-label="Workspace projects" className="flex flex-col gap-3">
            {/* Workspace Groups Section */}
            <section aria-label="Workspace groups" className="flex flex-col gap-1">
              <div className="flex items-center justify-between px-2 py-1">
                <span className="flex items-center gap-1.5 text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  <LayersIcon className="size-3" aria-hidden="true" />
                  Groups
                </span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Create workspace group"
                  title="Create workspace group"
                  onClick={() => setCreateGroupOpen(true)}
                >
                  <PlusIcon />
                </Button>
              </div>
              {groups.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {groups.map((group) => {
                    const isSelected = group.id === selectedGroupId;
                    const isEditing = editingGroupId === group.id;

                    if (isEditing) {
                      const trimmedDraft = draftGroupName.trim();
                      return (
                        <li key={group.id}>
                          <form
                            onSubmit={(event) =>
                              handleGroupRenameSubmit(event, group.id, group.name)
                            }
                            className="flex items-center gap-1 rounded-lg bg-sidebar-accent px-2 py-1.5"
                          >
                            <input
                              ref={groupInputRef}
                              type="text"
                              value={draftGroupName}
                              onChange={(event) =>
                                setDraftGroupName(event.target.value)
                              }
                              onKeyDown={handleGroupRenameKeyDown}
                              aria-label={`Edit name for group ${group.name}`}
                              className="h-6 min-w-0 flex-1 rounded-sm border border-input bg-background px-1.5 text-xs font-medium text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                            />
                            <Button
                              type="submit"
                              variant="ghost"
                              size="icon-xs"
                              disabled={!trimmedDraft}
                              aria-label={`Save name for group ${group.name}`}
                              title="Save"
                            >
                              <CheckIcon />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              onClick={cancelEditingGroup}
                              aria-label={`Cancel rename for group ${group.name}`}
                              title="Cancel"
                            >
                              <XIcon />
                            </Button>
                          </form>
                        </li>
                      );
                    }

                    const memberProjects = group.projectIds
                      .map((pid) => projects.find((p) => p.id === pid))
                      .filter((p): p is Project => Boolean(p));

                    return (
                      <li
                        key={group.id}
                        className="group relative flex items-center"
                      >
                        <button
                          type="button"
                          onClick={() => selectGroup(group.id)}
                          aria-current={isSelected ? "true" : undefined}
                          className={cn(
                            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 pr-9 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                            isSelected
                              ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                              : "text-sidebar-foreground hover:bg-sidebar-accent/60",
                          )}
                        >
                          <LayersIcon
                            className={cn(
                              "size-4 shrink-0",
                              isSelected
                                ? "text-sidebar-primary"
                                : "text-muted-foreground",
                            )}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1 truncate text-sm">
                            {group.name}
                          </span>
                          <Badge
                            variant="secondary"
                            className="shrink-0 group-hover:opacity-0 group-focus-within:opacity-0"
                          >
                            {group.projectIds.length}
                          </Badge>
                        </button>

                        <div className="absolute right-1.5 flex items-center opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 has-data-popup-open:opacity-100">
                          <GroupActionsMenu
                            group={group}
                            onOpenAll={() => {
                              void openGroupInIde(
                                memberProjects,
                                defaultIde,
                                customIdes,
                                group.defaultIde,
                              ).catch(() => {});
                            }}
                            onRename={() =>
                              startEditingGroup(group.id, group.name)
                            }
                            onDelete={() => removeGroup(group.id)}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {pinnedProjects.length > 0 && (
              <section aria-label="Pinned projects" className="flex flex-col gap-1">
                <div className="flex items-center justify-between px-2 py-1">
                  <span className="flex items-center gap-1.5 text-xs font-medium tracking-wider text-muted-foreground uppercase">
                    <PinIcon className="size-3" aria-hidden="true" />
                    Pinned
                  </span>
                  {unpinnedProjects.length === 0 && (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Add project folder"
                      title="Add project folder"
                      onClick={handleAddFolder}
                    >
                      <FolderPlusIcon />
                    </Button>
                  )}
                </div>
                <ul className="flex flex-col gap-1">
                  {pinnedProjects.map(renderProjectRow)}
                </ul>
              </section>
            )}

            {unpinnedProjects.length > 0 && (
              <section aria-label="All projects" className="flex flex-col gap-1">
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
                <ul className="flex flex-col gap-1">
                  {unpinnedProjects.map(renderProjectRow)}
                </ul>
              </section>
            )}
          </nav>
        )}
      </div>

      <Separator />

      {/* Sidebar Footer: Theme Switcher, Backup/Restore & Global Default IDE */}
      <footer className="flex h-12 shrink-0 items-center justify-between gap-2 px-3">
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Backup and restore workspace"
            title="Backup & Restore Workspace"
            onClick={() => setBackupOpen(true)}
            className="text-muted-foreground hover:text-foreground"
          >
            <DatabaseBackupIcon />
          </Button>
        </div>
        <DefaultIdeSelector />
      </footer>

      <WorkspaceBackupDialog open={backupOpen} onOpenChange={setBackupOpen} />
      <CreateGroupDialog
        open={createGroupOpen}
        onOpenChange={setCreateGroupOpen}
      />
    </aside>
  );
}
