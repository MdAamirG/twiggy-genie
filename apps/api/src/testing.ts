// Runs the real API in-process on an in-memory database seeded with the real dataset, with a clock tests can move.
import { Client as ClientV2, StreamableHTTPClientTransport as TransportV2 } from "@modelcontextprotocol/client";
import { Client as ClientV1 } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as TransportV1 } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { openDb, seed } from "@twiggy/db";
import { type LanguageModel, simulateReadableStream, type UIMessageChunk } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { expect } from "vitest";
import { createApp } from "./app.ts";

const MCP_URL = new URL("http://api.test/mcp");

/** What the model answers to one request: text, tool calls, or an error. With `breaks`, it fails after having sent the rest. */
type Step = { breaks?: boolean; text?: string; calls?: [name: string, input: object][]; metadata?: Record<string, { [key: string]: string }>; error?: Error };

/** Stands in for Gemini. It plays back `script`, one step per request, and records what it was sent. */
export function scriptedModel(modelId = "scripted") {
  const script: Step[] = [];
  let ids = 0;
  const model = new MockLanguageModelV4({
    modelId,
    doStream: () => {
      const { text, calls = [], metadata: providerMetadata, error, breaks } = script.shift() ?? { text: "The script is over." };
      if (error) return Promise.reject(error);
      const id = String(++ids);
      return Promise.resolve({
        stream: simulateReadableStream({
          chunkDelayInMs: null,
          initialDelayInMs: null,
          chunks: [
            { type: "stream-start" as const, warnings: [] },
            ...(text
              ? [
                  { type: "text-start" as const, id },
                  ...text.split(/(?<= )/).map((delta) => ({ type: "text-delta" as const, id, delta })),
                  ...(breaks ? [] : [{ type: "text-end" as const, id }]),
                ]
              : []),
            ...calls.map(([toolName, input], n) => ({
              ...{ type: "tool-call" as const, toolCallId: `call-${id}-${n}`, toolName, input: JSON.stringify(input) },
              providerMetadata,
            })),
            breaks ? { type: "error" as const, error: new Error("broke off") } : {
              type: "finish" as const,
              finishReason: { unified: calls.length > 0 ? ("tool-calls" as const) : ("stop" as const), raw: undefined },
              usage: {
                inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
                outputTokens: { total: 1, text: 1, reasoning: undefined },
              },
            },
          ],
        }),
      });
    },
  });
  return { model, script, requests: model.doStreamCalls };
}

/** The parts of a streamed reply, in order. */
export const chunksOf = async (res: Response) =>
  (await res.text())
    .split("\n\n")
    .filter((event) => event.startsWith("data: {"))
    .map((event) => JSON.parse(event.slice("data: ".length)) as UIMessageChunk);

export async function startApi({ enforceOpenHours = false, simSpeed = 1, genieDailyLimit = 40, model = undefined as (() => LanguageModel) | undefined } = {}) {
  const conn = await openDb("memory://");
  await conn.migrate();
  await seed(conn.db);

  const clock = { now: new Date("2026-12-22T12:00:00+05:30") };
  const genie = scriptedModel();
  const app = createApp({ origins: { api: "http://api.test", web: "http://web.test" }, db: conn.db, now: () => clock.now, enforceOpenHours, confirmTtlSeconds: 300, simSpeed, genieDailyLimit, model: model ?? (() => genie.model) });

  const post = (path: string, body: unknown) =>
    app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  /** A browser: `cookie` is what it got from logging in. */
  const send = (method: string, path: string, { cookie, bearer, body }: { cookie?: string; bearer?: string; body?: unknown } = {}) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json", ...(cookie && { cookie }), ...(bearer && { authorization: `Bearer ${bearer}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const evalToken = async (profile: object = {}) => {
    const res = await post("/api/eval/token", {
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
      ...profile,
    });
    return ((await res.json()) as { token: string }).token;
  };

  const transportOptions = (token: string) => ({
    fetch: async (url: string | URL, init?: RequestInit) => app.request(url.toString(), init),
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  });

  /** MCP clients of each generation we promise to support (D32). */
  const connect = {
    "SDK v1 client": async (token: string) => {
      const client = new ClientV1({ name: "test", version: "1" });
      await client.connect(new TransportV1(MCP_URL, transportOptions(token)));
      return client;
    },
    "SDK v2 client": async (token: string) => {
      const client = new ClientV2({ name: "test", version: "1" });
      await client.connect(new TransportV2(MCP_URL, transportOptions(token)));
      return client;
    },
    "SDK v2 client on the 2026-07-28 protocol": async (token: string) => {
      const client = new ClientV2(
        { name: "test", version: "1" },
        { versionNegotiation: { mode: { pin: "2026-07-28" } } },
      );
      await client.connect(new TransportV2(MCP_URL, transportOptions(token)));
      return client;
    },
  };

  /** A new user with one connected client. `succeed` returns a tool's result; `fail` expects an error and returns it. */
  const connectUser = async (profile: object = {}) => {
    const token = await evalToken(profile);
    const client = await connect["SDK v2 client"](token);
    const call = async (name: string, args: object) => {
      const result = await client.callTool({ name, arguments: { ...args } });
      return { ...result, text: (result.content as { text: string }[])[0]!.text };
    };
    return {
      token,
      call,
      succeed: async <T>(name: string, args: object = {}) => {
        const { isError, text, structuredContent } = await call(name, args);
        expect(isError, text).toBeFalsy();
        return structuredContent as T;
      },
      fail: async (name: string, args: object = {}) => {
        const { isError, text } = await call(name, args);
        expect(isError, text).toBe(true);
        return (JSON.parse(text) as { error: { code: string; message: string; details?: Record<string, unknown> } }).error;
      },
    };
  };

  return { app, db: conn.db, clock, genie, post, send, evalToken, connect, connectUser, stop: () => conn.close() };
}
