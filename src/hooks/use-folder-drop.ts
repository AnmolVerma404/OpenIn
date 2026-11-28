import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  extractPathsFromDataTransfer,
  processDroppedPaths,
} from "@/lib/drop-handler";
import { useProjectStore } from "@/store/use-project-store";

export interface UseFolderDropResult {
  /** True while the user is dragging a folder/file over the application window. */
  isDragging: boolean;
}

/**
 * Global window-level drag-and-drop hook.
 *
 * - Inside the Tauri desktop runtime: listens to native `onDragDropEvent` from
 *   `@tauri-apps/api/webview` to receive real OS filesystem paths.
 * - Outside Tauri (browser dev preview & jsdom tests): listens to HTML5 DOM
 *   `dragenter`/`dragover`/`dragleave`/`drop` events on `window`.
 */
export function useFolderDrop(): UseFolderDropResult {
  const [isDragging, setIsDragging] = useState(false);
  const addProject = useProjectStore((state) => state.addProject);
  const dragDepthRef = useRef(0);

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
            processDroppedPaths(payload.paths, addProject);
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

      const paths = extractPathsFromDataTransfer(event.dataTransfer);
      if (paths.length > 0) {
        processDroppedPaths(paths, addProject);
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
  }, [addProject]);

  return { isDragging };
}
