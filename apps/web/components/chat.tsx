"use client";

import { Conversation, Welcome } from "@/components/conversation";
import { Member } from "@/components/session";
import { Loading, Skeleton } from "@/components/ui/surface";

/** The welcome is the same for everyone, so it is in the page itself, before anyone knows who is logged in. */
const waiting = (
  <Loading label="Opening your chat…" className="flex max-w-3xl flex-1 flex-col justify-center gap-8 pb-40">
    <Welcome />
    <div className="grid gap-3 sm:grid-cols-2">
      {[0, 1, 2, 3].map((idea) => (
        <Skeleton key={idea} className="h-16 rounded-lg" />
      ))}
    </div>
  </Loading>
);

export const Chat = () => <Member waiting={waiting}>{(profile) => <Conversation profile={profile} />}</Member>;
