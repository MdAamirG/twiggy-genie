import type { Metadata } from "next";
import { ConnectPage } from "@/components/connect";

export const metadata: Metadata = { title: "Connect an assistant", robots: { index: false }, referrer: "no-referrer" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ConnectPage request={await searchParams} />;
}
