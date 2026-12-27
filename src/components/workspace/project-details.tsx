import { useEffect, useState } from "react";
import {
  AlertCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  ExternalLinkIcon,
  FolderGit2Icon,
  FolderInputIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  GlobeIcon,
  Loader2Icon,
  PinIcon,
  PlusIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getFileManagerActionLabel,
  openFolderInFileManager,
} from "@/lib/file-manager";
import { pickProjectFolders } from "@/lib/folder-picker";
import { getCustomLinks, getGitLinks } from "@/lib/git-remotes";
import { openExternalUrl } from "@/lib/ide-discovery";
import { openProjectInIde } from "@/lib/tauri-launcher";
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
import { ManageCustomIdesDialog } from "@/components/ide/manage-custom-ides-dialog";
import { AddByPathDialog } from "@/components/workspace/add-by-path-dialog";
import { ConfirmDeleteDialog } from "@/components/workspace/confirm-delete-dialog";
import { GitRemoteButton } from "@/components/workspace/git-remote-button";
import { ManageProjectLinksDialog } from "@/components/workspace/manage-project-links-dialog";
import { ProjectActionsMenu } from "@/components/workspace/project-actions-menu";
import { ProjectNameEditor } from "@/components/workspace/project-name-editor";
import {
  SUPPORTED_IDES,
  getIdeById,
  resolveProjectIde,
} from "@/constants/ides";
import { useProjectStore } from "@/store/use-project-store";
import type { ProjectLink } from "@/types/project";

interface LaunchFeedback {
  kind: "success" | "error";
  message: string;
}

/**
 * Main workspace detail pane showing the selected project's path,
 * per-folder IDE override control, and prominent editor launch action.
 */
