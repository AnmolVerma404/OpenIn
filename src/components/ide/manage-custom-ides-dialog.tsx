import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  HelpCircleIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  TerminalIcon,
  Trash2Icon,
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
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { ConfirmDeleteDialog } from "@/components/workspace/confirm-delete-dialog";
import { validateIdeCommandInput } from "@/constants/ides";
import {
  buildIdeCliDiscoveryPrompt,
  buildIdeCliSearchUrl,
  detectUserOs,
  openExternalUrl,
} from "@/lib/ide-discovery";
import { testIdeCommand, type CommandCheckResult } from "@/lib/tauri-launcher";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/use-project-store";
import type { CustomIdeDefinition } from "@/types/project";

export interface ManageCustomIdesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Modal dialog for registering, editing, testing, and removing user-defined custom IDEs,
 * complete with an OS-aware "Need help finding the command?" discovery helper.
 */
export function ManageCustomIdesDialog({
  open,
  onOpenChange,
}: ManageCustomIdesDialogProps) {
  const customIdes = useProjectStore((state) => state.customIdes);
  const addCustomIde = useProjectStore((state) => state.addCustomIde);
  const updateCustomIde = useProjectStore((state) => state.updateCustomIde);
  const removeCustomIde = useProjectStore((state) => state.removeCustomIde);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [command, setCommand] = useState("");
  const [macosAppName, setMacosAppName] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<CommandCheckResult | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [pendingDeleteIde, setPendingDeleteIde] =
    useState<CustomIdeDefinition | null>(null);

  const detectedOs = useMemo(() => detectUserOs(), []);
  const discoveryPrompt = useMemo(
    () => buildIdeCliDiscoveryPrompt(name, detectedOs),
    [name, detectedOs],
  );

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setCommand("");
    setMacosAppName("");
    setFormError(null);
    setTestResult(null);
  };

  useEffect(() => {
    if (!open) {
      resetForm();
      setCopiedPrompt(false);
      setPendingDeleteIde(null);
    }
  }, [open]);

  const handleStartEdit = (ide: CustomIdeDefinition) => {
    setEditingId(ide.id);
    setName(ide.name);
    setCommand(ide.command);
    setMacosAppName(ide.macosAppName ?? "");
    setFormError(null);
    setTestResult(null);
  };

  const handleDelete = (id: string) => {
    removeCustomIde(id);
    if (editingId === id) {
      resetForm();
    }
  };

  const handleTestCommand = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const result = await testIdeCommand(command);
      setTestResult(result);
    } finally {
      setIsTesting(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError("Editor name cannot be empty.");
      return;
    }

    const commandError = validateIdeCommandInput(command);
    if (commandError) {
      setFormError(commandError);
      return;
    }

    try {
      if (editingId) {
        updateCustomIde(editingId, {
          name: trimmedName,
          command: command.trim(),
          macosAppName: macosAppName.trim() || undefined,
        });
      } else {
        addCustomIde({
          name: trimmedName,
          command: command.trim(),
          ...(macosAppName.trim() ? { macosAppName: macosAppName.trim() } : {}),
        });
      }
      resetForm();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Could not save custom IDE.",
      );
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard?.writeText(discoveryPrompt);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted environments.
    }
  };

  const handleSearchWeb = async () => {
    const url = buildIdeCliSearchUrl(name, detectedOs);
    try {
      await openExternalUrl(url);
    } catch {
      // Ignore opener failures in restricted environments.
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Manage Custom IDEs</DialogTitle>
          <DialogDescription>
            Register any code editor or CLI tool so you can set it as your
            global default or per-folder override.
          </DialogDescription>
        </DialogHeader>

        {/* Registered Custom IDEs List */}
        {customIdes.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                Saved Custom IDEs
              </span>
              <Badge variant="secondary">{customIdes.length}</Badge>
            </div>
            <ul className="flex flex-col gap-1.5">
              {customIdes.map((ide) => (
                <li
                  key={ide.id}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2",
                    editingId === ide.id && "border-ring bg-muted/60",
                  )}
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium text-foreground">
                      {ide.name}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <code className="truncate font-mono">{ide.command}</code>
                      {ide.macosAppName && (
                        <span className="truncate">
                          · macOS: {ide.macosAppName}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Edit ${ide.name}`}
                      title={`Edit ${ide.name}`}
                      onClick={() => handleStartEdit(ide)}
                    >
                      <PencilIcon />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Delete ${ide.name}`}
                      title={`Delete ${ide.name}`}
                      onClick={() => setPendingDeleteIde(ide)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <Separator />
          </div>
        )}

        {/* Add / Edit Custom IDE Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
              {editingId ? "Edit Custom IDE" : "Add Custom IDE"}
            </span>
            {editingId && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={resetForm}
              >
                Cancel edit
              </Button>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="custom-ide-name"
              className="text-xs font-medium text-foreground"
            >
              Editor Name
            </label>
            <Input
              id="custom-ide-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setFormError(null);
              }}
              placeholder="e.g., Windsurf, PyCharm, Sublime Text"
              autoComplete="off"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="custom-ide-command"
              className="text-xs font-medium text-foreground"
            >
              CLI Command
            </label>
            <div className="flex items-center gap-2">
              <Input
                id="custom-ide-command"
                value={command}
                onChange={(event) => {
                  setCommand(event.target.value);
                  setFormError(null);
                  setTestResult(null);
                }}
                placeholder="e.g., windsurf, subl, pycharm"
                className="font-mono text-xs"
                autoComplete="off"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isTesting || !command.trim()}
                onClick={handleTestCommand}
                className="shrink-0"
              >
                {isTesting ? (
                  <Loader2Icon
                    data-icon="inline-start"
                    className="animate-spin"
                  />
                ) : (
                  <TerminalIcon data-icon="inline-start" />
                )}
                Test Command
              </Button>
            </div>
            {testResult && (
              <div
                role={testResult.ok ? "status" : "alert"}
                className={cn(
                  "flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs",
                  testResult.ok
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    : "border-destructive/30 bg-destructive/10 text-destructive",
                )}
              >
                {testResult.ok ? (
                  <CheckCircle2Icon
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertCircleIcon
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="min-w-0 break-all">{testResult.message}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="custom-ide-macos-app"
              className="text-xs font-medium text-foreground"
            >
              macOS App Name{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </label>
            <Input
              id="custom-ide-macos-app"
              value={macosAppName}
              onChange={(event) => setMacosAppName(event.target.value)}
              placeholder="e.g., Windsurf (fallback for macOS open -a)"
              autoComplete="off"
            />
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-destructive"
            >
              <AlertCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex justify-end">
            <Button type="submit" size="sm">
              <PlusIcon data-icon="inline-start" />
              {editingId ? "Save Changes" : "Add Custom IDE"}
            </Button>
          </div>
        </form>

        <Separator />

        {/* Smart CLI Command Discovery Helper Card */}
        <section
          aria-label="CLI command discovery helper"
          className="flex flex-col gap-2.5 rounded-xl border border-border bg-muted/40 p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
              <HelpCircleIcon
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Need help finding the command?</span>
            </div>
            <Badge variant="outline">{detectedOs}</Badge>
          </div>

          <p
            data-testid="cli-discovery-prompt"
            className="rounded-lg border border-border/70 bg-background px-2.5 py-2 text-xs leading-relaxed text-muted-foreground select-text"
          >
            {discoveryPrompt}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={handleCopyPrompt}
            >
              {copiedPrompt ? (
                <>
                  <CheckIcon data-icon="inline-start" />
                  Copied Prompt
                </>
              ) : (
                <>
                  <CopyIcon data-icon="inline-start" />
                  Copy Prompt
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={handleSearchWeb}
            >
              <ExternalLinkIcon data-icon="inline-start" />
              Search Web
            </Button>
          </div>
        </section>
      </DialogContent>

      <ConfirmDeleteDialog
        open={pendingDeleteIde !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setPendingDeleteIde(null);
          }
        }}
        title={`Delete custom IDE "${pendingDeleteIde?.name ?? ""}"?`}
        description="Any projects or global defaults using this IDE will automatically fall back to your default editor."
        confirmLabel="Delete IDE"
        onConfirm={() => {
          if (pendingDeleteIde) {
            handleDelete(pendingDeleteIde.id);
          }
        }}
      />
    </Dialog>
  );
}
