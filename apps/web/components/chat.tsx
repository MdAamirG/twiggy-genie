"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Conversation } from "@/components/conversation";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { ApiError, callApi, forgetChat, type Profile } from "@/lib/api";

/** Only for logged-in users. The API decides who that is, so an expired login also ends up at the login page. */
export function Chat() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile>();
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    try {
      setProfile(await callApi<Profile>("GET", "/api/profile"));
      setError(undefined);
    } catch (thrown) {
      if (thrown instanceof ApiError && thrown.code === "UNAUTHORIZED") router.replace("/login");
      else setError((thrown as Error).message);
    }
  }, [router]);
  useEffect(() => void load(), [load]);

  async function logOut() {
    try {
      await callApi("POST", "/api/auth/logout");
      forgetChat();
      router.replace("/login");
    } catch (thrown) {
      setError(`You are still logged in. ${(thrown as Error).message}`);
    }
  }

  if (!profile) {
    return error ? (
      <div className="space-y-4">
        <FieldError>{error}</FieldError>
        <Button onClick={() => void load()}>Try again</Button>
      </div>
    ) : (
      <p role="status">One moment…</p>
    );
  }
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Hello, {profile.name}</h1>
        <Button variant="outline" onClick={() => void logOut()}>
          Log out
        </Button>
      </div>
      <FieldError>{error}</FieldError>
      <p className="text-sm text-muted-foreground">
        Diet: {profile.diet}. Allergies: {profile.allergens.join(", ") || "none"}. Delivery to: {profile.address ?? profile.city}.
      </p>
      <Conversation profile={profile} onProfile={setProfile} />
    </>
  );
}
