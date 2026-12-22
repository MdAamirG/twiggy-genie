import { afterAll, expect, test } from "vitest";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

test("GET /health answers ok", async () => {
  const res = await api.app.request("/health");

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ status: "ok" });
});

test("GET / says what this is, where things are and how to get a test token that works", async () => {
  const res = await api.app.request("/");
  const about = (await res.json()) as {
    name: string;
    links: { health: string; mcp: string; web: string };
    test_token: { method: string; path: string; body: object };
  };

  expect(res.status).toBe(200);
  expect(about.name).toBe("Twiggy API");
  expect(about.links.web).toBe("https://twiggy-genie-web-beta.vercel.app");
  expect((await api.app.request(about.links.health)).status).toBe(200);
  expect((await api.app.request(about.links.mcp)).status).toBe(401);

  const { method, path, body } = about.test_token;
  const token = await api.app.request(path, { method, body: JSON.stringify(body) });
  expect(await token.json()).toEqual({ token: expect.any(String) as string });
});
