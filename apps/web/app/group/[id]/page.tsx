import type { Metadata } from "next";
import { GroupPage } from "@/components/group";

export const metadata: Metadata = { title: "Group order", robots: { index: false }, referrer: "no-referrer" }; // the address is the invitation

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <GroupPage id={(await params).id} />;
}
