import { afterAll, expect, test } from "vitest";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

test("GET /health answers ok", async () => {
  const res = await api.app.request("/health");

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ status: "ok" });
});
