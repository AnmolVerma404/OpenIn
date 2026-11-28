import { useCallback, useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  extractDropCandidates,
  processDroppedPaths,
} from "@/lib/drop-handler";
import { useProjectStore } from "@/store/use-project-store";

export interface UseFolderDropResult {
  /** True while the user is dragging items over the application window. */
  isDragging: boolean;
  /** User-facing notice when non-folder files are dropped and ignored. */
  dropError: string | null;
  /** Manually dismiss the current drop error notice. */
  clearDropError: () => void;
}

const ERROR_AUTO_DISMISS_MS = 4000;

/**
 * Global window-level drag-and-drop hook restricted to folders only.
 *
 * - Inside the Tauri desktop runtime: listens to native `onDragDropEvent` and
 *   validates paths via the Rust `filter_directory_paths` command (`Path::is_dir`).
 * - Outside Tauri (browser dev preview & jsdom tests): listens to HTML5 DOM
 *   drag events and filters out non-directory entries via `webkitGetAsEntry()`.
 */
export function useFolderDrop(): UseFolderDropResult {
  const [isDragging, setIsDragging] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const addProject = useProjectStore((state) => state.addProject);
  const dragDepthRef = useRef(0);
  const errorTimerRef = useRef<number | null>(null);

  const clearDropError = useCallback(() => {
    setDropError(null);
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
  }, []);

  const showDropError = useCallback((message: string) => {
    setDropError(message);
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
    }
    errorTimerRef.current = window.setTimeout(() => {
      setDropError(null);
      errorTimerRef.current = null;
    }, ERROR_AUTO_DISMISS_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isTauri()) {
      let isActive = true;
      let unlisten: (() => void) | undefined;

      getCurrentWebview()
        .onDragDropEvent((event) => {
          const { payload } = event;
          if (payload.type === "enter" || payload.type === "over") {
            setIsDragging(true);
          } else if (payload.type === "leave") {
            setIsDragging(false);
          } else if (payload.type === "drop") {
            setIsDragging(false);
            const droppedPaths = payload.paths;
            if (droppedPaths.length === 0) {
              return;
            }

            invoke<string[]>("filter_directory_paths", { paths: droppedPaths })
              .then((validDirectories) => {
                if (!isActive) {
                  return;
                }
                const rejectedCount =
                  droppedPaths.length - validDirectories.length;

                if (validDirectories.length > 0) {
                  processDroppedPaths(validDirectories, addProject);
                }

                if (rejectedCount > 0) {
                  showDropError(
                    validDirectories.length === 0
                      ? "Only folders can be added to OpenIn. Dropped files were ignored."
                      : "Only folders are supported. Non-folder items were ignored.",
                  );
                } else {
                  clearDropError();
                }
              })
              .catch(() => {
                if (isActive) {
                  showDropError("Could not verify dropped folder path.");
                }
              });
          }
        })
        .then((fn) => {
          if (isActive) {
            unlisten = fn;
          } else {
            fn();
          }
        })
        .catch(() => {
          // Ignore listener registration errors if webview closes early.
        });

      return () => {
        isActive = false;
        unlisten?.();
      };
    }

    const handleDragEnter = (event: DragEvent) => {
      event.preventDefault();
      dragDepthRef.current += 1;
      setIsDragging(true);
    };

    const handleDragOver = (event: DragEvent) => {
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "copy";
      }
    };

    const handleDragLeave = (event: DragEvent) => {
      event.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDragging(false);
      }
    };

    const handleDrop = (event: DragEvent) => {
      event.preventDefault();
      dragDepthRef.current = 0;
      setIsDragging(false);

      const { paths, rejectedCount } = extractDropCandidates(
        event.dataTransfer,
      );

      if (paths.length > 0) {
        processDroppedPaths(paths, addProject);
      }

      if (rejectedCount > 0) {
        showDropError(
          paths.length === 0
            ? "Only folders can be added to OpenIn. Dropped files were ignored."
            : "Only folders are supported. Non-folder items were ignored.",
        );
      } else if (paths.length > 0) {
        clearDropError();
      }
    };

    window.addEventListener("dragenter", handleDragEnter);
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("dragleave", handleDragLeave);
    window.addEventListener("drop", handleDrop);

    return () => {
      window.removeEventListener("dragenter", handleDragEnter);
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("dragleave", handleDragLeave);
      window.removeEventListener("drop", handleDrop);
    };
  }, [addProject, clearDropError, showDropError]);

  return { isDragging, dropError, clearDropError };
}
