import {
  ExternalLinkIcon,
  FolderPlusIcon,
  MoreHorizontalIcon,
  PencilIcon,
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
import { cn } from "@/lib/utils";
import type { ProjectGroup } from "@/types/project";

export interface GroupActionsMenuProps {
  group: ProjectGroup;
  onOpenAll: () => void;
  onAddFolder: () => void;
  onRename: () => void;
  onDelete: () => void;
  triggerSize?: "icon-xs" | "icon-sm";
  triggerClassName?: string;
  align?: "start" | "end";
}

/**
 * Consolidated three-dot (`...`) overflow menu for Workspace Group actions:
 * Open All, Add Folder, Rename, and Delete Group — matching `ProjectActionsMenu`.
 */
export function GroupActionsMenu({
  group,
  onOpenAll,
  onAddFolder,
  onRename,
  onDelete,
  triggerSize = "icon-xs",
  triggerClassName,
  align = "end",
}: GroupActionsMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size={triggerSize}
            aria-label={`More actions for group ${group.name}`}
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
      <DropdownMenuContent align={align} className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuItem
            disabled={group.projectIds.length === 0}
            onClick={onOpenAll}
          >
            <ExternalLinkIcon aria-hidden="true" />
            <span>Open All ({group.projectIds.length})</span>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onAddFolder}>
            <FolderPlusIcon aria-hidden="true" />
            <span>Add Folder</span>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onRename}>
            <PencilIcon aria-hidden="true" />
            <span>Rename</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem variant="destructive" onClick={onDelete}>
            <Trash2Icon aria-hidden="true" />
            <span>Delete Group</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
