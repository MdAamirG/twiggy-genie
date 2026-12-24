"use client";

import Link from "next/link";
import { Landing } from "@/components/landing";
import { useSession } from "@/components/session";
import { buttonVariants } from "@/components/ui/button";

/** The landing page for visitors, the shop for users (D72). */
export function Home() {
  const { profile } = useSession();
  if (profile === null) return <Landing />;
  return (
    <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-10 sm:px-6">
      {profile ? (
        <>
          <h1 className="text-3xl font-bold">Hello, {profile.name}</h1>
          <p>Tell Genie what you feel like eating.</p>
          <Link className={buttonVariants()} href="/chat">
            Ask Genie
          </Link>
        </>
      ) : (
        <p role="status">One moment…</p>
      )}
    </main>
  );
}
