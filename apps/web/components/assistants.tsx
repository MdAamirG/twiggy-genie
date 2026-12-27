"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/dialog";
import { Form, FormField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { ApiError, callApi } from "@/lib/api";
import { connectSteps } from "@/lib/connect";
import { day } from "@/lib/order";

type Token = { id: string; name: string | null; created_at: string };

/** Tokens for assistants, which can shop with them and nothing else (D24). A new one is in memory only while this page is open. */
export function Assistants() {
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
    <section aria-labelledby="assistants" className="mt-12">
      <h2 ref={heading} id="assistants" tabIndex={-1} className="border-b-4 border-primary pb-1 text-2xl font-bold outline-none">
        Connect your assistant
      </h2>
      <p className="mt-4 max-w-[60ch] text-lg">
        Claude, or any other assistant that speaks MCP, can order for you. Some only need the address below, others a token. They follow your allergies, but can’t change them.
      </p>

      <div className="mt-6 max-w-xl">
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
      </div>

      {made && (
        <div className="mt-6 rounded-xl bg-highlight/45 p-4 sm:p-5">
          <h3 ref={newToken} tabIndex={-1} className="text-xl font-bold outline-none">
            Copy the token for {made.name} now
          </h3>
          <p className="mt-1">You can’t see it again. Whoever has it can order for you, until you revoke it.</p>
          <Copyable name="token" text={made.token} />
        </div>
      )}

      <h3 className="mt-8 text-xl font-bold">How to connect</h3>
      <Copyable name="address" text={url} />
      <div className="mt-4 border-t">
        {connectSteps(url, made?.token ?? "<token>").map(({ client, how, text }) => (
          <details key={client} className="border-b">
            <summary className="flex min-h-12 cursor-pointer items-center font-display text-xl font-bold text-primary outline-none before:mr-3 before:content-['+'] focus-visible:ring-3 focus-visible:ring-ring [[open]>&]:before:content-['–']">
              {client}
            </summary>
            <div className="pb-5">
              <p className="max-w-[60ch]">{how}</p>
              <Copyable name={`text for ${client}`} text={text} />
            </div>
          </details>
        ))}
      </div>

      <FieldError className="mt-6">{error}</FieldError>
      {tokens && tokens.length > 0 && (
        <>
          <h3 className="mt-8 border-b pb-2 text-xl font-bold">Your tokens</h3>
          <ul>
            {tokens.map((token) => (
              <li key={token.id} className="flex items-center justify-between gap-4 border-b py-3">
                <p className="min-w-0">
                  <strong className="block text-lg break-words">{token.name}</strong>
                  <span className="text-muted-foreground">Created {day(token.created_at)}</span>
                </p>
                <Button variant="outline" onClick={() => setRevoking(token)}>
                  Revoke<span className="sr-only"> {token.name}</span>
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      <Dialog title={`Revoke ${revoking?.name}?`} open={revoking !== undefined} onClose={() => setRevoking(undefined)}>
        <p className="text-lg">An assistant that uses this token can’t order for you any more, from this moment.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => revoking && void revoke(revoking)}>Revoke</Button>
          <Button variant="outline" onClick={() => setRevoking(undefined)}>
            Keep it
          </Button>
        </div>
      </Dialog>
    </section>
  );
}

function Copyable({ name, text }: { name: string; text: string }) {
  const [note, setNote] = useState<string>();
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      {/* Reachable by keyboard, so that long lines can be scrolled. */}
      <pre role="region" aria-label={`The ${name}`} tabIndex={0} className="max-w-full overflow-x-auto rounded-lg border bg-card px-3 py-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring">
        <code>{text}</code>
      </pre>
      <Button
        variant="outline"
        onClick={() =>
          void navigator.clipboard.writeText(text).then(
            () => setNote("Copied"),
            () => setNote("Copying isn’t allowed here. Select the text instead."),
          )
        }
      >
        Copy<span className="sr-only"> the {name}</span>
      </Button>
      <span role="status">{note}</span>
    </div>
  );
}
