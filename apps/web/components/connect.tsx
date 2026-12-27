"use client";

import { Check, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Member } from "@/components/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { type ApiError, callApi, forgetChat, type Profile } from "@/lib/api";

type Asked = { client_name: string; goes_to: string; cancel_url: string };

/** Where Claude, ChatGPT and other assistants send someone who added Twiggy by its URL (D122). */
export const ConnectPage = ({ request }: { request: object }) => <Member>{(profile) => <Connect request={request} profile={profile} />}</Member>;

function Connect({ request, profile }: { request: object; profile: Profile }) {
  const [asked, setAsked] = useState<Asked>();
  const [problem, setProblem] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const body = JSON.stringify(request);
  useEffect(() => {
    void callApi<Asked>("POST", "/api/oauth/request", JSON.parse(body) as object).then(setAsked, setProblem);
  }, [body]);

  async function allow() {
    setBusy(true);
    setProblem(undefined);
    try {
      const { redirect_to } = await callApi<{ redirect_to: string }>("POST", "/api/oauth/approve", request);
      location.assign(redirect_to); // stays busy, because the page is about to go
    } catch (thrown) {
      setProblem(thrown as ApiError);
      setBusy(false);
    }
  }

  /** Logging in leads back to this question. */
  async function changeAccount() {
    await callApi("POST", "/api/auth/logout");
    forgetChat();
    location.reload();
  }

  if (!asked) {
    return (
      <main className="mx-auto w-full max-w-xl space-y-4 px-4 py-10 sm:px-6">
        {problem ? (
          <>
            <h1 className="text-4xl font-extrabold">This link doesn’t work</h1>
            {/* The API lists what is wrong with each part, which only helps whoever made the assistant. */}
            <p className="text-lg">{problem.details.fields ? "The assistant sent an incomplete request. Start again from the assistant." : problem.message}</p>
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              Go to Twiggy
            </Link>
          </>
        ) : (
          <p role="status">One moment…</p>
        )}
      </main>
    );
  }
  const { client_name, goes_to, cancel_url } = asked;
  return (
    <main className="mx-auto w-full max-w-xl flex-1 space-y-6 px-4 pt-8 pb-16 sm:px-6 sm:pt-14">
      <h1 className="text-4xl leading-none font-extrabold break-words sm:text-5xl">Let “{client_name}” order for you?</h1>
      <p className="border-l-4 border-primary pl-3 text-lg">
        Your answer goes to <strong className="wrap-anywhere">{goes_to}</strong>. The assistant chose its own name, so allow this only if you just added Twiggy there yourself.
      </p>
      <ul className="space-y-2 text-lg">
        {["Search and read menus, checked against your diet and allergies", "Fill your cart, and place, track and cancel orders"].map((text) => (
          <li key={text} className="flex gap-3">
            <Check aria-hidden="true" className="mt-1 size-5 shrink-0 text-primary" />
            <span>
              <span className="sr-only">It can: </span>
              {text}
            </span>
          </li>
        ))}
        {["Change your profile, allergies or address", "Order without a preview that shows the total first"].map((text) => (
          <li key={text} className="flex gap-3 text-muted-foreground">
            <X aria-hidden="true" className="mt-1 size-5 shrink-0" />
            <span>
              <span className="sr-only">It can’t: </span>
              {text}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button className="h-13 px-8 text-lg" disabled={busy} focusableWhenDisabled onClick={() => void allow()}>
          {busy ? "Connecting…" : "Allow"}
        </Button>
        <a href={cancel_url} className={buttonVariants({ variant: "outline", className: "h-13 px-8 text-lg" })}>
          Don’t allow
        </a>
      </div>
      <FieldError>{problem?.message}</FieldError>
      <p className="text-muted-foreground">
        You are logged in as {profile.name ?? profile.email}. You can end this at any time on your profile page.{" "}
        <button type="button" className="font-semibold text-foreground underline underline-offset-4" onClick={() => void changeAccount().catch(setProblem)}>
          Use another account
        </button>
      </p>
    </main>
  );
}
