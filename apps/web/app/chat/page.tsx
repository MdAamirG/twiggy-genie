import type { Metadata } from "next";
import { Chat } from "@/components/chat";

export const metadata: Metadata = { title: "Genie" };

export default function ChatPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-6 py-10">
      <Chat />
    </main>
  );
}
