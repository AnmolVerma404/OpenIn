import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DatabaseBackupIcon,
  FolderIcon,
  FolderInputIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  LayersIcon,
  PinIcon,
  PlugIcon,
  PlusIcon,
  RotateCcwIcon,
  XIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { openFolderInFileManager } from "@/lib/file-manager";
import { pickProjectFolders } from "@/lib/folder-picker";
import { openGroupInIde } from "@/lib/tauri-launcher";
import { isDevWorkspaceMode } from "@/lib/workspace-storage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { OpenInLogo } from "@/components/brand/openin-logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { DefaultIdeSelector } from "@/components/ide/default-ide-selector";
import { AddByPathDialog } from "@/components/workspace/add-by-path-dialog";
import { AddFolderToGroupDialog } from "@/components/workspace/add-folder-to-group-dialog";
import { ConfirmDeleteDialog } from "@/components/workspace/confirm-delete-dialog";
import { CreateGroupDialog } from "@/components/workspace/create-group-dialog";
import { GroupActionsMenu } from "@/components/workspace/group-actions-menu";
import { McpSetupDialog } from "@/components/workspace/mcp-setup-dialog";
import { ProjectActionsMenu } from "@/components/workspace/project-actions-menu";
import { WorkspaceBackupDialog } from "@/components/workspace/workspace-backup-dialog";
import { getIdeById } from "@/constants/ides";
import { useProjectStore } from "@/store/use-project-store";
import type { Project, ProjectGroup } from "@/types/project";

type DragPayload =
  | { kind: "project"; projectId: string; sourceGroupId: string | null }
  | { kind: "group"; groupId: string };

const SIDEBAR_DRAG_MIME = "application/x-openin-sidebar-item";

