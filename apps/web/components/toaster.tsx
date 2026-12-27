"use client";

import { Toaster as Sonner } from "sonner";

/** Short news about what the user just did. Problems stay in the page, next to what caused them. */
export const Toaster = () => (
  <Sonner
    position="bottom-right"
    offset={{ bottom: "6rem", right: "1.5rem" }} // above the cart bar
    mobileOffset={{ bottom: "9.5rem", left: "1rem", right: "1rem" }}
    toastOptions={{
      unstyled: true,
      classNames: {
        toast: "glass flex w-full items-center gap-3 rounded-lg p-4 text-foreground shadow-3 sm:w-88",
        title: "font-semibold",
        description: "type-small text-muted-foreground",
        icon: "text-link",
        actionButton: "ml-auto h-9 shrink-0 cursor-pointer rounded-sm bg-primary px-3 text-sm font-semibold text-primary-foreground",
      },
    }}
  />
);
