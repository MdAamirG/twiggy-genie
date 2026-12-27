"use client";

import { cn } from "cn";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";

type DialogProps = { title: string; open: boolean; onClose: () => void; /** Slides in from the side and is as high as the window. */ sheet?: boolean; children: ReactNode };

/** The browser's own dialog: it holds the focus, closes with Escape, and gives the focus back. */
export function Dialog({ title, open, onClose, sheet, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onClose={onClose}
      onClick={({ target }) => target === dialog.current && onClose()} // on the backdrop: the content fills the rest
      className={cn(
        "glass glass-over text-foreground shadow-3",
        sheet ? "sheet mr-0 ml-auto h-dvh max-h-none w-[min(28rem,100%)] rounded-none sm:rounded-l-xl" : "m-auto w-[min(30rem,calc(100%-2rem))] rounded-xl",
      )}
    >
      {open && (
        <div className="min-h-full p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id={id} className="type-h2">
              {title}
            </h2>
            <Button variant="ghost" size="icon" className="-mt-1 -mr-2" aria-label="Close" onClick={onClose}>
              <X aria-hidden="true" />
            </Button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
