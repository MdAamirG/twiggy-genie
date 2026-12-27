"use client";

import { Landing } from "@/components/landing";
import { useSession } from "@/components/session";
import { Placeholder, Shop } from "@/components/shop";
import { Page, Skeleton } from "@/components/ui/surface";

/** The landing page for visitors, the shop for users (D72). */
export function Home() {
  const { profile } = useSession();
  if (profile === null) return <Landing />;
  if (profile) return <Shop profile={profile} />;
  return (
    <Page wide>
      <Skeleton className="h-12 max-w-md" />
      <Skeleton className="mt-6 h-14 max-w-2xl rounded-xl" />
      <Placeholder />
    </Page>
  );
}
