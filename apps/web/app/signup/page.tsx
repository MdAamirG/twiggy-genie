import type { Metadata } from "next";
import Link from "next/link";
import { SignUpForm } from "@/components/sign-up";

export const metadata: Metadata = { title: "Sign up" };

export default function SignUp() {
  return (
    <main className="mx-auto w-full max-w-md space-y-8 px-6 py-10 sm:py-16">
      <h1 className="text-3xl font-bold">Sign up for Twiggy</h1>
      <SignUpForm />
      <p>
        Already have an account?{" "}
        <Link className="underline" href="/login">
          Log in
        </Link>
      </p>
    </main>
  );
}
