/** A lamp with a twig growing out of its spout. Decoration: the name always stands next to it. */
export const Lamp = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 48 40" className={className} aria-hidden="true" fill="none">
    <path d="M13 21h22c4 0 5-4 9-5-1 9-8 15-16 15h-4c-6 0-10-4-11-10Z" fill="currentColor" />
    <path d="M14 22c-6-3-10 0-9 4s6 5 11 3" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    <path d="M18 37h14M22 31v5h6v-5M19 17h10l2 3H17zM24 14v2" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M43 15c0-5-2-8-5-11" stroke="var(--twig)" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M42 10c-5 1-8-1-9-5 5-1 8 1 9 5ZM42 9c0-4 2-6 5-7 1 4-1 7-5 7Z" fill="var(--twig)" />
  </svg>
);

/** Genie's face in the chat. */
export const GenieAvatar = () => (
  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full border bg-highlight text-highlight-foreground">
    <Lamp className="h-5" />
  </span>
);