export function ProjectDetails() {
  const { theme, resolvedTheme } = useTheme();
  const projects = useProjectStore((state) => state.projects);
  const selectedProjectId = useProjectStore((state) => state.selectedProjectId);
  const defaultIde = useProjectStore((state) => state.defaultIde);
  const customIdes = useProjectStore((state) => state.customIdes);
  const addProject = useProjectStore((state) => state.addProject);
  const updateProject = useProjectStore((state) => state.updateProject);
  const togglePinProject = useProjectStore((state) => state.togglePinProject);
  const removeProject = useProjectStore((state) => state.removeProject);
  const detectProjectGitLinks = useProjectStore(
    (state) => state.detectProjectGitLinks,
  );

  const [manageIdesOpen, setManageIdesOpen] = useState(false);
  const [manageLinksOpen, setManageLinksOpen] = useState(false);
  const [addByPathOpen, setAddByPathOpen] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [renameTrigger, setRenameTrigger] = useState(0);

  const handleAddFolder = async () => {
    const paths = await pickProjectFolders();
    for (const folderPath of paths) {
      addProject({ path: folderPath });
    }
  };

  const [copiedPath, setCopiedPath] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchFeedback, setLaunchFeedback] = useState<LaunchFeedback | null>(
    null,
  );

  const selectedProject =
    projects.find((project) => project.id === selectedProjectId) ?? null;

  // Reset transient feedback when switching projects.
  useEffect(() => {
    setCopiedPath(false);
    setLaunchFeedback(null);
    setRenameTrigger(0);
  }, [selectedProjectId]);

  const globalIdeDef = getIdeById(defaultIde, customIdes);
  const fileManagerLabel = getFileManagerActionLabel();

  const handleCopyPath = async (projectPath: string) => {
    try {
      await navigator.clipboard?.writeText(projectPath);
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted environments.
    }
  };

  const handleOpenInFileManager = async (projectPath: string) => {
    setLaunchFeedback(null);
    try {
      const result = await openFolderInFileManager(projectPath);
      setLaunchFeedback({ kind: "success", message: result.message });
    } catch (error) {
      setLaunchFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "Could not open folder in file manager.",
      });
    }
  };

  const handleOpenGitLink = async (link: ProjectLink) => {
    setLaunchFeedback(null);
    try {
      await openExternalUrl(link.url);
    } catch (error) {
      setLaunchFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : `Could not open ${link.label} repository.`,
      });
    }
  };

  const handleDetectGitRepo = async (projectId: string) => {
    setLaunchFeedback(null);
    try {
      const result = await detectProjectGitLinks(projectId);
      setLaunchFeedback({
        kind: "success",
        message: result.message,
      });
    } catch (error) {
      setLaunchFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "Could not detect Git repository.",
      });
    }
  };

  if (!selectedProject) {
    return (
      <main
        aria-label="Workspace details"
        className="flex flex-1 flex-col overflow-hidden bg-background"
      >
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-6">
          <span className="text-sm font-medium text-muted-foreground">
            Workspace Overview
          </span>
          <Badge variant="outline" className="capitalize">
            Theme: {theme}
            {theme === "system" ? ` (${resolvedTheme})` : ""}
          </Badge>
        </header>

        <section className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <FolderGit2Icon className="size-7" aria-hidden="true" />
          </div>
          <div className="flex max-w-md flex-col gap-1.5">
            <h1 className="text-xl font-semibold tracking-tight">
              Welcome to OpenIn
            </h1>
            <p className="text-sm text-muted-foreground">
              Select a project folder from the sidebar, click Add Folder, or
              drag and drop a folder into this window to launch it in your
              preferred code editor.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button size="lg" onClick={handleAddFolder}>
              <FolderPlusIcon data-icon="inline-start" />
              Add Folder
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={() => setAddByPathOpen(true)}
            >
              <FolderInputIcon data-icon="inline-start" />
              Add by Path
            </Button>
          </div>
        </section>

        <AddByPathDialog open={addByPathOpen} onOpenChange={setAddByPathOpen} />
      </main>
    );
  }

  const effectiveIdeId = resolveProjectIde(
    selectedProject,
    defaultIde,
    customIdes,
  );
  const effectiveIde = getIdeById(effectiveIdeId, customIdes);
  const effectiveCustomIde = customIdes.find(
    (ide) => ide.id === effectiveIdeId,
  );
  const isOverridden =
    selectedProject.defaultIde !== undefined &&
    effectiveIdeId === selectedProject.defaultIde;
  const gitLinks = getGitLinks(selectedProject);
  const customLinks = getCustomLinks(selectedProject);

  const handleOpenProject = async () => {
    setIsLaunching(true);
    setLaunchFeedback(null);
    try {
      const result = await openProjectInIde(
        selectedProject.path,
        effectiveIdeId,
        effectiveCustomIde,
      );
      setLaunchFeedback({ kind: "success", message: result.message });
    } catch (error) {
      setLaunchFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : `Could not open ${selectedProject.name} in ${effectiveIde.name}.`,
      });
    } finally {
      setIsLaunching(false);
    }
  };

  return (
    <main
      aria-label="Workspace details"
      className="flex flex-1 flex-col overflow-hidden bg-background"
    >
      {/* Top Context Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-6">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">
            {selectedProject.name}
          </span>
          <Badge variant={isOverridden ? "secondary" : "outline"}>
            {effectiveIde.name}
          </Badge>
        </div>

        <Badge variant="outline" className="shrink-0 capitalize">
          Theme: {theme}
          {theme === "system" ? ` (${resolvedTheme})` : ""}
        </Badge>
      </header>

      {/* Main Project Detail Pane */}
      <section className="flex flex-1 flex-col items-center justify-center overflow-y-auto p-8">
        <div className="flex w-full max-w-xl flex-col gap-6 rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-xs">
          {/* Project Heading */}
          <div className="flex items-start gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
              <FolderGit2Icon className="size-6" aria-hidden="true" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <ProjectNameEditor
                  name={selectedProject.name}
                  path={selectedProject.path}
                  editTrigger={renameTrigger}
                  onRename={(nextName) =>
                    updateProject(selectedProject.id, { name: nextName })
                  }
                />
                <div className="flex shrink-0 items-center gap-1.5">
                  {selectedProject.pinned && (
                    <Badge variant="secondary" className="gap-1">
                      <PinIcon className="size-3" aria-hidden="true" />
                      Pinned
                    </Badge>
                  )}
                  <ProjectActionsMenu
                    project={selectedProject}
                    triggerSize="icon-sm"
                    hasGitLinks={gitLinks.length > 0}
                    hasCustomLinks={customLinks.length > 0}
                    onOpenInFileManager={() =>
                      void handleOpenInFileManager(selectedProject.path)
                    }
                    onCopyPath={() => void handleCopyPath(selectedProject.path)}
                    onTogglePin={() => togglePinProject(selectedProject.id)}
                    onRename={() => setRenameTrigger((count) => count + 1)}
                    onDetectGitRepo={() =>
                      void handleDetectGitRepo(selectedProject.id)
                    }
                    onManageLinks={() => setManageLinksOpen(true)}
                    onRemove={() => setConfirmRemoveOpen(true)}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {isOverridden
                  ? `Custom editor override (${effectiveIde.name})`
                  : `Using global default (${globalIdeDef.name})`}
              </p>
            </div>
          </div>

          {/* Folder Path Display */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Folder Path
            </span>
            <div className="flex items-center gap-2">
              <div className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2">
                <code
                  data-testid="project-path"
                  className="min-w-0 flex-1 truncate font-mono text-xs text-foreground select-text"
                  title={selectedProject.path}
                >
                  {selectedProject.path}
                </code>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Copy folder path"
                  title="Copy folder path"
                  onClick={() => handleCopyPath(selectedProject.path)}
                >
                  {copiedPath ? <CheckIcon /> : <CopyIcon />}
                </Button>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="size-10 shrink-0 rounded-lg"
                aria-label={fileManagerLabel}
                title={fileManagerLabel}
                onClick={() =>
                  void handleOpenInFileManager(selectedProject.path)
                }
              >
                <FolderOpenIcon className="size-4" aria-hidden="true" />
              </Button>
              <GitRemoteButton
                gitLinks={gitLinks}
                onOpenLink={(link) => void handleOpenGitLink(link)}
                onRefresh={() => void handleDetectGitRepo(selectedProject.id)}
              />
            </div>
          </div>

          {customLinks.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                Links
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {customLinks.map((link) => (
                  <Button
                    key={link.id}
                    type="button"
                    variant="outline"
                    size="sm"
                    title={link.url}
                    onClick={() => void handleOpenGitLink(link)}
                    className="h-8 max-w-full gap-1.5 rounded-lg px-2.5 text-xs font-normal"
                  >
                    <GlobeIcon
                      className="size-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="truncate">{link.label}</span>
                    <ExternalLinkIcon
                      className="size-3 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Manage project links"
                  title="Add or manage links"
                  onClick={() => setManageLinksOpen(true)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <PlusIcon />
                </Button>
              </div>
            </div>
          )}

          <Separator />

          {/* Primary Launch Action & Per-Folder IDE Override */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                disabled={isLaunching}
                onClick={handleOpenProject}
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
                Open in {effectiveIde.name}
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="lg"
                      aria-label="Change editor for this folder"
                      className="h-11 gap-1.5"
                    />
                  }
                >
                  <span>Editor</span>
                  <ChevronDownIcon data-icon="inline-end" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Folder Editor</DropdownMenuLabel>
                    <DropdownMenuItem
                      onClick={() =>
                        updateProject(selectedProject.id, {
                          defaultIde: undefined,
                        })
                      }
                    >
                      <span className="flex-1">
                        Global Default ({globalIdeDef.name})
                      </span>
                      {!isOverridden && (
                        <CheckIcon
                          className="text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Override With</DropdownMenuLabel>
                    {SUPPORTED_IDES.map((ide) => (
                      <DropdownMenuItem
                        key={ide.id}
                        onClick={() =>
                          updateProject(selectedProject.id, {
                            defaultIde: ide.id,
                          })
                        }
                      >
                        <span className="flex-1">{ide.name}</span>
                        {selectedProject.defaultIde === ide.id && (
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
                              updateProject(selectedProject.id, {
                                defaultIde: ide.id,
                              })
                            }
                          >
                            <span className="flex-1 truncate">{ide.name}</span>
                            {selectedProject.defaultIde === ide.id && (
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
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => setManageIdesOpen(true)}>
                      <SlidersHorizontalIcon aria-hidden="true" />
                      <span>Manage Custom IDEs...</span>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {launchFeedback && (
              <div
                role={launchFeedback.kind === "error" ? "alert" : "status"}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 py-2 text-xs",
                  launchFeedback.kind === "error"
                    ? "border border-destructive/30 bg-destructive/10 text-destructive"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {launchFeedback.kind === "error" && (
                  <AlertCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{launchFeedback.message}</span>
              </div>
            )}
          </div>
        </div>

        {/* Subtle Drag-and-Drop Tip */}
        <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
          <FolderPlusIcon className="size-3.5" aria-hidden="true" />
          <span>
            Drag and drop any project folder into this window to add it
          </span>
        </div>
      </section>

      <ManageCustomIdesDialog
        open={manageIdesOpen}
        onOpenChange={setManageIdesOpen}
      />
      <ManageProjectLinksDialog
        project={selectedProject}
        open={manageLinksOpen}
        onOpenChange={setManageLinksOpen}
      />
      <ConfirmDeleteDialog
        open={confirmRemoveOpen}
        onOpenChange={setConfirmRemoveOpen}
        title={`Remove "${selectedProject.name}"?`}
        description="This only removes the project from OpenIn. Your files on disk will not be deleted."
        confirmLabel="Remove"
        onConfirm={() => removeProject(selectedProject.id)}
      />
    </main>
  );
}
