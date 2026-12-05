import { useEffect, useState } from "react";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  DownloadIcon,
  Loader2Icon,
  UploadIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import {
  exportWorkspaceToFile,
  importWorkspaceFromFile,
} from "@/lib/backup-io";
import {
  formatImportSummaryMessage,
  parseWorkspaceBackup,
  serializeWorkspaceBackup,
  type ImportMode,
} from "@/lib/workspace-backup";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/use-project-store";

export interface WorkspaceBackupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface BackupFeedback {
  kind: "success" | "error";
  message: string;
}

/**
 * Dialog for exporting and importing OpenIn workspace configuration as a portable JSON backup.
 * Supports Merge (default: preserves existing entries) and Replace modes with clear feedback.
 */
export function WorkspaceBackupDialog({
  open,
  onOpenChange,
}: WorkspaceBackupDialogProps) {
  const projects = useProjectStore((state) => state.projects);
  const groups = useProjectStore((state) => state.groups);
  const customIdes = useProjectStore((state) => state.customIdes);
  const defaultIde = useProjectStore((state) => state.defaultIde);
  const importWorkspace = useProjectStore((state) => state.importWorkspace);

  const [importMode, setImportMode] = useState<ImportMode>("merge");
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [feedback, setFeedback] = useState<BackupFeedback | null>(null);

  useEffect(() => {
    if (!open) {
      setFeedback(null);
      setImportMode("merge");
    }
  }, [open]);

  const handleExport = async () => {
    setIsExporting(true);
    setFeedback(null);
    try {
      const json = serializeWorkspaceBackup({
        projects,
        defaultIde,
        customIdes,
        groups,
      });
      const savedPath = await exportWorkspaceToFile(json);
      if (!savedPath) {
        return;
      }

      const projectWord = projects.length === 1 ? "project" : "projects";
      const ideWord = customIdes.length === 1 ? "custom IDE" : "custom IDEs";
      setFeedback({
        kind: "success",
        message: `Exported ${projects.length} ${projectWord} and ${customIdes.length} ${ideWord} to ${savedPath}.`,
      });
    } catch (error) {
      setFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "Could not export workspace backup.",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleImport = async () => {
    setIsImporting(true);
    setFeedback(null);
    try {
      const loaded = await importWorkspaceFromFile();
      if (!loaded) {
        return;
      }

      const backup = parseWorkspaceBackup(loaded.content);
      const summary = importWorkspace(backup, importMode);
      setFeedback({
        kind: "success",
        message: formatImportSummaryMessage(summary),
      });
    } catch (error) {
      setFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "Could not import workspace backup.",
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Backup &amp; Restore Workspace</DialogTitle>
          <DialogDescription>
            Export your projects, pinned status, per-folder editor overrides,
            global Default IDE, and custom IDEs to a portable JSON file.
          </DialogDescription>
        </DialogHeader>

        {/* Export Section */}
        <section
          aria-label="Export workspace"
          className="flex flex-col gap-2.5 rounded-xl border border-border bg-muted/30 p-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
              Export Backup
            </span>
            <div className="flex items-center gap-1.5">
              <Badge variant="secondary">
                {projects.length}{" "}
                {projects.length === 1 ? "project" : "projects"}
              </Badge>
              <Badge variant="outline">
                {customIdes.length}{" "}
                {customIdes.length === 1 ? "custom IDE" : "custom IDEs"}
              </Badge>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Save a timestamped <code>.json</code> snapshot you can restore on
            this machine or another computer.
          </p>
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={isExporting || isImporting}
              onClick={handleExport}
            >
              {isExporting ? (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              ) : (
                <DownloadIcon data-icon="inline-start" />
              )}
              Export Workspace
            </Button>
          </div>
        </section>

        <Separator />

        {/* Import Section */}
        <section
          aria-label="Import workspace"
          className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-3.5"
        >
          <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
            Import Backup
          </span>

          <div
            role="radiogroup"
            aria-label="Import mode"
            className="grid grid-cols-2 gap-2"
          >
            <button
              type="button"
              role="radio"
              aria-checked={importMode === "merge"}
              onClick={() => setImportMode("merge")}
              className={cn(
                "flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                importMode === "merge"
                  ? "border-primary bg-background text-foreground"
                  : "border-border bg-transparent text-muted-foreground hover:bg-muted/60",
              )}
            >
              <span className="text-xs font-medium">Merge (Recommended)</span>
              <span className="text-[11px] leading-snug text-muted-foreground">
                Keep existing items and add missing ones.
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={importMode === "replace"}
              onClick={() => setImportMode("replace")}
              className={cn(
                "flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                importMode === "replace"
                  ? "border-primary bg-background text-foreground"
                  : "border-border bg-transparent text-muted-foreground hover:bg-muted/60",
              )}
            >
              <span className="text-xs font-medium">Replace</span>
              <span className="text-[11px] leading-snug text-muted-foreground">
                Overwrite current workspace with backup.
              </span>
            </button>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isExporting || isImporting}
              onClick={handleImport}
            >
              {isImporting ? (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              ) : (
                <UploadIcon data-icon="inline-start" />
              )}
              Import Backup
            </Button>
          </div>
        </section>

        {feedback && (
          <div
            role={feedback.kind === "error" ? "alert" : "status"}
            className={cn(
              "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs",
              feedback.kind === "error"
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
            )}
          >
            {feedback.kind === "error" ? (
              <AlertCircleIcon
                className="mt-0.5 size-3.5 shrink-0"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2Icon
                className="mt-0.5 size-3.5 shrink-0"
                aria-hidden="true"
              />
            )}
            <span className="min-w-0 break-all">{feedback.message}</span>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
