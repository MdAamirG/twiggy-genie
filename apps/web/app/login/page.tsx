import type { Metadata } from "next";
import Link from "next/link";
import { DemoUsers, LogInForm } from "@/components/log-in";

export const metadata: Metadata = { title: "Log in" };

export default function LogIn() {
  return (
    <main className="mx-auto w-full max-w-md space-y-8 px-6 py-10 sm:py-16">
      <h1 className="text-3xl font-bold">Log in to Twiggy</h1>
      <section className="space-y-3">
        <h2 className="font-semibold">Try it as a demo user</h2>
        <p className="text-muted-foreground">One click, no account. Everyone who picks the same one shares its cart and orders.</p>
        <DemoUsers />
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Or use your own account</h2>
        <LogInForm />
        <p>
          New here?{" "}
          <Link className="underline" href="/signup">
            Sign up
          </Link>
        </p>
      </section>
    </main>
  );
}
