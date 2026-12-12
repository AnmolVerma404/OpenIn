import { useEffect, useState, type FormEvent } from "react";
import { AlertCircleIcon, FolderInputIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { extractFolderName } from "@/constants/ides";
import {
  cleanFolderPathInput,
  validateProjectFolderPath,
} from "@/lib/folder-picker";
import { useProjectStore } from "@/store/use-project-store";

export interface AddByPathDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Modal dialog allowing users to add a project folder by typing or pasting
 * a filesystem path directly (including quoted Windows "Copy as path" strings).
 */
export function AddByPathDialog({ open, onOpenChange }: AddByPathDialogProps) {
  const addProject = useProjectStore((state) => state.addProject);

  const [rawPath, setRawPath] = useState("");
  const [customName, setCustomName] = useState("");
  const [isValidating, setIsValidating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setRawPath("");
      setCustomName("");
      setIsValidating(false);
      setError(null);
    }
  }, [open]);

  const cleanedPreview = cleanFolderPathInput(rawPath);
  const derivedNamePlaceholder = cleanedPreview
    ? extractFolderName(cleanedPreview)
    : "Defaults to folder name";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setIsValidating(true);

    try {
      const validatedPath = await validateProjectFolderPath(rawPath);
      addProject({
        path: validatedPath,
        ...(customName.trim() ? { name: customName.trim() } : {}),
      });
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not add folder path.",
      );
    } finally {
      setIsValidating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Folder by Path</DialogTitle>
          <DialogDescription>
            Paste or type the full path to a project directory. Surrounding
            quotes from &ldquo;Copy as path&rdquo; are stripped automatically.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="add-by-path-input"
              className="text-xs font-medium text-foreground"
            >
              Folder Path
            </label>
            <Input
              id="add-by-path-input"
              value={rawPath}
              onChange={(event) => {
                setRawPath(event.target.value);
                setError(null);
              }}
              placeholder='e.g., D:\Code\my-app or "D:\My\Games"'
              className="font-mono text-xs"
              autoComplete="off"
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="add-by-path-name"
              className="text-xs font-medium text-foreground"
            >
              Display Name{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </label>
            <Input
              id="add-by-path-name"
              value={customName}
              onChange={(event) => setCustomName(event.target.value)}
              placeholder={derivedNamePlaceholder}
              autoComplete="off"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-destructive"
            >
              <AlertCircleIcon
                className="mt-0.5 size-3.5 shrink-0"
                aria-hidden="true"
              />
              <span className="min-w-0 break-all">{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isValidating}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isValidating}>
              {isValidating ? (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              ) : (
                <FolderInputIcon data-icon="inline-start" />
              )}
              Add Folder
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
