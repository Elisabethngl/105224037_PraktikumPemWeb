import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ambilSesi } from "@/lib/dal";
import { hapusItem, tambahItem, ubahItem } from "./actions";

vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    item: {
      create: vi.fn(),
      updateMany: vi.fn(),
      findFirst: vi.fn(),
      deleteMany: vi.fn(),
    },
    ulasan: {
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

function buatFd(timpa?: Record<string, string>) {
  const fd = new FormData();
  fd.set("judul", "Benih Jagung Hibrida");
  fd.set("kategori", "Benih Unggul");
  fd.set("deskripsi", "Benih unggul tahan penyakit untuk lahan kering.");
  fd.set("tersedia", "on");
  if (timpa) {
    for (const [k, v] of Object.entries(timpa)) fd.set(k, v);
  }
  return fd;
}

describe("app/katalog/actions.ts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("tambahItem menolak tanpa sesi dan tidak memanggil prisma.item.create", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);
    const res = await tambahItem({}, buatFd());
    expect(res).toEqual({ pesan: "Silakan masuk terlebih dahulu." });
    expect(prisma.item.create).not.toHaveBeenCalled();
  });

  it("tambahItem mengembalikan galat validasi bila judul terlalu pendek", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    const res = await tambahItem({}, buatFd({ judul: "AB" }));
    expect(res.pesan).toBe("Periksa kembali isian formulir.");
    expect(res.galat?.judul).toEqual(["Judul minimal 3 karakter"]);
    expect(prisma.item.create).not.toHaveBeenCalled();
  });

  it("tambahItem memakai pemilikId dari sesi dan redirect ke detail item", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    vi.mocked(prisma.item.create).mockResolvedValue({ id: 42 } as never);

    await expect(
      tambahItem({}, buatFd({ pemilikId: "u-penyerang" })),
    ).rejects.toThrow("NEXT_REDIRECT:/katalog/42");

    expect(prisma.item.create).toHaveBeenCalledWith({
      data: {
        judul: "Benih Jagung Hibrida",
        kategori: "Benih_Unggul",
        deskripsi: "Benih unggul tahan penyakit untuk lahan kering.",
        tersedia: true,
        pemilikId: "u-1",
      },
    });
    expect(revalidateTag).toHaveBeenCalledWith("item", "max");
    expect(revalidatePath).toHaveBeenCalledWith("/katalog");
    expect(revalidatePath).toHaveBeenCalledWith("/dasbor");
  });

  it("tambahItem menangani galat duplikat P2002 dengan pesan ramah", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    vi.mocked(prisma.item.create).mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("dup", {
        code: "P2002",
        clientVersion: "7.10.1",
      }),
    );

    const res = await tambahItem({}, buatFd());
    expect(res.pesan).toBe("Judul produk sudah digunakan.");
    expect(res.galat?.judul).toEqual(["Judul item sudah terdaftar"]);
  });

  it("tambahItem menangani galat tak terduga dengan pesan umum", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    vi.mocked(prisma.item.create).mockRejectedValue(new Error("db down"));

    const res = await tambahItem({}, buatFd());
    expect(res.pesan).toBe("Item gagal disimpan. Coba lagi.");
  });

  it("ubahItem menolak tanpa sesi, ID tidak valid, dan input tidak valid", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);
    expect(await ubahItem(1, {}, buatFd())).toEqual({
      pesan: "Silakan masuk terlebih dahulu.",
    });

    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    expect(await ubahItem(-5, {}, buatFd())).toEqual({
      pesan: "ID item tidak valid.",
    });

    const galatForm = await ubahItem(1, {}, buatFd({ judul: "A" }));
    expect(galatForm.pesan).toBe("Periksa kembali isian formulir.");
  });

  it("ubahItem memfilter pemilikId untuk PENGGUNA dan mengembalikan pesan sesuai count", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    vi.mocked(prisma.item.updateMany).mockResolvedValue({ count: 0 });
    expect(await ubahItem(99, {}, buatFd())).toEqual({
      pesan: "Item tidak ditemukan atau bukan milik Anda.",
    });
    expect(prisma.item.updateMany).toHaveBeenCalledWith({
      where: { id: 99, pemilikId: "u-1" },
      data: {
        judul: "Benih Jagung Hibrida",
        kategori: "Benih_Unggul",
        deskripsi: "Benih unggul tahan penyakit untuk lahan kering.",
        tersedia: true,
      },
    });

    vi.mocked(prisma.item.updateMany).mockResolvedValue({ count: 1 });
    expect(await ubahItem(99, {}, buatFd())).toEqual({
      pesan: "Perubahan disimpan.",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/katalog/99");
  });

  it("ubahItem menangani P2002 dan galat tak terduga", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    vi.mocked(prisma.item.updateMany).mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("dup", {
        code: "P2002",
        clientVersion: "7.10.1",
      }),
    );
    expect((await ubahItem(1, {}, buatFd())).pesan).toBe(
      "Judul sudah digunakan item lain.",
    );

    vi.mocked(prisma.item.updateMany).mockRejectedValueOnce(new Error("boom"));
    expect((await ubahItem(1, {}, buatFd())).pesan).toBe(
      "Perubahan gagal disimpan.",
    );
  });

  it("hapusItem redirect ke /masuk tanpa sesi, /katalog bila ID tidak valid atau bukan milik", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);
    await expect(hapusItem(1)).rejects.toThrow("NEXT_REDIRECT:/masuk");

    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    await expect(hapusItem(0)).rejects.toThrow("NEXT_REDIRECT:/katalog");

    vi.mocked(prisma.item.findFirst).mockResolvedValue(null);
    await expect(hapusItem(9002)).rejects.toThrow("NEXT_REDIRECT:/katalog");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("hapusItem menghapus ulasan dan item dalam transaksi untuk pemilik sah", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({ id: "u-1", peran: "PENGGUNA" });
    vi.mocked(prisma.item.findFirst).mockResolvedValue({ id: 9001 } as never);
    vi.mocked(prisma.$transaction).mockResolvedValue([] as never);

    await expect(hapusItem(9001)).rejects.toThrow("NEXT_REDIRECT:/katalog");
    expect(prisma.item.findFirst).toHaveBeenCalledWith({
      where: { id: 9001, pemilikId: "u-1" },
      select: { id: true },
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledWith("/katalog");
  });
});
