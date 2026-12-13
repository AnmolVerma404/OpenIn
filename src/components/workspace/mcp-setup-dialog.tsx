import { useEffect, useState } from "react";
import {
  CheckIcon,
  CopyIcon,
  Loader2Icon,
  PlugIcon,
  TerminalIcon,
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
import { Separator } from "@/components/ui/separator";
import {
  MCP_EXAMPLE_PROMPTS,
  MCP_TOOLS_SUMMARY,
  fetchMcpServerConfig,
  formatClaudeCodeCommand,
  formatMcpJsonSnippet,
  getFallbackMcpConfig,
  type McpServerConfig,
} from "@/lib/mcp-config";

export interface McpSetupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type CopiedTarget = "json" | "cli" | null;

/**
 * Dialog that surfaces OpenIn's auto-detected local stdio MCP server configuration
 * so users can connect OpenIn to Antigravity, Claude Desktop, Claude Code, Cursor, or Windsurf.
 */
export function McpSetupDialog({ open, onOpenChange }: McpSetupDialogProps) {
  const [config, setConfig] = useState<McpServerConfig>(() =>
    getFallbackMcpConfig(),
  );
  const [isLoading, setIsLoading] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState<CopiedTarget>(null);

  useEffect(() => {
    if (!open) {
      setCopiedTarget(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    void fetchMcpServerConfig().then((resolved) => {
      if (!cancelled) {
        setConfig(resolved);
        setIsLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const jsonSnippet = formatMcpJsonSnippet(config);
  const cliCommand = formatClaudeCodeCommand(config);

  const handleCopy = async (target: "json" | "cli", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      window.setTimeout(() => {
        setCopiedTarget((current) => (current === target ? null : current));
      }, 2000);
    } catch {
      // Ignore clipboard permission errors in restricted environments.
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-x-hidden overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="min-w-0 pr-6">
          <div className="flex items-center gap-2">
            <PlugIcon className="size-4 text-muted-foreground" />
            <DialogTitle>MCP Server Setup</DialogTitle>
            <Badge variant="secondary" className="font-mono text-[10px]">
              stdio
            </Badge>
          </div>
          <DialogDescription>
            Connect OpenIn to AI clients like Antigravity, Claude Desktop,
            Claude Code, Cursor, or Windsurf to list and launch your saved
            projects using natural language.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin" />
            <span>Detecting OpenIn executable path...</span>
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-3">
            {config.isPreviewFallback && (
              <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                Showing an example install path in browser preview. In the
                OpenIn desktop app, your installed executable path is detected
                automatically.
              </p>
            )}

            {/* Standard mcpServers JSON */}
            <section
              aria-label="MCP JSON configuration"
              className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-muted/30 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  JSON Config (Antigravity, Claude, Cursor)
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopy("json", jsonSnippet)}
                >
                  {copiedTarget === "json" ? (
                    <>
                      <CheckIcon className="size-3.5" />
                      Copied JSON
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-3.5" />
                      Copy JSON
                    </>
                  )}
                </Button>
              </div>
              <pre className="max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded-lg border border-border/70 bg-background p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
                <code>{jsonSnippet}</code>
              </pre>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Paste into{" "}
                <code className="font-mono text-foreground">
                  ~/.gemini/config/mcp_config.json
                </code>{" "}
                (Antigravity),{" "}
                <code className="font-mono text-foreground">
                  claude_desktop_config.json
                </code>{" "}
                (Claude Desktop), or your editor&apos;s MCP settings.
              </p>
            </section>

            {/* Claude Code CLI */}
            <section
              aria-label="Claude Code CLI command"
              className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-muted/30 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <TerminalIcon className="size-3.5 text-muted-foreground" />
                  <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                    Claude Code CLI
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopy("cli", cliCommand)}
                >
                  {copiedTarget === "cli" ? (
                    <>
                      <CheckIcon className="size-3.5" />
                      Copied Command
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-3.5" />
                      Copy Command
                    </>
                  )}
                </Button>
              </div>
              <pre className="max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded-lg border border-border/70 bg-background p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
                <code>{cliCommand}</code>
              </pre>
            </section>

            <Separator />

            {/* Available Tools & Example Prompts */}
            <section
              aria-label="Available MCP tools"
              className="flex min-w-0 flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  Available Tools
                </span>
                <Badge variant="outline">
                  {MCP_TOOLS_SUMMARY.length} tools
                </Badge>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                {MCP_TOOLS_SUMMARY.map((tool) => (
                  <div
                    key={tool.name}
                    className="rounded-lg border border-border/70 bg-muted/20 px-2.5 py-1.5"
                  >
                    <p className="font-mono text-[11px] font-medium text-foreground">
                      {tool.name}
                    </p>
                    <p className="text-[11px] leading-snug text-muted-foreground">
                      {tool.description}
                    </p>
                  </div>
                ))}
              </div>
              <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
                Try asking:{" "}
                {MCP_EXAMPLE_PROMPTS.map((prompt, index) => (
                  <span key={prompt}>
                    {index > 0 ? " · " : ""}
                    <span className="italic text-foreground">
                      &ldquo;{prompt}&rdquo;
                    </span>
                  </span>
                ))}
              </p>
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
