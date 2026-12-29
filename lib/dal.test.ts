import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";
import { ambilSesi, sesiWajib } from "./dal";

vi.mock("server-only", () => ({}));
vi.mock("react", () => ({
  cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      getSession: vi.fn(),
    },
  },
}));

describe("lib/dal.ts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ambilSesi mengembalikan null bila tidak ada sesi", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null);
    expect(await ambilSesi()).toBeNull();
  });

  it("ambilSesi memetakan peran tidak dikenal ke PENGGUNA (least privilege)", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue({
      user: { id: "u-1", role: "SUPERADMIN_PALSU" },
    } as never);
    expect(await ambilSesi()).toEqual({ id: "u-1", peran: "PENGGUNA" });
  });

  it("ambilSesi mempertahankan peran ADMIN yang valid", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue({
      user: { id: "u-admin", role: "ADMIN" },
    } as never);
    expect(await ambilSesi()).toEqual({ id: "u-admin", peran: "ADMIN" });
  });

  it("sesiWajib mengalihkan ke /masuk tanpa sesi dan mengembalikan pengguna saat ada sesi", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValueOnce(null);
    await expect(sesiWajib()).rejects.toThrow("NEXT_REDIRECT:/masuk");

    vi.mocked(auth.api.getSession).mockResolvedValueOnce({
      user: { id: "u-2", role: "PENGGUNA" },
    } as never);
    expect(await sesiWajib()).toEqual({ id: "u-2", peran: "PENGGUNA" });
  });
});
