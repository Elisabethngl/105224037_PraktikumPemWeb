import { afterEach, describe, expect, it, vi } from "vitest";
import { ambilCuaca } from "./cuaca";

vi.mock("server-only", () => ({}));

describe("lib/eksternal/cuaca.ts", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("mengembalikan suhu dan waktu ketika respons Open-Meteo valid", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            current: { time: "2026-12-29T13:00", temperature_2m: 29.5 },
          }),
          { status: 200 },
        ),
      ),
    );
    expect(await ambilCuaca()).toEqual({
      suhuC: 29.5,
      waktu: "2026-12-29T13:00",
    });
  });

  it("mengembalikan null saat status HTTP gagal, format berubah, atau jaringan error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response("err", { status: 503 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ salah: true }), { status: 200 }),
        )
        .mockRejectedValueOnce(new Error("timeout")),
    );

    expect(await ambilCuaca()).toBeNull();
    expect(await ambilCuaca()).toBeNull();
    expect(await ambilCuaca()).toBeNull();
  });
});
