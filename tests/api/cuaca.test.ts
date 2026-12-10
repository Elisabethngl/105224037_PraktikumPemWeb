import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/eksternal/cuaca", () => ({
  ambilCuaca: vi.fn(),
}));

import { ambilCuaca } from "@/lib/eksternal/cuaca";
import { GET } from "@/app/api/v1/cuaca/route";

describe("Route Handler /api/v1/cuaca", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET mengembalikan 200 dengan Cache-Control no-store dan body sesuai tiruan", async () => {
    const nilaiTiruan = { suhuC: 31.2, waktu: "2026-10-16T15:30" };
    vi.mocked(ambilCuaca).mockResolvedValueOnce(nilaiTiruan);

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(nilaiTiruan);
  });

  it("GET mengembalikan 503 Problem Details saat ambilCuaca mengembalikan null", async () => {
    vi.mocked(ambilCuaca).mockResolvedValueOnce(null);

    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    const body = await res.json();
    expect(body.status).toBe(503);
    expect(body.title).toBe("Service Unavailable");
  });
});
