"use client";

import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { ApiError, callApi, forgetChat, type Profile } from "@/lib/api";

type Session = {
  /** Undefined until the API has said who is logged in, null when nobody is. */
  profile: Profile | null | undefined;
  setProfile: (profile: Profile | null) => void;
  logOut: () => Promise<void>;
};
const SessionContext = createContext<Session | undefined>(undefined);
export const useSession = () => useContext(SessionContext)!;

/** Who is logged in, for every page. The API decides, so an expired login counts as none. Without a cookie there is nothing to ask. */
export function SessionProvider({ hasCookie, children }: { hasCookie: boolean; children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null | undefined>(hasCookie ? undefined : null);
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    try {
      setProfile(await callApi<Profile>("GET", "/api/profile"));
      setError(undefined);
    } catch (thrown) {
      if (thrown instanceof ApiError && thrown.code === "UNAUTHORIZED") setProfile(null);
      else setError((thrown as Error).message);
    }
  }, []);
  useEffect(() => {
    if (hasCookie) void load();
  }, [hasCookie, load]);

  async function logOut() {
    await callApi("POST", "/api/auth/logout");
    forgetChat();
    location.assign("/"); // a fresh page, so that nothing of this user stays in memory
  }

  return (
    <SessionContext value={{ profile, setProfile, logOut }}>
      {profile === undefined && error ? (
        <main className="mx-auto max-w-md space-y-4 px-6 py-16">
          <FieldError>{error}</FieldError>
          <Button onClick={() => void load()}>Try again</Button>
        </main>
      ) : (
        children
      )}
    </SessionContext>
  );
}

/** Only for logged-in users. Anyone else is sent to the login page. */
export function Member({ children }: { children: (profile: Profile) => ReactNode }) {
  const router = useRouter();
  const { profile } = useSession();
  useEffect(() => {
    if (profile === null) router.replace("/login");
  }, [profile, router]);
  return profile ? children(profile) : <p role="status">One moment…</p>;
}
