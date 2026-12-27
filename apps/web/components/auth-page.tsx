"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { useSession, wantedPage } from "@/components/session";
import { Ambient, Card, Page } from "@/components/ui/surface";

type Props = { title: string; side: ReactNode; /** Less important than the card, so on a phone it comes after it. */ below?: ReactNode; /** Also for people who are logged in already. */ always?: boolean; children: ReactNode };

/** The login, sign-up and Quick start pages. Logged-in users go to the page they wanted, or the shop. */
export function AuthPage({ title, side, below, always, children }: Props) {
  const router = useRouter();
  const { profile } = useSession();
  useEffect(() => {
    if (profile && !always) router.replace(wantedPage());
  }, [profile, always, router]);
  return (
    <Page className="grid items-start gap-x-16 gap-y-8 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:pt-16">
      <Ambient />
      <div className="space-y-6">
        <h1 className="type-h1 lg:type-display">{title}</h1>
        {side}
      </div>
      <Card className="rounded-xl p-6 shadow-2 sm:p-8 lg:row-span-2">{children}</Card>
      {below}
    </Page>
  );
}
