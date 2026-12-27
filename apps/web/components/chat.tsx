"use client";

import { Conversation, IDEAS, Welcome } from "@/components/conversation";
import { Member } from "@/components/session";
import { Loading, Skeleton } from "@/components/ui/surface";

/** The welcome is the same for everyone, so it is in the page itself, before anyone knows who is logged in. */
const waiting = (
  <Loading label="Opening your chat…" className="flex max-w-3xl flex-1 flex-col justify-center gap-8 pb-40">
    <Welcome />
    <div className={IDEAS}>
      {[0, 1, 2, 3, 4, 5].map((idea) => (
        <Skeleton key={idea} className="h-14 rounded-lg sm:h-16" />
      ))}
    </div>
  </Loading>
);

export const Chat = () => <Member waiting={waiting}>{(profile) => <Conversation profile={profile} />}</Member>;
