import { describe, expect, it } from "vitest";
import { skemaItemBaru } from "@/lib/skema";
import { bacaId, bacaJson, galatValidasi, problem } from "./problem";

describe("lib/api/problem.ts", () => {
  it("problem membentuk respons application/problem+json sesuai RFC 9457", async () => {
    const res = problem(403, "Forbidden", { detail: "Akses ditolak." });
    expect(res.status).toBe(403);
    expect(res.headers.get("Content-Type")).toContain("application/problem+json");
    expect(await res.json()).toEqual({
      type: "about:blank",
      title: "Forbidden",
      status: 403,
      detail: "Akses ditolak.",
    });
  });

  it("galatValidasi mengembalikan 422 dengan daftar fieldErrors", async () => {
    const hasil = skemaItemBaru.safeParse({ judul: "A" });
    expect(hasil.success).toBe(false);
    if (!hasil.success) {
      const res = galatValidasi(hasil.error);
      expect(res.status).toBe(422);
      const body = (await res.json()) as { errors: Record<string, string[]> };
      expect(body.errors.judul).toEqual(["Judul minimal 3 karakter"]);
    }
  });

  it("bacaJson menangani JSON sah dan tidak sah", async () => {
    const sah = await bacaJson(
      new Request("http://localhost/x", {
        method: "POST",
        body: JSON.stringify({ a: 1 }),
      }),
    );
    expect(sah).toEqual({ ok: true, data: { a: 1 } });

    const rusak = await bacaJson(
      new Request("http://localhost/x", { method: "POST", body: "{bukan json" }),
    );
    expect(rusak.ok).toBe(false);
    if (!rusak.ok) {
      expect(rusak.res.status).toBe(400);
    }
  });

  it("bacaId memvalidasi bilangan bulat positif", async () => {
    expect(await bacaId(Promise.resolve({ id: "42" }))).toBe(42);
    expect(await bacaId(Promise.resolve({ id: "-1" }))).toBeNull();
    expect(await bacaId(Promise.resolve({ id: "abc" }))).toBeNull();
  });
});
