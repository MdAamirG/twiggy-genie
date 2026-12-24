import type { Metadata } from "next";
import { Chat } from "@/components/chat";

export const metadata: Metadata = { title: "Genie" };

export default function ChatPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pt-6 sm:pt-10 sm:px-6">
      <Chat />
    </main>
  );
}
