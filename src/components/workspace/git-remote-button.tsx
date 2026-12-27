import { ChevronDownIcon, ExternalLinkIcon, RefreshCwIcon } from "lucide-react";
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
import { GitProviderIcon } from "@/components/workspace/git-provider-icon";
import type { ProjectLink } from "@/types/project";

export interface GitRemoteButtonProps {
  gitLinks: readonly ProjectLink[];
  onOpenLink: (link: ProjectLink) => void;
  onRefresh?: () => void;
}

/**
 * Adaptive Git repository quick-open control rendered inside `ProjectDetails` only:
 * - 0 remotes: renders nothing (zero clutter)
 * - 1 remote: renders a single outline icon button with the Git host's brand icon
 * - 2+ remotes: renders a compact dropdown listing each detected remote
 */
export function GitRemoteButton({
  gitLinks,
  onOpenLink,
  onRefresh,
}: GitRemoteButtonProps) {
  if (gitLinks.length === 0) {
    return null;
  }

  if (gitLinks.length === 1) {
    const link = gitLinks[0];
    return (
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-10 shrink-0 rounded-lg"
        aria-label={`Open ${link.label} repository`}
        title={`Open on ${link.label} (${link.url})`}
        onClick={() => onOpenLink(link)}
      >
        <GitProviderIcon provider={link.provider} className="size-4" />
      </Button>
    );
  }

  const primary = gitLinks[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="h-10 shrink-0 gap-1.5 rounded-lg px-2.5"
            aria-label={`Open Git repository (${gitLinks.length} remotes)`}
            title={`Git repositories (${gitLinks.length} remotes)`}
          />
        }
      >
        <GitProviderIcon provider={primary.provider} className="size-4" />
        <ChevronDownIcon
          className="size-3.5 text-muted-foreground"
          aria-hidden="true"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Git Repositories</DropdownMenuLabel>
          {gitLinks.map((link) => (
            <DropdownMenuItem
              key={link.id}
              onClick={() => onOpenLink(link)}
              className="gap-2"
            >
              <GitProviderIcon
                provider={link.provider}
                className="size-4 text-muted-foreground"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground">
                  {link.remoteName
                    ? `${link.label} (${link.remoteName})`
                    : link.label}
                </p>
                <p className="truncate font-mono text-[10px] text-muted-foreground">
                  {link.url.replace(/^https?:\/\//, "")}
                </p>
              </div>
              <ExternalLinkIcon
                className="size-3 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {onRefresh && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={onRefresh}>
                <RefreshCwIcon aria-hidden="true" />
                <span>Refresh Git Remotes</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
