import { GitBranchIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GitProvider } from "@/types/project";

export interface GitProviderIconProps {
  provider?: GitProvider;
  className?: string;
}

/**
 * Crisp monochrome vector brand icons for popular Git hosting providers
 * (GitHub, GitLab, Bitbucket, Azure DevOps, Codeberg) with a generic
 * Git branch icon fallback for self-hosted servers.
 */
export function GitProviderIcon({
  provider = "git",
  className,
}: GitProviderIconProps) {
  const iconClass = cn("size-4 shrink-0", className);

  switch (provider) {
    case "github":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className={iconClass}
        >
          <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
        </svg>
      );

    case "gitlab":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className={iconClass}
        >
          <path d="M22.65 14.39 12 22.13 1.35 14.39a.84.84 0 0 1-.3-.94l1.22-3.78 2.44-7.51a.42.42 0 0 1 .82 0l2.44 7.51h8.06l2.44-7.51a.42.42 0 0 1 .82 0l2.44 7.51 1.22 3.78a.84.84 0 0 1-.3.94Z" />
        </svg>
      );

    case "bitbucket":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className={iconClass}
        >
          <path d="M2.65 3C2.3 3 2 3.3 2 3.65c0 .04 0 .08.01.12l2.73 16.5c.07.42.43.73.85.73h13.05c.31 0 .59-.22.64-.54L22 3.77a.64.64 0 0 0-.53-.75.64.64 0 0 0-.11-.02H2.65Zm11.45 11.95H9.95l-1.12-5.9h6.38l-1.11 5.9Z" />
        </svg>
      );

    case "azure":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className={iconClass}
        >
          <path d="M22 5.45v12.83l-5.5 3.72-8.2-2.99v2.97L3.8 16.2l11.94.93V6.9L11.2 4.35l-.02 2.49L4.7 8.79 2 12.16v5.2l2.75 1.22-.95-5.64 6.53-2.55v-4.2L17.05 2 22 5.45Z" />
        </svg>
      );

    case "codeberg":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className={iconClass}
        >
          <path d="M12 2a10 10 0 0 0-8.66 15.01L11.88 7.6a.2.2 0 0 1 .36.06L18.42 19.7A10 10 0 0 0 12 2Zm.2 7.42-5.6 10.67A9.96 9.96 0 0 0 12 22a9.96 9.96 0 0 0 5.31-1.53L12.2 9.42Z" />
        </svg>
      );

    default:
      return <GitBranchIcon className={iconClass} aria-hidden="true" />;
  }
}
