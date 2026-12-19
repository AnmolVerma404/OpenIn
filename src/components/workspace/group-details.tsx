import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  AlertCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  FolderIcon,
  LayersIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { useTheme } from "@/components/theme/theme-provider";
import { AddFolderToGroupDialog } from "@/components/workspace/add-folder-to-group-dialog";
import { ConfirmDeleteDialog } from "@/components/workspace/confirm-delete-dialog";
import { GroupActionsMenu } from "@/components/workspace/group-actions-menu";
import {
  SUPPORTED_IDES,
  getIdeById,
  resolveProjectIde,
} from "@/constants/ides";
import { openGroupInIde, type GroupLaunchFailure } from "@/lib/tauri-launcher";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/use-project-store";

interface GroupLaunchFeedback {
  kind: "success" | "error";
  message: string;
  failures: GroupLaunchFailure[];
}

/**
 * Main detail pane for a selected Workspace Group (launch macro).
 * Displays member folders, batch "Open All" launcher, group-level IDE override,
 * member management, inline rename, and group deletion.
 */
export function GroupDetails() {
  const { theme, resolvedTheme } = useTheme();
  const projects = useProjectStore((state) => state.projects);
  const groups = useProjectStore((state) => state.groups);
  const selectedGroupId = useProjectStore((state) => state.selectedGroupId);
  const defaultIde = useProjectStore((state) => state.defaultIde);
  const customIdes = useProjectStore((state) => state.customIdes);
  const updateGroup = useProjectStore((state) => state.updateGroup);
  const removeGroup = useProjectStore((state) => state.removeGroup);
  const addProjectToGroup = useProjectStore((state) => state.addProjectToGroup);
  const removeProjectFromGroup = useProjectStore(
    (state) => state.removeProjectFromGroup,
  );
  const selectProject = useProjectStore((state) => state.selectProject);

  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [addFolderDialogOpen, setAddFolderDialogOpen] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchFeedback, setLaunchFeedback] =
    useState<GroupLaunchFeedback | null>(null);

  const selectedGroup =
    groups.find((group) => group.id === selectedGroupId) ?? null;

  useEffect(() => {
    setIsEditingName(false);
    setLaunchFeedback(null);
  }, [selectedGroupId]);

  if (!selectedGroup) {
    return null;
  }

  const memberProjects = selectedGroup.projectIds
    .map((pid) => projects.find((project) => project.id === pid))
    .filter((project): project is NonNullable<typeof project> =>
      Boolean(project),
    );

  const availableProjects = projects.filter(
    (project) => !selectedGroup.projectIds.includes(project.id),
  );

  const groupIde = selectedGroup.defaultIde
    ? getIdeById(selectedGroup.defaultIde, customIdes)
    : null;

  const handleStartRename = () => {
    setDraftName(selectedGroup.name);
    setIsEditingName(true);
  };

  const handleRenameSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed) {
      return;
    }
    if (trimmed !== selectedGroup.name) {
      updateGroup(selectedGroup.id, { name: trimmed });
    }
    setIsEditingName(false);
  };

  const handleRenameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setIsEditingName(false);
    }
  };

  const handleOpenAll = async () => {
    setIsLaunching(true);
    setLaunchFeedback(null);
    try {
      const result = await openGroupInIde(
        memberProjects,
        defaultIde,
        customIdes,
        selectedGroup.defaultIde,
      );
      setLaunchFeedback({
        kind: result.failed.length > 0 ? "error" : "success",
        message: result.message,
        failures: result.failed,
      });
    } catch (error) {
      setLaunchFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "Could not launch workspace group.",
        failures: [],
      });
    } finally {
      setIsLaunching(false);
    }
  };

  return (
    <main
      aria-label="Workspace group details"
      className="flex flex-1 flex-col overflow-hidden bg-background"
    >
      {/* Top Context Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-6">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">
            {selectedGroup.name}
          </span>
          <Badge variant="secondary">
            {memberProjects.length}{" "}
            {memberProjects.length === 1 ? "project" : "projects"}
          </Badge>
          <Badge variant="outline">
            {groupIde ? groupIde.name : "Per-folder editors"}
          </Badge>
        </div>

        <Badge variant="outline" className="shrink-0 capitalize">
          Theme: {theme}
          {theme === "system" ? ` (${resolvedTheme})` : ""}
        </Badge>
      </header>

      {/* Main Group Detail Card */}
      <section className="flex flex-1 flex-col items-center justify-center overflow-y-auto p-8">
        <div className="flex w-full max-w-xl flex-col gap-5 rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-xs">
          {/* Group Heading */}
          <div className="flex items-start gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
              <LayersIcon className="size-6" aria-hidden="true" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                {isEditingName ? (
                  <form
                    onSubmit={handleRenameSubmit}
                    className="flex min-w-0 flex-1 items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={draftName}
                      onChange={(event) => setDraftName(event.target.value)}
                      onKeyDown={handleRenameKeyDown}
                      aria-label="Group display name"
                      autoFocus
                      className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2.5 text-sm font-semibold text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                    />
                    <Button
                      type="submit"
                      variant="secondary"
                      size="icon-sm"
                      disabled={!draftName.trim()}
                      aria-label="Save group name"
                    >
                      <CheckIcon />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setIsEditingName(false)}
                      aria-label="Cancel group rename"
                    >
                      <XIcon />
                    </Button>
                  </form>
                ) : (
                  <div className="flex min-w-0 items-center gap-1.5">
                    <h1 className="truncate text-xl font-semibold tracking-tight">
                      {selectedGroup.name}
                    </h1>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Rename group"
                      title="Rename group"
                      onClick={handleStartRename}
                      className="shrink-0 text-muted-foreground hover:text-foreground"
                    >
                      <PencilIcon />
                    </Button>
                  </div>
                )}

                <GroupActionsMenu
                  group={selectedGroup}
                  triggerSize="icon-sm"
                  onOpenAll={() => void handleOpenAll()}
                  onAddFolder={() => setAddFolderDialogOpen(true)}
                  onRename={handleStartRename}
                  onDelete={() => setConfirmDeleteOpen(true)}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {groupIde
                  ? `Opens all folders in ${groupIde.name}`
                  : "Opens each folder in its own configured editor"}
              </p>
            </div>
          </div>

          {/* Primary Batch Launch Action & Group Editor Selector */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                disabled={isLaunching || memberProjects.length === 0}
                onClick={handleOpenAll}
                className="h-11 flex-1 gap-2 text-sm font-medium"
              >
                {isLaunching ? (
                  <Loader2Icon
                    data-icon="inline-start"
                    className="animate-spin"
                  />
                ) : (
                  <ExternalLinkIcon data-icon="inline-start" />
                )}
                {groupIde
                  ? `Open All in ${groupIde.name} (${memberProjects.length})`
                  : `Open All (${memberProjects.length})`}
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="lg"
                      aria-label="Change launch editor for this group"
                      className="h-11 gap-1.5"
                    />
                  }
                >
                  <span>Editor</span>
                  <ChevronDownIcon data-icon="inline-end" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Group Launch Mode</DropdownMenuLabel>
                    <DropdownMenuItem
                      onClick={() =>
                        updateGroup(selectedGroup.id, { defaultIde: undefined })
                      }
                    >
                      <span className="flex-1">Each folder&apos;s editor</span>
                      {selectedGroup.defaultIde === undefined && (
                        <CheckIcon
                          className="text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Open All With</DropdownMenuLabel>
                    {SUPPORTED_IDES.map((ide) => (
                      <DropdownMenuItem
                        key={ide.id}
                        onClick={() =>
                          updateGroup(selectedGroup.id, { defaultIde: ide.id })
                        }
                      >
                        <span className="flex-1">{ide.name}</span>
                        {selectedGroup.defaultIde === ide.id && (
                          <CheckIcon
                            className="text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                  {customIdes.length > 0 && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuLabel>Custom IDEs</DropdownMenuLabel>
                        {customIdes.map((ide) => (
                          <DropdownMenuItem
                            key={ide.id}
                            onClick={() =>
                              updateGroup(selectedGroup.id, {
                                defaultIde: ide.id,
                              })
                            }
                          >
                            <span className="flex-1 truncate">{ide.name}</span>
                            {selectedGroup.defaultIde === ide.id && (
                              <CheckIcon
                                className="text-muted-foreground"
                                aria-hidden="true"
                              />
                            )}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuGroup>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {launchFeedback && (
              <div
                role={launchFeedback.kind === "error" ? "alert" : "status"}
                className={cn(
                  "flex flex-col gap-1.5 rounded-lg px-3 py-2 text-xs",
                  launchFeedback.kind === "error"
                    ? "border border-destructive/30 bg-destructive/10 text-destructive"
                    : "bg-muted text-muted-foreground",
                )}
              >
                <div className="flex items-center gap-2">
                  {launchFeedback.kind === "error" && (
                    <AlertCircleIcon
                      className="size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>{launchFeedback.message}</span>
                </div>
                {launchFeedback.failures.length > 0 && (
                  <ul className="list-disc pl-5 text-[11px]">
                    {launchFeedback.failures.map((failure) => (
                      <li key={failure.projectId}>
                        {failure.projectName}: {failure.error}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <Separator />

          {/* Member Folders Management */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                Member Folders
              </span>

              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={availableProjects.length === 0}
                      aria-label="Add folder to group"
                    />
                  }
                >
                  <PlusIcon data-icon="inline-start" />
                  Add Folder
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Add Project to Group</DropdownMenuLabel>
                    {availableProjects.map((project) => (
                      <DropdownMenuItem
                        key={project.id}
                        onClick={() =>
                          addProjectToGroup(selectedGroup.id, project.id)
                        }
                      >
                        <FolderIcon aria-hidden="true" />
                        <span className="flex-1 truncate">{project.name}</span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {memberProjects.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                No folders in this group yet. Use <strong>Add Folder</strong> to
                include tracked projects.
              </div>
            ) : (
              <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
                {memberProjects.map((project) => {
                  const effectiveId =
                    selectedGroup.defaultIde ??
                    resolveProjectIde(project, defaultIde, customIdes);
                  const ideDef = getIdeById(effectiveId, customIdes);

                  return (
                    <li
                      key={project.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => selectProject(project.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left outline-none hover:underline"
                      >
                        <FolderIcon
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm font-medium text-foreground">
                            {project.name}
                          </span>
                          <span className="truncate font-mono text-[11px] text-muted-foreground">
                            {project.path}
                          </span>
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Badge variant="outline">{ideDef.name}</Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Remove ${project.name} from group`}
                          title={`Remove ${project.name} from group`}
                          onClick={() =>
                            removeProjectFromGroup(selectedGroup.id, project.id)
                          }
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <XIcon />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      <AddFolderToGroupDialog
        groupId={addFolderDialogOpen ? selectedGroup.id : null}
        onOpenChange={setAddFolderDialogOpen}
      />

      <ConfirmDeleteDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title={`Delete group "${selectedGroup.name}"?`}
        description="This removes the workspace group. Your project folders will remain safely in OpenIn."
        confirmLabel="Delete Group"
        onConfirm={() => removeGroup(selectedGroup.id)}
      />
    </main>
  );
}
