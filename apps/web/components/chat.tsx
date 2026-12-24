"use client";

import { Conversation } from "@/components/conversation";
import { Member } from "@/components/session";

export function Chat() {
  return (
    <Member>
      {(profile) => (
        <>
          <div>
            <h1 className="text-2xl font-bold">Ask Genie</h1>
            <p className="text-sm text-muted-foreground">
              Diet: {profile.diet}. Allergies: {profile.allergens.join(", ").replaceAll("_", " ") || "none"}.
            </p>
          </div>
          <Conversation profile={profile} />
        </>
      )}
    </Member>
  );
}
