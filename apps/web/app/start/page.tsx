import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { DemoUsers } from "@/components/log-in";
import { QuickStart } from "@/components/quick-start";

export const metadata: Metadata = { title: "Quick start" };

export default function Start() {
  return (
    <AuthPage
      always
      title="Who are you today?"
      side={
        <>
          <p className="type-lead max-w-[42ch] text-muted-foreground">
            Pick a diet and an allergy, and get a fresh account that is only yours. Then try to order something you can’t eat, here or with Genie.
          </p>
          <section aria-labelledby="demo" className="space-y-4">
            <h2 id="demo" className="type-h4">
              Or be one of the demo users
            </h2>
            <DemoUsers />
          </section>
        </>
      }
    >
      <QuickStart />
    </AuthPage>
  );
}
