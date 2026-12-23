import type { Metadata } from "next";
import { Chat } from "@/components/chat";

export const metadata: Metadata = { title: "Genie" };

export default function ChatPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 px-4 pt-6 sm:px-6">
      <Chat />
    </main>
  );
}
