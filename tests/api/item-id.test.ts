import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

import { revalidateTag } from "next/cache";
import { Kategori } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { DELETE, GET, PATCH } from "@/app/api/v1/item/[id]/route";

describe("Route Handler /api/v1/item/[id]", () => {
  let idSintetis: number;

  const buatCtx = (id: string | number) => ({
    params: Promise.resolve({ id: String(id) }),
  });

  beforeEach(async () => {
    if (!process.env.DATABASE_URL?.includes("produk_test")) {
      throw new Error("Uji wajib menggunakan basis data produk_test!");
    }
    vi.clearAllMocks();
    vi.mocked(ambilSesi).mockResolvedValue({ id: "uji-admin", peran: "ADMIN" });
    await prisma.ulasan.deleteMany();
    await prisma.item.deleteMany();
    const item = await prisma.item.create({
      data: {
        judul: "Insektisida Uji Sintetis",
        kategori: Kategori.Obat_Racun_Hama,
        deskripsi: "Obat pengendali hama sintetis untuk pengujian rute dinamis.",
        tersedia: true,
      },
    });
    idSintetis = item.id;
  });

  it("GET mengembalikan 200 untuk id yang ada", async () => {
    const res = await GET(
      new Request(`http://localhost:3000/api/v1/item/${idSintetis}`),
      buatCtx(idSintetis),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe(idSintetis);
    expect(body.kategori).toBe("Obat Racun & Hama");
    expect(body).not.toHaveProperty("pemilikId");
  });

  it("GET mengembalikan 404 untuk id yang tidak ditemukan", async () => {
    const res = await GET(
      new Request("http://localhost:3000/api/v1/item/999999"),
      buatCtx(999999),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("GET mengembalikan 400 untuk id bukan bilangan bulat positif", async () => {
    const res = await GET(
      new Request("http://localhost:3000/api/v1/item/abc"),
      buatCtx("abc"),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("PATCH valid mengembalikan 200 dan memanggil revalidateTag", async () => {
    const res = await PATCH(
      new Request(`http://localhost:3000/api/v1/item/${idSintetis}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tersedia: false }),
      }),
      buatCtx(idSintetis),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.tersedia).toBe(false);
    expect(revalidateTag).toHaveBeenCalledWith("item", "max");
  });

  it("PATCH dengan payload kosong mengembalikan 422 tanpa revalidateTag", async () => {
    const res = await PATCH(
      new Request(`http://localhost:3000/api/v1/item/${idSintetis}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      buatCtx(idSintetis),
    );
    expect(res.status).toBe(422);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("PATCH gagal (judul duplikat) mengembalikan 409 Problem Details", async () => {
    await prisma.item.create({
      data: {
        judul: "Fungisida Lain Sintetis",
        kategori: Kategori.Obat_Racun_Hama,
        deskripsi: "Item pembanding untuk menguji konflik judul unik pada PATCH.",
        tersedia: true,
      },
    });

    const res = await PATCH(
      new Request(`http://localhost:3000/api/v1/item/${idSintetis}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ judul: "Fungisida Lain Sintetis" }),
      }),
      buatCtx(idSintetis),
    );
    expect(res.status).toBe(409);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("DELETE mengembalikan 204, memanggil revalidateTag, lalu GET mengembalikan 404", async () => {
    const resDel = await DELETE(
      new Request(`http://localhost:3000/api/v1/item/${idSintetis}`, {
        method: "DELETE",
      }),
      buatCtx(idSintetis),
    );
    expect(resDel.status).toBe(204);
    expect(revalidateTag).toHaveBeenCalledWith("item", "max");

    const resGet = await GET(
      new Request(`http://localhost:3000/api/v1/item/${idSintetis}`),
      buatCtx(idSintetis),
    );
    expect(resGet.status).toBe(404);
  });

  it("DELETE untuk id tidak ditemukan mengembalikan 404 tanpa revalidateTag", async () => {
    const res = await DELETE(
      new Request("http://localhost:3000/api/v1/item/999999", {
        method: "DELETE",
      }),
      buatCtx(999999),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("DELETE item yang masih memiliki ulasan mengembalikan 409 Conflict", async () => {
    await prisma.ulasan.create({
      data: {
        nama: "Petani Penguji",
        nilai: 5,
        komentar: "Sangat efektif untuk mengendalikan hama wereng.",
        itemId: idSintetis,
      },
    });

    const res = await DELETE(
      new Request(`http://localhost:3000/api/v1/item/${idSintetis}`, {
        method: "DELETE",
      }),
      buatCtx(idSintetis),
    );
    expect(res.status).toBe(409);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
