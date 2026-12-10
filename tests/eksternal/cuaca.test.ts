import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ambilCuaca } from "@/lib/eksternal/cuaca";

function stubFetch(fn: typeof fetch) {
  const mockFetch = vi.fn(fn);
  vi.stubGlobal("fetch", mockFetch);
  return mockFetch;
}

describe("Layanan eksternal ambilCuaca", () => {
  it("(a) respons valid mengembalikan { suhuC, waktu } dan URL berisi current=temperature_2m", async () => {
    const mockFetch = stubFetch(async () =>
      new Response(
        JSON.stringify({
          current: { time: "2026-10-16T15:30", temperature_2m: 31.2 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const hasil = await ambilCuaca();
    expect(hasil).toEqual({ suhuC: 31.2, waktu: "2026-10-16T15:30" });
    expect(mockFetch).toHaveBeenCalledOnce();
    const dipanggilUrl = String(mockFetch.mock.calls[0]?.[0]);
    expect(dipanggilUrl).toContain("current=temperature_2m");
  });

  it("(b) status 503 mengembalikan null", async () => {
    stubFetch(async () => new Response("Service Unavailable", { status: 503 }));
    const hasil = await ambilCuaca();
    expect(hasil).toBeNull();
  });

  it("(c) format respons berubah mengembalikan null", async () => {
    stubFetch(async () =>
      new Response(JSON.stringify({ current: { temp: "panas" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const hasil = await ambilCuaca();
    expect(hasil).toBeNull();
  });

  it("(d) fetch melempar TimeoutError mengembalikan null", async () => {
    stubFetch(async () => {
      throw new DOMException("habis", "TimeoutError");
    });
    const hasil = await ambilCuaca();
    expect(hasil).toBeNull();
  });
});
