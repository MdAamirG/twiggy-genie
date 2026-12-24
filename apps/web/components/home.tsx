"use client";

import { Landing } from "@/components/landing";
import { useSession } from "@/components/session";
import { Shop } from "@/components/shop";

/** The landing page for visitors, the shop for users (D72). */
export function Home() {
  const { profile } = useSession();
  if (profile === null) return <Landing />;
  if (profile) return <Shop profile={profile} />;
  return (
    <p role="status" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      One moment…
    </p>
  );
}
