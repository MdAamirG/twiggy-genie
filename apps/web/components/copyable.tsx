"use client";

import { cn } from "cn";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Text to paste elsewhere, with a button that copies it. */
export function Copyable({ name, text, className }: { name: string; text: string; className?: string }) {
  const [note, setNote] = useState<string>();
  return (
    <div className={cn("overflow-hidden rounded-md border bg-muted", className)}>
      <div className="flex items-start gap-2 p-1">
        {/* Reachable by keyboard, so that long lines can be scrolled. */}
        <pre role="region" aria-label={`The ${name}`} tabIndex={0} className="type-small min-w-0 flex-1 overflow-x-auto rounded-sm px-3 py-3">
          <code>{text}</code>
        </pre>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-sm"
          onClick={() =>
            void navigator.clipboard.writeText(text).then(
              () => setNote("Copied"),
              () => setNote("Copying isn’t allowed here. Select the text instead."),
            )
          }
        >
          {note === "Copied" ? <Check aria-hidden="true" className="animate-pop text-success" /> : <Copy aria-hidden="true" />}
          <span className="sr-only">Copy the {name}</span>
        </Button>
      </div>
      <p role="status" className={note && note !== "Copied" ? "type-small px-4 pb-3" : "sr-only"}>
        {note}
      </p>
    </div>
  );
}
