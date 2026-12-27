"use client";

import { ChevronDown, KeyRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Copyable } from "@/components/copyable";
import { Dialog } from "@/components/dialog";
import { Form, FormField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Card } from "@/components/ui/surface";
import { ApiError, callApi } from "@/lib/api";
import { connectSteps } from "@/lib/connect";
import { day } from "@/lib/order";

type Token = { id: string; name: string | null; created_at: string };

/** Tokens for assistants, which can shop with them and nothing else (D24). A new one is in memory only while this page is open. */
export function Assistants({ isGuest }: { isGuest: boolean }) {
  const [tokens, setTokens] = useState<Token[]>();
  const [made, setMade] = useState<Token & { token: string }>();
  const [revoking, setRevoking] = useState<Token>();
  const [error, setError] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const newToken = useRef<HTMLHeadingElement>(null);

  const load = useCallback(
    () =>
      callApi<{ tokens: Token[] }>("GET", "/api/tokens").then(
        (answer) => {
          setTokens(answer.tokens);
          setError(undefined);
        },
        (thrown: Error) => setError(thrown.message),
      ),
    [],
  );
  useEffect(() => void load(), [load]);
  useEffect(() => newToken.current?.focus(), [made]);

  async function revoke({ id }: Token) {
    try {
      await callApi("DELETE", `/api/tokens/${id}`);
    } catch (thrown) {
      setRevoking(undefined);
      if (!(thrown instanceof ApiError && thrown.code === "TOKEN_NOT_FOUND")) return setError(`Not revoked. ${(thrown as Error).message}`);
    }
    if (made?.id === id) setMade(undefined);
    setRevoking(undefined);
    await load();
    heading.current?.focus(); // the button that opened the question is gone
  }

  const url = `${location.origin}/mcp`; // only shown after logging in, so never rendered on the server
  return (
    <section aria-labelledby="assistants" className="mt-12 space-y-6">
      <div className="space-y-2">
        <h2 ref={heading} id="assistants" tabIndex={-1} className="type-h2">
          Connect your assistant
        </h2>
        <p className="max-w-[60ch] text-muted-foreground">
          Claude, or any other assistant that speaks MCP, can order for you.{" "}
          {isGuest ? "With a guest account, make a token first: it is how the assistant logs in." : "Some only need the address below, others a token."} They follow your allergies, but can’t change them.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Card className="space-y-4 p-6">
          <h3 className="type-h3">How to connect</h3>
          <Copyable name="address" text={url} />
          <ConnectGuide url={url} token={made?.token} withLogin={!isGuest} />
        </Card>

        <div className="space-y-6">
          <Card className="p-6">
            <h3 className="type-h3 mb-4">Make a token</h3>
            <Form
              key={made?.id}
              button="Create a token"
              send={async ({ name }) => {
                setMade(await callApi<Token & { token: string }>("POST", "/api/tokens", { name }));
                void load();
              }}
            >
              <FormField name="name" label="Name of the assistant" hint="So that you know which one to revoke later." maxLength={100} required />
            </Form>
          </Card>

          {made && (
            <div className="animate-rise space-y-4 rounded-lg border-2 border-primary bg-secondary p-6">
              <div>
                <h3 ref={newToken} tabIndex={-1} className="type-h3">
                  Copy the token for {made.name} now
                </h3>
                <p>You can’t see it again. Whoever has it can order for you, until you revoke it.</p>
              </div>
              <Copyable name="token" text={made.token} />
            </div>
          )}

          <FieldError>{error}</FieldError>
          {tokens && tokens.length > 0 && (
            <Card className="p-6">
              <h3 className="type-h3">Your tokens</h3>
              <ul className="divide-y">
                {tokens.map((token) => (
                  <li key={token.id} className="flex items-center gap-4 py-3 last:pb-0">
                    <KeyRound aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                    <p className="min-w-0 flex-1">
                      <strong className="block break-words">{token.name}</strong>
                      <span className="type-small text-muted-foreground">Created {day(token.created_at)}</span>
                    </p>
                    <Button variant="destructive" onClick={() => setRevoking(token)}>
                      Revoke<span className="sr-only"> {token.name}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
      <Dialog title={`Revoke ${revoking?.name}?`} open={revoking !== undefined} onClose={() => setRevoking(undefined)}>
        <p>An assistant that uses this token can’t order for you any more, from this moment.</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="destructive" onClick={() => revoking && void revoke(revoking)}>Revoke</Button>
          <Button variant="outline" onClick={() => setRevoking(undefined)}>
            Keep it
          </Button>
        </div>
      </Dialog>
    </section>
  );
}

/**
 * One foldable step per assistant. Shared with the landing page, where nobody has a token yet. The first one logs in with a password, which a
 * guest doesn't have.
 */
export const ConnectGuide = ({ url, token = "<token>", withLogin = true }: { url: string; token?: string; withLogin?: boolean }) => (
  <div className="divide-y rounded-md border">
    {connectSteps(url, token).slice(withLogin ? 0 : 1).map(({ client, how, text }, index) => (
      <details key={client} open={index === 0} className="group">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-sm px-4 py-3 font-semibold transition-colors hover:bg-secondary/60 [&::-webkit-details-marker]:hidden">
          {client}
          <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 px-4 pb-4">
          <p className="type-small text-muted-foreground">{how}</p>
          <Copyable name={`text for ${client}`} text={text} />
        </div>
      </details>
    ))}
  </div>
);
