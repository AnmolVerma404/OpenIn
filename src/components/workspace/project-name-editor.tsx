import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { CheckIcon, PencilIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { extractFolderName } from "@/constants/ides";

interface ProjectNameEditorProps {
  /** Current display name of the project in OpenIn. */
  name: string;
  /** Underlying OS folder path (never modified by renaming). */
  path: string;
  /** Callback invoked with the trimmed non-empty display name on save. */
  onRename: (nextName: string) => void;
  /** Optional counter incremented by external callers (e.g. overflow menu) to enter edit mode. */
  editTrigger?: number;
}

/**
 * Inline display-name editor for a project folder.
 * Lets users assign a custom alias inside OpenIn (or reset to the folder basename)
 * without touching the directory on disk.
 */
export function ProjectNameEditor({
  name,
  path,
  onRename,
  editTrigger = 0,
}: ProjectNameEditorProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);

  const defaultFolderName = extractFolderName(path);
  const isCustomName = name !== defaultFolderName;
  const trimmedDraft = draftName.trim();

  // Exit edit mode and sync draft whenever the user switches to a different project.
  useEffect(() => {
    setIsEditing(false);
    setDraftName(name);
  }, [name, path]);

  useEffect(() => {
    if (editTrigger > 0) {
      setDraftName(name);
      setIsEditing(true);
    }
  }, [editTrigger, name]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const startEditing = () => {
    setDraftName(name);
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setDraftName(name);
    setIsEditing(false);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmedDraft) {
      return;
    }
    if (trimmedDraft !== name) {
      onRename(trimmedDraft);
    }
    setIsEditing(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEditing();
    }
  };

  if (isEditing) {
    return (
      <form
        onSubmit={handleSubmit}
        className="flex min-w-0 items-center gap-1.5"
      >
        <input
          ref={inputRef}
          type="text"
          value={draftName}
          onChange={(event) => setDraftName(event.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Project display name"
          placeholder={defaultFolderName}
          className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2.5 text-sm font-semibold text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
        <Button
          type="submit"
          variant="secondary"
          size="icon-sm"
          disabled={!trimmedDraft}
          aria-label="Save project name"
          title="Save project name"
        >
          <CheckIcon />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={cancelEditing}
          aria-label="Cancel rename"
          title="Cancel rename"
        >
          <XIcon />
        </Button>
      </form>
    );
  }

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <h1 className="truncate text-xl font-semibold tracking-tight">{name}</h1>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={startEditing}
        aria-label="Rename project"
        title="Rename project"
        className="shrink-0 text-muted-foreground hover:text-foreground"
      >
        <PencilIcon />
      </Button>
      {isCustomName && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => onRename(defaultFolderName)}
          aria-label="Reset to folder name"
          title={`Reset to "${defaultFolderName}"`}
          className="shrink-0 text-muted-foreground hover:text-foreground"
        >
          <RotateCcwIcon />
        </Button>
      )}
    </div>
  );
}
