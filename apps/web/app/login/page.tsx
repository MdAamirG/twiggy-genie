import type { Metadata } from "next";
import Link from "next/link";
import { AuthPage } from "@/components/auth-page";
import { DemoUsers, LogInForm } from "@/components/log-in";

export const metadata: Metadata = { title: "Log in" };

export default function LogIn() {
  return (
    <AuthPage
      title="Log in to Twiggy"
      side={
        <section aria-labelledby="demo" className="space-y-4">
          <h2 id="demo" className="type-h3">
            Try it as a demo user
          </h2>
          <DemoUsers />
          <p className="type-small text-muted-foreground">No account needed. Everyone who picks the same one shares its cart and orders, so don’t enter real details.</p>
        </section>
      }
    >
      <h2 className="type-h3 mb-6">Use your own account</h2>
      <LogInForm />
      <p className="mt-6">
        New here?{" "}
        <Link className="rounded-sm font-semibold text-link underline underline-offset-4" href="/signup">
          Sign up
        </Link>
        , or{" "}
        <Link className="rounded-sm font-semibold text-link underline underline-offset-4" href="/start">
          start in ten seconds
        </Link>{" "}
        without an email.
      </p>
    </AuthPage>
  );
}
