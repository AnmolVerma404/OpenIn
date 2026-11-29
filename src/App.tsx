import { useEffect } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { AppShell } from "@/components/layout/app-shell";
import { useProjectStore } from "@/store/use-project-store";

export function App() {
  useEffect(() => {
    void useProjectStore.getState().hydrate();
  }, []);

  return (
    <ThemeProvider defaultTheme="system">
      <TooltipProvider>
        <AppShell />
      </TooltipProvider>
    </ThemeProvider>
  );
}

export default App;
