import { beforeEach, describe, expect, it, vi } from "vitest";
import { ambilSesi } from "@/lib/dal";
import { POST } from "@/app/api/v1/item/route";
import { DELETE, PATCH } from "@/app/api/v1/item/[id]/route";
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

const ubah = () =>
  PATCH(
    new Request(`http://localhost/api/v1/item/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tersedia: false }),
    }),
    { params: Promise.resolve({ id }) },
  );

const periksaTidakBocor = async (res: Response) => {
  expect(res.headers.get("content-type")).toContain("application/problem+json");
  const teks = await res.text();
  expect(teks).not.toContain("password");
  expect(teks).not.toContain("pemilikId");
  expect(teks).not.toContain("stack");
};

beforeEach(async () => {
  id = String((await buatDataUji()).id);
});

describe("POST /api/v1/item (kontrol sesi)", () => {
  it("tanpa sesi menghasilkan 401 tanpa membocorkan informasi sensitif", async () => {
    sebagai(null);
    const res = await POST(
      new Request("http://localhost/api/v1/item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          judul: "Pupuk Uji Tanpa Sesi",
          kategori: "Pupuk Tani",
          deskripsi: "Harus ditolak karena pemanggil tidak memiliki sesi.",
        }),
      }),
    );
    expect(res.status).toBe(401);
    await periksaTidakBocor(res);
  });
});

describe("PATCH /api/v1/item/{id} (kontrol akses dan IDOR)", () => {
  it.each<{ nama: string; p: Pengguna | null; status: number }>([
    { nama: "tanpa sesi", p: null, status: 401 },
    { nama: "pengguna lain (IDOR)", p: B, status: 404 },
    { nama: "pemilik", p: A, status: 200 },
    { nama: "admin", p: ADMIN, status: 200 },
  ])("$nama menghasilkan $status", async ({ p, status }) => {
    sebagai(p);
    const res = await ubah();
    expect(res.status).toBe(status);
    if (status >= 400) {
      await periksaTidakBocor(res);
    }
  });
});

describe("DELETE /api/v1/item/{id}", () => {
  it.each<{ nama: string; p: Pengguna | null; status: number }>([
    { nama: "tanpa sesi", p: null, status: 401 },
    { nama: "pengguna lain (IDOR)", p: B, status: 404 },
    { nama: "pemilik", p: A, status: 204 },
    { nama: "admin", p: ADMIN, status: 204 },
  ])("$nama menghasilkan $status", async ({ p, status }) => {
    sebagai(p);
    const res = await hapus();
    expect(res.status).toBe(status);
    if (status >= 400) {
      await periksaTidakBocor(res);
    }
  });
});

describe("GET /api/v1/pengguna", () => {
  it.each<[Pengguna | null, number]>([
    [null, 401],
    [A, 403],
    [ADMIN, 200],
  ])("sesi %o menghasilkan %i", async (p, status) => {
    sebagai(p);
    const res = await daftarPengguna();
    expect(res.status).toBe(status);
    if (status >= 400) {
      await periksaTidakBocor(res);
    }
  });
});
