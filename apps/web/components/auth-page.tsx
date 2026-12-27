"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { useSession, wantedPage } from "@/components/session";

/** The login and sign-up pages: an apricot side like the landing page, and the form beside it. Logged-in users go to the page they wanted, or the shop. */
export function AuthPage({ title, side, children }: { title: string; side: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const { profile } = useSession();
  useEffect(() => {
    if (profile) router.replace(wantedPage());
  }, [profile, router]);
  return (
    <main className="grid flex-1 lg:grid-cols-2">
      <div className="bg-highlight px-4 py-8 text-primary sm:px-6 sm:py-14 lg:flex lg:justify-end">
        <div className="mx-auto w-full max-w-lg space-y-6 lg:mx-0 lg:max-w-[33rem] lg:pr-14">
          <h1 className="text-5xl leading-[0.95] font-extrabold tracking-tight sm:text-6xl">{title}</h1>
          {side}
        </div>
      </div>
      <div className="px-4 py-10 sm:px-6 sm:py-14">
        <div className="mx-auto w-full max-w-lg lg:mx-0 lg:max-w-[33rem] lg:pl-14">{children}</div>
      </div>
    </main>
  );
}
