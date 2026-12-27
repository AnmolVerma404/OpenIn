import { useMemo } from "react";
import {
  CopyIcon,
  FolderOpenIcon,
  GitBranchIcon,
  Link2Icon,
  MoreHorizontalIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  Trash2Icon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getFileManagerActionLabel } from "@/lib/file-manager";
import { cn } from "@/lib/utils";
import type { Project } from "@/types/project";

export interface ProjectActionsMenuProps {
  project: Project;
  onOpenInFileManager: () => void;
  onCopyPath: () => void;
  onTogglePin: () => void;
  onRename: () => void;
  onRemove: () => void;
  /** Optional handler to scan/refresh Git remotes (provided in ProjectDetails only). */
  onDetectGitRepo?: () => void;
  hasGitLinks?: boolean;
  /** Optional handler to open the custom project links dialog (provided in ProjectDetails only). */
  onManageLinks?: () => void;
  hasCustomLinks?: boolean;
  triggerSize?: "icon-xs" | "icon-sm";
  triggerClassName?: string;
  align?: "start" | "end";
}

/**
 * Consolidated three-dot (`...`) overflow menu for secondary project actions:
 * Open in File Explorer / Reveal in Finder, Copy Path, Pin/Unpin, Rename,
 * optional Detect Git Repository, and Remove.
 */
export function ProjectActionsMenu({
  project,
  onOpenInFileManager,
  onCopyPath,
  onTogglePin,
  onRename,
  onRemove,
  onDetectGitRepo,
  hasGitLinks = false,
  onManageLinks,
  hasCustomLinks = false,
  triggerSize = "icon-xs",
  triggerClassName,
  align = "end",
}: ProjectActionsMenuProps) {
  const fileManagerLabel = useMemo(() => getFileManagerActionLabel(), []);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size={triggerSize}
            aria-label={`More actions for ${project.name}`}
            title="More actions"
            onClick={(event) => event.stopPropagation()}
            className={cn(
              "text-muted-foreground hover:text-foreground",
              triggerClassName,
            )}
          />
        }
      >
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={onOpenInFileManager}>
            <FolderOpenIcon aria-hidden="true" />
            <span>{fileManagerLabel}</span>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onCopyPath}>
            <CopyIcon aria-hidden="true" />
            <span>Copy Path</span>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onTogglePin}>
            {project.pinned ? (
              <>
                <PinOffIcon aria-hidden="true" />
                <span>Unpin</span>
              </>
            ) : (
              <>
                <PinIcon aria-hidden="true" />
                <span>Pin</span>
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onRename}>
            <PencilIcon aria-hidden="true" />
            <span>Rename</span>
          </DropdownMenuItem>
          {onDetectGitRepo && (
            <DropdownMenuItem onClick={onDetectGitRepo}>
              <GitBranchIcon aria-hidden="true" />
              <span>
                {hasGitLinks ? "Refresh Git Remotes" : "Detect Git Repository"}
              </span>
            </DropdownMenuItem>
          )}
          {onManageLinks && (
            <DropdownMenuItem onClick={onManageLinks}>
              <Link2Icon aria-hidden="true" />
              <span>{hasCustomLinks ? "Manage Links..." : "Add Link..."}</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem variant="destructive" onClick={onRemove}>
            <Trash2Icon aria-hidden="true" />
            <span>Remove</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
