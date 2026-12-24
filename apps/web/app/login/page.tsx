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
        <section aria-labelledby="demo">
          <h2 id="demo" className="border-b-4 border-primary pb-1 text-xl font-bold">
            Try it as a demo user
          </h2>
          <DemoUsers />
          <p className="mt-4 text-sm leading-snug">No account needed. Everyone who picks the same one shares its cart and orders, so don’t enter real details.</p>
        </section>
      }
    >
      <h2 className="mb-6 text-2xl font-bold">Use your own account</h2>
      <LogInForm />
      <p className="mt-6">
        New here?{" "}
        <Link className="font-semibold underline underline-offset-4" href="/signup">
          Sign up
        </Link>
      </p>
    </AuthPage>
  );
}
