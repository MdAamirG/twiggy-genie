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

  // All tabs share one login, so another tab may have changed it. The page is loaded afresh then, or it would show one user's chat to another.
  const email = profile?.email;
  useEffect(() => {
    if (profile === undefined) return;
    async function check() {
      if (document.visibilityState !== "visible") return;
      const now = await callApi<Profile>("GET", "/api/profile").catch((thrown: ApiError) => (thrown.code === "UNAUTHORIZED" ? null : undefined));
      if (now === undefined) return; // can't be reached: the next look tries again
      if (now?.email === email) setProfile(now);
      else location.reload();
    }
    const look = () => void check();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [profile === undefined, email]);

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

/** The page a visitor wanted before they were sent to log in, such as a friend's group order. Kept in the tab, never in an address. */
const WANTED_KEY = "after-login";
export const wantedPage = () => sessionStorage.getItem(WANTED_KEY) ?? "/";

/** Only for logged-in users. Anyone else is sent to the login page, and back once they have logged in. */
export function Member({ children }: { children: (profile: Profile) => ReactNode }) {
  const router = useRouter();
  const { profile } = useSession();
  useEffect(() => {
    if (profile) sessionStorage.removeItem(WANTED_KEY);
    if (profile !== null) return;
    sessionStorage.setItem(WANTED_KEY, location.pathname + location.search);
    router.replace("/login");
  }, [profile, router]);
  return profile ? children(profile) : <p role="status">One moment…</p>;
}
