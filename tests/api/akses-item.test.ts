import { beforeEach, describe, expect, it, vi } from "vitest";
import { ambilSesi } from "@/lib/dal";
import { DELETE } from "@/app/api/v1/item/[id]/route";
import { GET as daftarPengguna } from "@/app/api/v1/pengguna/route";
import type { Pengguna } from "@/lib/otorisasi";
import { A, ADMIN, B, buatDataUji } from "../data-uji";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

const sebagai = (p: Pengguna | null) =>
  vi.mocked(ambilSesi).mockResolvedValue(p);

let id = "";
const hapus = () =>
  DELETE(new Request(`http://localhost/api/v1/item/${id}`, { method: "DELETE" }), {
    params: Promise.resolve({ id }),
  });

beforeEach(async () => {
  id = String((await buatDataUji()).id);
});

describe("DELETE /api/v1/item/{id}", () => {
  it.each<{ nama: string; p: Pengguna | null; status: number }>([
    { nama: "tanpa sesi", p: null, status: 401 },
    { nama: "pengguna lain (IDOR)", p: B, status: 404 },
    { nama: "pemilik", p: A, status: 204 },
    { nama: "admin", p: ADMIN, status: 204 },
  ])("$nama menghasilkan $status", async ({ p, status }) => {
    sebagai(p);
    expect((await hapus()).status).toBe(status);
  });
});

describe("GET /api/v1/pengguna", () => {
  it.each<[Pengguna | null, number]>([
    [null, 401],
    [A, 403],
    [ADMIN, 200],
  ])("sesi %o menghasilkan %i", async (p, status) => {
    sebagai(p);
    expect((await daftarPengguna()).status).toBe(status);
  });
});
