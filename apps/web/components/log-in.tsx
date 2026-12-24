"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Form, FormField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { useSession } from "@/components/session";
import { logIn } from "@/lib/api";
import { DEMO_USERS } from "@/lib/options";

/** Logs in as a demo user in one click. `chosen` is the one it is busy with. */
export function useDemoLogIn() {
  const router = useRouter();
  const { setProfile } = useSession();
  const [chosen, setChosen] = useState<string>();
  const [error, setError] = useState<string>();

  async function use({ email, password }: { email: string; password: string }) {
    if (chosen) return;
    setChosen(email);
    setError(undefined);
    try {
      setProfile(await logIn({ email, password }));
      router.replace("/");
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
    <div className="space-y-2">
      {DEMO_USERS.map((user) => (
        <Button
          key={user.email}
          variant="outline"
          className="h-auto w-full flex-col items-start gap-0 py-2.5 text-left whitespace-normal"
          disabled={chosen !== undefined}
          focusableWhenDisabled
          onClick={() => void use(user)}
        >
          <span>{chosen === user.email ? "One moment…" : user.name}</span>
          <span className="text-sm font-normal text-muted-foreground">{user.about}</span>
        </Button>
      ))}
      <FieldError>{error}</FieldError>
    </div>
  );
}

export function LogInForm() {
  const router = useRouter();
  const { setProfile } = useSession();
  return (
    <Form
      button="Log in"
      send={async ({ email = "", password = "" }) => {
        setProfile(await logIn({ email, password }));
        router.replace("/");
      }}
    >
      <FormField name="email" label="Email" type="email" autoComplete="email" required />
      <FormField name="password" label="Password" type="password" autoComplete="current-password" required />
    </Form>
  );
}
