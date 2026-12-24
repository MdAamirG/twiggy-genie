"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

type DialogProps = { title: string; open: boolean; onClose: () => void; className?: string; children: ReactNode };

/** The browser's own dialog: it holds the focus, closes with Escape, and gives the focus back. */
export function Dialog({ title, open, onClose, className, children }: DialogProps) {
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
      className={cn("m-auto w-[min(30rem,calc(100%-2rem))] rounded-xl bg-card p-5 text-foreground backdrop:bg-foreground/50 sm:p-7", className)}
    >
      {open && (
        <>
          <div className="mb-5 flex items-start justify-between gap-4">
            <h2 id={id} className="text-3xl leading-tight font-extrabold">
              {title}
            </h2>
            <Button variant="ghost" className="-mt-1 -mr-2 px-3" aria-label="Close" onClick={onClose}>
              <X aria-hidden="true" className="size-5" />
            </Button>
          </div>
          {children}
        </>
      )}
    </dialog>
  );
}
