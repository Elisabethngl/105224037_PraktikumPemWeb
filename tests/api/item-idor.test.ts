import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    item: {
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
  },
}));
vi.mock("@/lib/security/logger", () => ({
  catatKejadian: vi.fn(),
}));

import { Kategori } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { catatKejadian } from "@/lib/security/logger";
import { PATCH } from "@/app/api/v1/item/[id]/route";

describe("PATCH /api/v1/item/[id] — Uji Regresi IDOR & Cakupan Admin (Modul 11)", () => {
  const itemAni = {
    id: 18,
    judul: "Benih Cabai Rawit Ori 212 Ani (Admin)",
    kategori: Kategori.Benih_Unggul,
    deskripsi: "Benih cabai rawit hibrida sintetis milik Ani.",
    tersedia: true,
    gambar: null,
    dibuatPada: new Date("2026-12-22T00:00:00.000Z"),
    pemilikId: "u-ani",
  };

  const buatReq = (body: unknown) =>
    new Request("http://localhost:3000/api/v1/item/18", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  const buatCtx = (id = "18") => ({
    params: Promise.resolve({ id }),
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("tanpa sesi menghasilkan 401 dan tidak memanggil updateMany", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);

    const res = await PATCH(buatReq({ judul: "Ubah Tanpa Sesi" }), buatCtx());

    expect(res.status).toBe(401);
    expect(prisma.item.updateMany).not.toHaveBeenCalled();
  });

  it("pengguna biasa (PENGGUNA Budi) mengubah item milik Ani menghasilkan 404 dengan filter pemilikId", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-budi", peran: "PENGGUNA" });
    vi.mocked(prisma.item.updateMany).mockResolvedValue({ count: 0 });

    const res = await PATCH(buatReq({ judul: "Diubah Budi" }), buatCtx());

    expect(res.status).toBe(404);
    expect(prisma.item.updateMany).toHaveBeenCalledWith({
      where: { id: 18, pemilikId: "u-budi" },
      data: { judul: "Diubah Budi" },
    });
    expect(catatKejadian).toHaveBeenCalledWith("akses_ditolak", {
      userId: "u-budi",
      itemId: 18,
      rute: "PATCH /api/v1/item/[id]",
    });
  });

  it("pengguna dengan peran ADMIN mengubah item milik Ani berhasil (200) tanpa pembatasan pemilikId", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-admin", peran: "ADMIN" });
    vi.mocked(prisma.item.updateMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.item.findUnique).mockResolvedValue(itemAni);

    const res = await PATCH(
      buatReq({ judul: "Benih Cabai Rawit Ori 212 Ani (Admin)" }),
      buatCtx(),
    );

    expect(res.status).toBe(200);
    expect(prisma.item.updateMany).toHaveBeenCalledWith({
      where: { id: 18 },
      data: { judul: "Benih Cabai Rawit Ori 212 Ani (Admin)" },
    });
    const body = await res.json();
    expect(body).not.toHaveProperty("pemilikId");
  });

  it("parameter id tidak valid atau field asing (pemilikId) ditolak dengan 422", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-budi", peran: "PENGGUNA" });

    const resId = await PATCH(buatReq({ tersedia: false }), buatCtx("abc"));
    expect(resId.status).toBe(422);

    const resField = await PATCH(
      buatReq({ judul: "Coba Mass Assignment", pemilikId: "u-ani" }),
      buatCtx("18"),
    );
    expect(resField.status).toBe(422);
    expect(prisma.item.updateMany).not.toHaveBeenCalled();
  });
});
