import { FolderPlusIcon } from "lucide-react";

interface DropOverlayProps {
  visible: boolean;
}

/**
 * Full-window visual indicator displayed while dragging a folder over the app.
 */
export function DropOverlay({ visible }: DropOverlayProps) {
  if (!visible) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-6 backdrop-blur-xs"
    >
      <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-primary bg-card px-10 py-8 text-center shadow-lg">
        <div className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <FolderPlusIcon className="size-6" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-base font-semibold text-foreground">
            Drop folder to add to OpenIn
          </p>
          <p className="text-xs text-muted-foreground">
            Release to register this project folder in your workspace
          </p>
        </div>
      </div>
    </div>
  );
}
