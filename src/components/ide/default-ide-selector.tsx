import { useState } from "react";
import { CheckIcon, Code2Icon, SlidersHorizontalIcon } from "lucide-react";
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
import { ManageCustomIdesDialog } from "@/components/ide/manage-custom-ides-dialog";
import { SUPPORTED_IDES, getIdeById } from "@/constants/ides";
import { useProjectStore } from "@/store/use-project-store";

/**
 * Dropdown menu in the sidebar footer for configuring the global Default IDE
 * and opening the Manage Custom IDEs dialog.
 */
export function DefaultIdeSelector() {
  const defaultIde = useProjectStore((state) => state.defaultIde);
  const customIdes = useProjectStore((state) => state.customIdes);
  const setDefaultIde = useProjectStore((state) => state.setDefaultIde);
  const [manageOpen, setManageOpen] = useState(false);

  const activeIde = getIdeById(defaultIde, customIdes);

  return (
    <>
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
        <DropdownMenuContent align="end" side="top" className="w-52">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Global Default IDE</DropdownMenuLabel>
            {SUPPORTED_IDES.map((ide) => (
              <DropdownMenuItem
                key={ide.id}
                onClick={() => setDefaultIde(ide.id)}
                aria-checked={defaultIde === ide.id}
              >
                <span className="flex-1 truncate">{ide.name}</span>
                {defaultIde === ide.id && (
                  <CheckIcon
                    className="text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>

          {customIdes.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Custom IDEs</DropdownMenuLabel>
                {customIdes.map((ide) => (
                  <DropdownMenuItem
                    key={ide.id}
                    onClick={() => setDefaultIde(ide.id)}
                    aria-checked={defaultIde === ide.id}
                  >
                    <span className="flex-1 truncate">{ide.name}</span>
                    {defaultIde === ide.id && (
                      <CheckIcon
                        className="text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </>
          )}

          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => setManageOpen(true)}>
              <SlidersHorizontalIcon aria-hidden="true" />
              <span>Manage Custom IDEs...</span>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <ManageCustomIdesDialog open={manageOpen} onOpenChange={setManageOpen} />
    </>
  );
}
