"use client";

import { ArrowRight, Drumstick, Leaf, Sprout } from "lucide-react";
import { useState } from "react";
import { Form, FormField } from "@/components/form";
import { Dots } from "@/components/ui/button";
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

const ICONS = [Leaf, Sprout, Drumstick];

export function DemoUsers() {
  const { use, chosen, error } = useDemoLogIn();
  return (
    <div className="space-y-3">
      {DEMO_USERS.map((user, index) => {
        const Icon = ICONS[index]!;
        return (
          <button
            key={user.email}
            type="button"
            aria-disabled={chosen !== undefined}
            aria-busy={chosen === user.email || undefined}
            onClick={() => void use(user)}
            className="glass group flex w-full cursor-pointer items-center gap-4 rounded-lg p-4 text-left transition-[box-shadow,transform] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-3 active:scale-[0.98]"
          >
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary text-link">
              <Icon aria-hidden="true" className="size-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="type-h4 block">{user.name}</span>
              <span className="type-small text-muted-foreground">{user.about}</span>
            </span>
            {chosen === user.email ? <Dots /> : <ArrowRight aria-hidden="true" className="size-5 text-muted-foreground transition-transform group-hover:translate-x-1" />}
          </button>
        );
      })}
      <FieldError>{error}</FieldError>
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
