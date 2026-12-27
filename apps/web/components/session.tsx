"use client";

import { CloudOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState, Loading, Page, Skeleton } from "@/components/ui/surface";
import { type ApiError, callApi, forgetChat, type Profile } from "@/lib/api";

type Session = {
  /** Undefined until the API has said who is logged in, null when nobody is. */
  profile: Profile | null | undefined;
  setProfile: (profile: Profile | null) => void;
  /** How many delivery minutes pass in a real one. Missing while an older API is live. */
  simSpeed: number | undefined;
  logOut: () => Promise<void>;
};
const SessionContext = createContext<Session | undefined>(undefined);
export const useSession = () => useContext(SessionContext)!;

type Answer = { profile: Profile | null; sim_speed?: number };
/** Nobody being logged in is an answer here, not an error. An older API, still live in the minute after a release, only has the profile. */
const whoIsHere = () =>
  callApi<Answer>("GET", "/api/session").catch(async (thrown: ApiError): Promise<Answer> => {
    if (thrown.code !== undefined) throw thrown;
    return { profile: await callApi<Profile>("GET", "/api/profile").catch((refusal: ApiError) => (refusal.code === "UNAUTHORIZED" ? null : Promise.reject(refusal))) };
  });

/** Who is logged in, for every page. The API decides, so an expired login counts as none. Without a cookie there is nothing to ask. */
export function SessionProvider({ hasCookie, children }: { hasCookie: boolean; children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null | undefined>(hasCookie ? undefined : null);
  const [simSpeed, setSimSpeed] = useState<number>();
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    try {
      const { profile, sim_speed } = await whoIsHere();
      setProfile(profile);
      setSimSpeed(sim_speed);
      setError(undefined);
    } catch (thrown) {
      setError((thrown as Error).message);
    }
  }, []);
  useEffect(() => {
    if (hasCookie) void load();
  }, [hasCookie, load]);

  // All tabs share one login, so another tab may have changed it. The page is loaded afresh then, or it would show one user's chat to another.
  const email = profile?.email;
  // Someone who has just logged in here was nobody when the page was loaded, so the speed isn't known yet.
  useEffect(() => {
    if (email && simSpeed === undefined) void whoIsHere().then(({ sim_speed }) => setSimSpeed(sim_speed), () => undefined);
  }, [email, simSpeed]);
  useEffect(() => {
    if (profile === undefined) return;
    async function check() {
      if (document.visibilityState !== "visible") return;
      const now = await whoIsHere().then(({ profile }) => profile, () => undefined);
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
    <SessionContext value={{ profile, setProfile, simSpeed, logOut }}>
      {profile === undefined && error ? (
        <main className="flex-1">
          <EmptyState icon={CloudOff} title="Twiggy isn’t answering" actions={<Button onClick={() => void load()}>Try again</Button>}>
            <span role="alert">{error}</span>
          </EmptyState>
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
export function Member({ waiting, children }: { waiting?: ReactNode; children: (profile: Profile) => ReactNode }) {
  const router = useRouter();
  const { profile } = useSession();
  useEffect(() => {
    if (profile) sessionStorage.removeItem(WANTED_KEY);
    if (profile !== null) return;
    sessionStorage.setItem(WANTED_KEY, location.pathname + location.search);
    router.replace("/login");
  }, [profile, router]);
  return profile ? (
    children(profile)
  ) : (
    (waiting ?? (
      <Page>
        <Loading label="One moment…" className="space-y-4">
          <Skeleton className="h-12 w-2/3" />
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-64 rounded-lg" />
        </Loading>
      </Page>
    ))
  );
}