/**
 * GitHub Desktop-inspired left sidebar featuring a unified collapsible folder tree
 * (Workspace Groups with nested folders + standalone folders), drag-to-group and
 * drag-to-reorder support, pinning, inline rename, backup/restore, and global theme/IDE controls.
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
  const removeProjectFromGroup = useProjectStore(
    (state) => state.removeProjectFromGroup,
  );
  const moveProjectToGroup = useProjectStore(
    (state) => state.moveProjectToGroup,
  );
  const reorderProjects = useProjectStore((state) => state.reorderProjects);
  const reorderGroups = useProjectStore((state) => state.reorderGroups);
  const resetToDevDemoWorkspace = useProjectStore(
    (state) => state.resetToDevDemoWorkspace,
  );
  const devWorkspaceMode = isDevWorkspaceMode();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [draftGroupName, setDraftGroupName] = useState("");
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [mcpSetupOpen, setMcpSetupOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [addByPathOpen, setAddByPathOpen] = useState(false);
  const [addFolderGroupId, setAddFolderGroupId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: "project"; id: string; name: string }
    | { kind: "group"; id: string; name: string }
    | null
  >(null);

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

  const handleRenameSubmit = (
    event: FormEvent,
    id: string,
    currentName: string,
  ) => {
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

  const toggleGroupCollapsed = (groupId: string) => {
    setCollapsedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  };

  const readDragPayload = (event: DragEvent): DragPayload | null => {
    if (dragPayload) {
      return dragPayload;
    }
    try {
      const raw = event.dataTransfer.getData(SIDEBAR_DRAG_MIME);
      return raw ? (JSON.parse(raw) as DragPayload) : null;
    } catch {
      return null;
    }
  };

  const startDrag = (event: DragEvent, payload: DragPayload) => {
    setDragPayload(payload);
    event.dataTransfer.effectAllowed = "copyMove";
    try {
      event.dataTransfer.setData(SIDEBAR_DRAG_MIME, JSON.stringify(payload));
    } catch {
      // Ignore synthetic drag events in jsdom tests.
    }
  };

  const clearDragState = () => {
    setDragPayload(null);
    setDropTargetKey(null);
  };

  const handleDropOnGroup = (event: DragEvent, targetGroupId: string) => {
    event.preventDefault();
    event.stopPropagation();
    const payload = readDragPayload(event);
    clearDragState();
    if (!payload) {
      return;
    }

    if (payload.kind === "project") {
      const copy = event.ctrlKey || event.altKey || event.metaKey;
      moveProjectToGroup(
        payload.projectId,
        targetGroupId,
        payload.sourceGroupId,
        copy,
      );
      setCollapsedGroupIds((prev) => {
        if (!prev.has(targetGroupId)) {
          return prev;
        }
        const next = new Set(prev);
        next.delete(targetGroupId);
        return next;
      });
    } else if (payload.kind === "group") {
      reorderGroups(payload.groupId, targetGroupId);
    }
  };

  const handleDropOnStandaloneProject = (
    event: DragEvent,
    targetProjectId: string,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const payload = readDragPayload(event);
    clearDragState();
    if (!payload || payload.kind !== "project") {
      return;
    }

    if (payload.sourceGroupId) {
      removeProjectFromGroup(payload.sourceGroupId, payload.projectId);
    }
    reorderProjects(payload.projectId, targetProjectId);
  };

  const handleDropOnRootHeader = (event: DragEvent) => {
    event.preventDefault();
    const payload = readDragPayload(event);
    clearDragState();
    if (payload?.kind === "project" && payload.sourceGroupId) {
      removeProjectFromGroup(payload.sourceGroupId, payload.projectId);
    }
  };

  const groupedProjectIds = new Set<string>(
    groups.flatMap((group) => group.projectIds),
  );
  const pinnedProjects = projects.filter((project) => project.pinned);
  const standaloneProjects = projects.filter(
    (project) => !project.pinned && !groupedProjectIds.has(project.id),
  );

  const renderProjectRow = (
    project: Project,
    sourceGroupId: string | null,
  ) => {
    const isSelected =
      selectedGroupId === null && project.id === selectedProjectId;
    const isEditing = editingId === project.id && sourceGroupId === null;
    const overrideIde = project.defaultIde
      ? getIdeById(project.defaultIde, customIdes)
      : null;
    const rowKey = sourceGroupId
      ? `${sourceGroupId}:${project.id}`
      : project.id;
    const isDropTarget =
      sourceGroupId === null && dropTargetKey === `project:${project.id}`;

    if (isEditing || (editingId === project.id && sourceGroupId !== null)) {
      const trimmedDraft = draftName.trim();
      return (
        <li key={rowKey}>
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
      <li
        key={rowKey}
        draggable
        onDragStart={(event) =>
          startDrag(event, {
            kind: "project",
            projectId: project.id,
            sourceGroupId,
          })
        }
        onDragEnd={clearDragState}
        onDragOver={(event) => {
          if (sourceGroupId === null && dragPayload?.kind === "project") {
            event.preventDefault();
            event.stopPropagation();
            setDropTargetKey(`project:${project.id}`);
          }
        }}
        onDragLeave={() => {
          if (dropTargetKey === `project:${project.id}`) {
            setDropTargetKey(null);
          }
        }}
        onDrop={(event) => {
          if (sourceGroupId === null) {
            handleDropOnStandaloneProject(event, project.id);
          }
        }}
        className={cn(
          "group relative flex items-center rounded-lg",
          isDropTarget && "ring-2 ring-sidebar-primary/60",
        )}
      >
        <button
          type="button"
          onClick={() => selectProject(project.id)}
          aria-current={isSelected ? "true" : undefined}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 pr-9 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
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
              void openFolderInFileManager(project.path).catch(() => {});
            }}
            onCopyPath={() => {
              void navigator.clipboard?.writeText(project.path).catch(() => {});
            }}
            onTogglePin={() => togglePinProject(project.id)}
            onRename={() => startEditing(project.id, project.name)}
            onRemove={() =>
              setPendingDelete({
                kind: "project",
                id: project.id,
                name: project.name,
              })
            }
          />
        </div>
      </li>
    );
  };

  const renderGroupBranch = (group: ProjectGroup) => {
    const isSelected = group.id === selectedGroupId;
    const isEditing = editingGroupId === group.id;
    const isCollapsed = collapsedGroupIds.has(group.id);
    const isDropTarget = dropTargetKey === `group:${group.id}`;

    const memberProjects = group.projectIds
      .map((pid) => projects.find((project) => project.id === pid))
      .filter((project): project is Project => Boolean(project));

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
              onChange={(event) => setDraftGroupName(event.target.value)}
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

    return (
      <li key={group.id} className="flex flex-col">
        <div
          draggable
          onDragStart={(event) =>
            startDrag(event, { kind: "group", groupId: group.id })
          }
          onDragEnd={clearDragState}
          onDragOver={(event) => {
            if (dragPayload) {
              event.preventDefault();
              event.stopPropagation();
              setDropTargetKey(`group:${group.id}`);
            }
          }}
          onDragLeave={() => {
            if (dropTargetKey === `group:${group.id}`) {
              setDropTargetKey(null);
            }
          }}
          onDrop={(event) => handleDropOnGroup(event, group.id)}
          className={cn(
            "group relative flex items-center rounded-lg transition-colors",
            isSelected
              ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
              : "text-sidebar-foreground hover:bg-sidebar-accent/60",
            isDropTarget && "bg-sidebar-accent ring-2 ring-sidebar-primary/60",
          )}
        >
          <button
            type="button"
            aria-label={
              isCollapsed ? `Expand ${group.name}` : `Collapse ${group.name}`
            }
            aria-expanded={!isCollapsed}
            onClick={(event) => {
              event.stopPropagation();
              toggleGroupCollapsed(group.id);
            }}
            className="ml-1 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            {isCollapsed ? (
              <ChevronRightIcon className="size-3.5" aria-hidden="true" />
            ) : (
              <ChevronDownIcon className="size-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => selectGroup(group.id)}
            aria-current={isSelected ? "true" : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-9 pl-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <LayersIcon
              className={cn(
                "size-4 shrink-0",
                isSelected ? "text-sidebar-primary" : "text-muted-foreground",
              )}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate text-sm">
              {group.name}
            </span>
            <Badge variant="secondary" className="shrink-0">
              {memberProjects.length}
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
              onAddFolder={() => setAddFolderGroupId(group.id)}
              onRename={() => startEditingGroup(group.id, group.name)}
              onDelete={() =>
                setPendingDelete({
                  kind: "group",
                  id: group.id,
                  name: group.name,
                })
              }
            />
          </div>
        </div>

        {!isCollapsed && memberProjects.length > 0 && (
          <ul
            aria-label={`${group.name} folders`}
            className="mt-0.5 ml-4 flex flex-col gap-0.5 border-l border-sidebar-border pl-2"
          >
            {memberProjects.map((project) =>
              renderProjectRow(project, group.id),
            )}
          </ul>
        )}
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
        <div className="flex items-center gap-1.5">
          {devWorkspaceMode && (
            <>
              <Badge
                variant="outline"
                title="Dev mode uses isolated workspace.dev.json"
                className="font-mono text-[10px]"
              >
                DEV
              </Badge>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Reset dev demo workspace"
                title="Reset dev demo workspace (workspace.dev.json)"
                onClick={resetToDevDemoWorkspace}
                className="text-muted-foreground hover:text-foreground"
              >
                <RotateCcwIcon />
              </Button>
            </>
          )}
          <Badge variant="secondary">{projects.length}</Badge>
        </div>
      </header>

      <Separator />

      {/* Unified Collapsible Project & Group Tree */}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
        {projects.length === 0 && groups.length === 0 ? (
          <>
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                Projects
              </span>
              <div className="flex items-center gap-0.5">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Add folder by path"
                  title="Add folder by path"
                  onClick={() => setAddByPathOpen(true)}
                >
                  <FolderInputIcon />
                </Button>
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
            {pinnedProjects.length > 0 && (
              <section
                aria-label="Pinned projects"
                className="flex flex-col gap-1"
              >
                <div className="flex items-center justify-between px-2 py-1">
                  <span className="flex items-center gap-1.5 text-xs font-medium tracking-wider text-muted-foreground uppercase">
                    <PinIcon className="size-3" aria-hidden="true" />
                    Pinned
                  </span>
                </div>
                <ul className="flex flex-col gap-0.5">
                  {pinnedProjects.map((project) =>
                    renderProjectRow(project, null),
                  )}
                </ul>
              </section>
            )}

            <section
              aria-label="All projects"
              onDragOver={(event) => {
                if (
                  dragPayload?.kind === "project" &&
                  dragPayload.sourceGroupId
                ) {
                  event.preventDefault();
                  setDropTargetKey("root");
                }
              }}
              onDragLeave={() => {
                if (dropTargetKey === "root") {
                  setDropTargetKey(null);
                }
              }}
              onDrop={handleDropOnRootHeader}
              className="flex flex-col gap-1"
            >
              <div
                className={cn(
                  "flex items-center justify-between rounded-md px-2 py-1 transition-colors",
                  dropTargetKey === "root" &&
                    "bg-sidebar-accent ring-1 ring-sidebar-primary/60",
                )}
              >
                <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  Projects
                </span>
                <div className="flex items-center gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Create workspace group"
                    title="Create workspace group"
                    onClick={() => setCreateGroupOpen(true)}
                  >
                    <PlusIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Add folder by path"
                    title="Add folder by path"
                    onClick={() => setAddByPathOpen(true)}
                  >
                    <FolderInputIcon />
                  </Button>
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
              </div>

              {(groups.length > 0 || standaloneProjects.length > 0) && (
                <ul className="flex flex-col gap-0.5">
                  {groups.map(renderGroupBranch)}
                  {standaloneProjects.map((project) =>
                    renderProjectRow(project, null),
                  )}
                </ul>
              )}
            </section>
          </nav>
        )}
      </div>

      <Separator />

      {/* Sidebar Footer: Theme Switcher, Backup/Restore, MCP Setup & Global Default IDE */}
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
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="MCP server setup"
            title="MCP Server Setup (AI Integration)"
            onClick={() => setMcpSetupOpen(true)}
            className="text-muted-foreground hover:text-foreground"
          >
            <PlugIcon />
          </Button>
        </div>
        <DefaultIdeSelector />
      </footer>

      <WorkspaceBackupDialog open={backupOpen} onOpenChange={setBackupOpen} />
      <McpSetupDialog open={mcpSetupOpen} onOpenChange={setMcpSetupOpen} />
      <CreateGroupDialog
        open={createGroupOpen}
        onOpenChange={setCreateGroupOpen}
      />
      <AddFolderToGroupDialog
        groupId={addFolderGroupId}
        onOpenChange={(open) => {
          if (!open) {
            setAddFolderGroupId(null);
          }
        }}
        onFolderAdded={(targetGroupId) => {
          setCollapsedGroupIds((prev) => {
            if (!prev.has(targetGroupId)) {
              return prev;
            }
            const next = new Set(prev);
            next.delete(targetGroupId);
            return next;
          });
        }}
      />
      <AddByPathDialog open={addByPathOpen} onOpenChange={setAddByPathOpen} />
      <ConfirmDeleteDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDelete(null);
          }
        }}
        title={
          pendingDelete?.kind === "group"
            ? `Delete group "${pendingDelete.name}"?`
            : `Remove "${pendingDelete?.name ?? ""}"?`
        }
        description={
          pendingDelete?.kind === "group"
            ? "This removes the workspace group. Your project folders will remain safely in OpenIn."
            : "This only removes the project from OpenIn. Your files on disk will not be deleted."
        }
        confirmLabel={
          pendingDelete?.kind === "group" ? "Delete Group" : "Remove"
        }
        onConfirm={() => {
          if (!pendingDelete) {
            return;
          }
          if (pendingDelete.kind === "group") {
            removeGroup(pendingDelete.id);
          } else {
            removeProject(pendingDelete.id);
          }
        }}
      />
    </aside>
  );
}
