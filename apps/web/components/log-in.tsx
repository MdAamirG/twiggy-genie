"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Form, FormField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { useSession } from "@/components/session";
import { logIn } from "@/lib/api";
import { DEMO_USERS } from "@/lib/options";

/** Logs in as a demo user. `chosen` is the one it is busy with. The page itself then shows or opens the shop. */
export function useDemoLogIn() {
  const { setProfile } = useSession();
  const [chosen, setChosen] = useState<string>();
  const [error, setError] = useState<string>();

  async function use({ email, password }: { email: string; password: string }) {
    if (chosen) return;
    setChosen(email);
    setError(undefined);
    try {
      setProfile(await logIn({ email, password }));
    } catch (thrown) {
      setError((thrown as Error).message);
      setChosen(undefined);
    }
  }
  return { use, chosen, error };
}

export function DemoUsers() {
  const { use, chosen, error } = useDemoLogIn();
  return (
    <div>
      {DEMO_USERS.map((user) => (
        <Button
          key={user.email}
          variant="ghost"
          className="h-auto w-full justify-between rounded-none border-b-primary/30 px-0 py-3 text-left whitespace-normal hover:bg-primary/8 hover:text-primary"
          disabled={chosen !== undefined}
          focusableWhenDisabled
          onClick={() => void use(user)}
        >
          <span>
            <span className="block font-display text-2xl leading-tight font-bold">{chosen === user.email ? "One moment…" : user.name}</span>
            <span className="font-normal">{user.about}</span>
          </span>
          <ArrowRight aria-hidden="true" className="size-6" />
        </Button>
      ))}
      <FieldError className="mt-2 font-semibold text-primary">{error}</FieldError>
    </div>
  );
}

export function LogInForm() {
  const { setProfile } = useSession();
  return (
    <Form
      button="Log in"
      send={async ({ email = "", password = "" }) => {
        setProfile(await logIn({ email, password }));
      }}
    >
      <FormField name="email" label="Email" type="email" autoComplete="email" required />
      <FormField name="password" label="Password" type="password" autoComplete="current-password" required />
    </Form>
  );
}
