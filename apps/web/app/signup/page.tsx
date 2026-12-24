import type { Metadata } from "next";
import Link from "next/link";
import { AuthPage } from "@/components/auth-page";
import { SignUpForm } from "@/components/sign-up";

export const metadata: Metadata = { title: "Sign up" };

export default function SignUp() {
  return (
    <AuthPage
      title="Tell us what you can’t eat"
      side={
        <>
          <p className="max-w-[42ch] text-lg">Twiggy checks every dish against your diet and allergies. It won’t let you, Genie or any other assistant order one that breaks them.</p>
          <p>
            Already have an account?{" "}
            <Link className="font-semibold underline decoration-2 underline-offset-4" href="/login">
              Log in
            </Link>
          </p>
        </>
      }
    >
      <h2 className="mb-6 text-2xl font-bold">Sign up for Twiggy</h2>
      <SignUpForm />
    </AuthPage>
  );
}
