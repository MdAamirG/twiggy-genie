import type { Metadata, Viewport } from "next";
import { Anek_Latin, Figtree } from "next/font/google";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AddressProvider } from "@/components/address";
import { CartProvider } from "@/components/cart";
import { Header, TabBar } from "@/components/header";
import { MotionProvider } from "@/components/motion";
import { SessionProvider } from "@/components/session";
import { Toaster } from "@/components/toaster";
import { THEME_COOKIE, themeOf } from "@/lib/theme";
import { cn } from "cn";
import "./globals.css";

// Anek is by Ek Type in Mumbai, like the fonts before it. Next.js serves both from our own address. Only "latin" is preloaded: the ₹ sign
// is in "latin-ext", which follows by itself, and preloading 100 KB for it would hold up the scripts.
const anek = Anek_Latin({ subsets: ["latin"], axes: ["wdth"], variable: "--font-anek" });
const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree" });

export const metadata: Metadata = {
  title: { default: "Twiggy Genie", template: "%s · Twiggy Genie" },
  description: "Order food by browsing, by chatting with Genie, or from any AI assistant.",
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf8f5" },
    { media: "(prefers-color-scheme: dark)", color: "#17100c" },
  ],
};

/** The API's session cookie. Scripts can't read it, but the server sees whether there is one. */
const SESSION_COOKIE = "twiggy_session";

export default async function Layout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const hasCookie = jar.has(SESSION_COOKIE);
  const theme = themeOf(jar.get(THEME_COOKIE)?.value);
  return (
    <html lang="en" className={cn(anek.variable, figtree.variable, theme)}>
      <body className="flex min-h-dvh flex-col">
        <a href="#content" className="sr-only z-50 rounded-md bg-primary text-primary-foreground focus:not-sr-only focus:fixed focus:px-4 focus:py-3 focus:top-2 focus:left-2">
          Skip to content
        </a>
        <MotionProvider>
          <SessionProvider hasCookie={hasCookie}>
            <AddressProvider>
              <CartProvider>
                <Header />
                <div id="content" tabIndex={-1} className="relative isolate flex flex-1 flex-col">
                  {children}
                </div>
                <TabBar />
              </CartProvider>
            </AddressProvider>
          </SessionProvider>
          <Toaster />
        </MotionProvider>
      </body>
    </html>
  );
}
