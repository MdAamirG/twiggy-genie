"use client";

import { Bot, Check, Unplug, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Lamp } from "@/components/logo";
import { Member } from "@/components/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Ambient, Card, EmptyState, Loading, Page, Skeleton } from "@/components/ui/surface";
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
    return problem ? (
      <main className="flex-1">
        <EmptyState
          icon={Unplug}
          title="This link doesn’t work"
          actions={
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              Go to Twiggy
            </Link>
          }
        >
          {/* The API lists what is wrong with each part, which only helps whoever made the assistant. */}
          {problem.details.fields ? "The assistant sent an incomplete request. Start again from the assistant." : problem.message}
        </EmptyState>
      </main>
    ) : (
      <Page className="max-w-xl">
        <Loading label="One moment…">
          <Skeleton className="h-96 rounded-xl" />
        </Loading>
      </Page>
    );
  }
  const { client_name, goes_to, cancel_url } = asked;
  return (
    <Page className="max-w-xl">
      <Ambient />
      <Card className="space-y-6 rounded-xl p-6 shadow-3 sm:p-8">
        <div aria-hidden="true" className="flex items-center gap-3 text-primary">
          <span className="grid size-14 place-items-center rounded-lg bg-secondary">
            <Bot className="size-8" />
          </span>
          <span className="h-0.5 w-8 border-t-2 border-dashed border-input" />
          <span className="grid size-14 place-items-center rounded-lg bg-highlight text-highlight-foreground">
            <Lamp className="h-8" />
          </span>
        </div>
        <h1 className="type-h1 break-words">Let “{client_name}” order for you?</h1>
        <p className="rounded-md bg-warn-soft px-4 py-3">
          Your answer goes to <strong className="wrap-anywhere">{goes_to}</strong>. The assistant chose its own name, so allow this only if you just added Twiggy there yourself.
        </p>
        <ul className="space-y-3">
          {["Search and read menus, checked against your diet and allergies", "Fill your cart, and place, track and cancel orders"].map((text) => (
            <li key={text} className="flex gap-3">
              <Check aria-hidden="true" className="size-6 shrink-0 text-success" />
              <span>
                <span className="sr-only">It can: </span>
                {text}
              </span>
            </li>
          ))}
          {["Change your profile, allergies or address", "Order without a preview that shows the total first"].map((text) => (
            <li key={text} className="flex gap-3 text-muted-foreground">
              <X aria-hidden="true" className="size-6 shrink-0 text-danger" />
              <span>
                <span className="sr-only">It can’t: </span>
                {text}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-3">
          <Button size="xl" loading={busy} onClick={() => void allow()}>
            Allow
          </Button>
          <a href={cancel_url} className={buttonVariants({ variant: "outline", size: "xl" })}>
            Don’t allow
          </a>
        </div>
        <FieldError>{problem?.message}</FieldError>
        <p className="type-small text-muted-foreground">
          You are logged in as {profile.name ?? profile.email}. You can end this at any time on your profile page.{" "}
          <button type="button" className="rounded-sm font-semibold text-link underline underline-offset-4" onClick={() => void changeAccount().catch(setProblem)}>
            Use another account
          </button>
        </p>
      </Card>
    </Page>
  );
}
