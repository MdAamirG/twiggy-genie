"use client";

import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setDark, useDark } from "@/lib/use-dark";

export function ThemeToggle({ className }: { className?: string }) {
  const dark = useDark();
  return (
    <Button variant="ghost" size="icon" className={className} aria-label={dark ? "Switch to the light theme" : "Switch to the dark theme"} onClick={() => setDark(!dark)}>
      {/* Both are there and CSS shows one, so the server needn't know which. */}
      <Sun aria-hidden="true" className="hidden dark:block" />
      <Moon aria-hidden="true" className="dark:hidden" />
    </Button>
  );
}
