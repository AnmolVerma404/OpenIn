import { CheckIcon, Code2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SUPPORTED_IDES, getIdeById } from "@/constants/ides";
import { useProjectStore } from "@/store/use-project-store";

/**
 * Dropdown menu in the sidebar footer for configuring the global Default IDE.
 */
export function DefaultIdeSelector() {
  const defaultIde = useProjectStore((state) => state.defaultIde);
  const setDefaultIde = useProjectStore((state) => state.setDefaultIde);
  const activeIde = getIdeById(defaultIde);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label="Select default IDE"
            className="max-w-32 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          />
        }
      >
        <Code2Icon data-icon="inline-start" />
        <span className="truncate">{activeIde.name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Global Default IDE</DropdownMenuLabel>
          {SUPPORTED_IDES.map((ide) => (
            <DropdownMenuItem
              key={ide.id}
              onClick={() => setDefaultIde(ide.id)}
              aria-checked={defaultIde === ide.id}
            >
              <span className="flex-1">{ide.name}</span>
              {defaultIde === ide.id && (
                <CheckIcon
                  className="text-muted-foreground"
                  aria-hidden="true"
                />
              )}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
