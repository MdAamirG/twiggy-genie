"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isTextUIPart, isToolUIPart, type UIMessage } from "ai";
import { useRouter } from "next/navigation";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
import { ToolCard } from "@/components/tool-card";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError, errorFrom } from "@/lib/api";

type Message = UIMessage<{ chat_id: string }>;

const EXAMPLES = ["Something spicy under ₹300", "Kuch meetha mangwa do", "Two dosas, no peanuts"];

/** The server keeps the chat, so only its id and the new message are sent (D55). The id comes with the first reply. */
const transport = new DefaultChatTransport<Message>({
  api: "/api/chat",
  prepareSendMessagesRequest: ({ messages }) => ({
    body: {
      chat_id: messages.findLast((message) => message.metadata)?.metadata?.chat_id,
      message: textOf(messages.at(-1)!),
    },
  }),
  fetch: async (url, init) => {
    const res = await fetch(url, init).catch(() => undefined);
    if (!res?.ok) throw await errorFrom(res);
    return res;
  },
});

const textOf = (message: Message) => message.parts.filter(isTextUIPart).map((part) => part.text).join("");

export function Conversation() {
  const router = useRouter();
  const end = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const { messages, sendMessage, status, error } = useChat<Message>({
    transport,
    onError: (thrown) => {
      if (thrown instanceof ApiError && thrown.code === "UNAUTHORIZED") router.replace("/login");
    },
  });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    if (messages.length > 0) end.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  function send(message: string) {
    if (busy || !message.trim()) return;
    setText("");
    void sendMessage({ text: message });
  }

  return (
    <>
      <div role="log" aria-label="Chat with Genie" aria-busy={busy} className="flex flex-1 flex-col gap-4">
        {messages.length === 0 && (
          <div className="space-y-3">
            <p>Tell Genie what you want to eat, in English or Hinglish.</p>
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((example) => (
                <Button key={example} variant="outline" onClick={() => send(example)}>
                  {example}
                </Button>
              ))}
            </div>
          </div>
        )}
        {messages.map((message) => (
          <div key={message.id} className="space-y-2">
            <span className="sr-only">{message.role === "user" ? "You:" : "Genie:"}</span>
            {message.role === "user" ? (
              <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-primary px-4 py-2 break-words whitespace-pre-wrap text-primary-foreground">
                {textOf(message)}
              </p>
            ) : (
              message.parts.map((part, index) => {
                if (isToolUIPart(part)) return <ToolCard key={part.toolCallId} name={getToolName(part)} call={part} running={busy} />;
                if (!isTextUIPart(part) || !part.text) return null;
                return (
                  <p key={index} className="max-w-[85%] break-words whitespace-pre-wrap">
                    {part.text}
                  </p>
                );
              })
            )}
          </div>
        ))}
        {busy && (
          <p role="status" className="text-sm text-muted-foreground">
            Genie is working on it…
          </p>
        )}
        <FieldError>{error && (error instanceof TypeError ? "The connection dropped. Send a message to go on." : error.message)}</FieldError>
      </div>
      <form
        className="sticky bottom-0 flex gap-2 bg-background py-4"
        onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
          event.preventDefault();
          send(text);
        }}
      >
        <Input
          aria-label="Message to Genie"
          placeholder="What would you like to eat?"
          autoComplete="off"
          maxLength={2000}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" className="h-11" disabled={busy} focusableWhenDisabled>
          Send
        </Button>
      </form>
      <div ref={end} />
    </>
  );
}
