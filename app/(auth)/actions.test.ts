import { beforeEach, describe, expect, it, vi } from "vitest";
import { APIError } from "better-auth/api";
import { auth } from "@/lib/auth";
import { daftar, keluar, masuk } from "./actions";

vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      signUpEmail: vi.fn(),
      signInEmail: vi.fn(),
      signOut: vi.fn(),
    },
  },
}));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

describe("app/(auth)/actions.ts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("daftar menolak data tidak valid tanpa memanggil Better Auth", async () => {
    const fd = new FormData();
    fd.set("name", "A");
    fd.set("email", "bukan-email");
    fd.set("password", "123");

    const res = await daftar({}, fd);
    expect(res.pesan).toBe("Nama minimal 2 karakter");
    expect(auth.api.signUpEmail).not.toHaveBeenCalled();
  });

  it("daftar berhasil memanggil signUpEmail tanpa role lalu redirect /dasbor", async () => {
    vi.mocked(auth.api.signUpEmail).mockResolvedValue({} as never);
    const fd = new FormData();
    fd.set("name", "Pengguna Baru");
    fd.set("email", "baru@uji.local");
    fd.set("password", "Rahasia123!");
    fd.set("role", "ADMIN");

    await expect(daftar({}, fd)).rejects.toThrow("NEXT_REDIRECT:/dasbor");
    expect(auth.api.signUpEmail).toHaveBeenCalledWith({
      body: {
        name: "Pengguna Baru",
        email: "baru@uji.local",
        password: "Rahasia123!",
      },
    });
  });

  it("daftar menangani APIError dengan pesan netral", async () => {
    vi.mocked(auth.api.signUpEmail).mockRejectedValue(
      new APIError("UNPROCESSABLE_ENTITY", { message: "dup" }),
    );
    const fd = new FormData();
    fd.set("name", "Pengguna Baru");
    fd.set("email", "ada@uji.local");
    fd.set("password", "Rahasia123!");

    expect(await daftar({}, fd)).toEqual({
      pesan: "Pendaftaran gagal. Gunakan email lain.",
    });
  });

  it("masuk mengembalikan pesan netral saat validasi gagal atau kredensial salah", async () => {
    const fdInvalid = new FormData();
    fdInvalid.set("email", "salah");
    fdInvalid.set("password", "123");
    expect(await masuk({}, fdInvalid)).toEqual({
      pesan: "Email atau kata sandi salah.",
    });

    vi.mocked(auth.api.signInEmail).mockRejectedValue(
      new APIError("UNAUTHORIZED", { message: "wrong" }),
    );
    const fdValid = new FormData();
    fdValid.set("email", "user@uji.local");
    fdValid.set("password", "Salah1234!");
    expect(await masuk({}, fdValid)).toEqual({
      pesan: "Email atau kata sandi salah.",
    });
  });

  it("masuk berhasil redirect /dasbor dan keluar redirect /masuk", async () => {
    vi.mocked(auth.api.signInEmail).mockResolvedValue({} as never);
    const fd = new FormData();
    fd.set("email", "user@uji.local");
    fd.set("password", "Benar1234!");
    await expect(masuk({}, fd)).rejects.toThrow("NEXT_REDIRECT:/dasbor");

    vi.mocked(auth.api.signOut).mockResolvedValue({} as never);
    await expect(keluar()).rejects.toThrow("NEXT_REDIRECT:/masuk");
    expect(auth.api.signOut).toHaveBeenCalledTimes(1);
  });
});
