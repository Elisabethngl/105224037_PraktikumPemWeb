import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath, updateTag } from "next/cache";
import { ambilSesi } from "@/lib/dal";
import { buatItemMilik, hapusItemMilik } from "@/lib/layanan/item";
import { buatItem, hapusItem } from "./actions";

vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));
vi.mock("@/lib/layanan/item", () => ({
  buatItemMilik: vi.fn(),
  hapusItemMilik: vi.fn(),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

function buatFormDataItem(ekstra?: Record<string, string>) {
  const fd = new FormData();
  fd.set("judul", "Pupuk Kompos Uji Unit");
  fd.set("kategori", "Pupuk Tani");
  fd.set("deskripsi", "Pupuk kompos organik sintetis untuk pengujian unit.");
  fd.set("tersedia", "on");
  if (ekstra) {
    for (const [k, v] of Object.entries(ekstra)) {
      fd.set(k, v);
    }
  }
  return fd;
}

describe("Server Action buatItem (app/dasbor/actions.ts)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("tanpa sesi ditolak dan DAL tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);

    const hasil = await buatItem({}, buatFormDataItem());

    expect(hasil).toEqual({ pesan: "Silakan masuk terlebih dahulu." });
    expect(buatItemMilik).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("pemilik diambil dari sesi walaupun formulir mengirim pemilikId lain", async () => {
    const sesiAktif = { id: "u-pengguna-1", peran: "PENGGUNA" as const };
    vi.mocked(ambilSesi).mockResolvedValue(sesiAktif);
    vi.mocked(buatItemMilik).mockResolvedValue({ id: 1 } as never);

    const hasil = await buatItem(
      {},
      buatFormDataItem({ pemilikId: "u-penyerang" }),
    );

    expect(hasil).toEqual({ pesan: "Item tersimpan." });
    expect(buatItemMilik).toHaveBeenCalledWith(sesiAktif, {
      judul: "Pupuk Kompos Uji Unit",
      kategori: "Pupuk Tani",
      deskripsi: "Pupuk kompos organik sintetis untuk pengujian unit.",
      tersedia: true,
    });
    expect(updateTag).toHaveBeenCalledWith("item");
    expect(revalidatePath).toHaveBeenCalledWith("/katalog");
    expect(revalidatePath).toHaveBeenCalledWith("/dasbor");
  });

  it("menolak masukan tidak valid dan tidak memanggil DAL", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-pengguna-1",
      peran: "PENGGUNA",
    });

    const fd = new FormData();
    fd.set("judul", "AB");
    fd.set("kategori", "Pupuk Tani");
    fd.set("deskripsi", "Terlalu pendek");

    const hasil = await buatItem({}, fd);

    expect(hasil).toEqual({ pesan: "Periksa kembali isian formulir." });
    expect(buatItemMilik).not.toHaveBeenCalled();
  });
});

describe("Server Action hapusItem (app/dasbor/actions.ts)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("tanpa sesi ditolak dan DAL tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);
    const fd = new FormData();
    fd.set("id", "9001");

    const hasil = await hapusItem({}, fd);

    expect(hasil).toEqual({ pesan: "Silakan masuk terlebih dahulu." });
    expect(hapusItemMilik).not.toHaveBeenCalled();
  });

  it("menolak ID tidak valid tanpa memanggil DAL", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-pengguna-1",
      peran: "PENGGUNA",
    });
    const fd = new FormData();
    fd.set("id", "bukan-angka");

    const hasil = await hapusItem({}, fd);

    expect(hasil).toEqual({ pesan: "ID item tidak valid." });
    expect(hapusItemMilik).not.toHaveBeenCalled();
  });

  it("mengembalikan pesan tidak ditemukan bila DAL mengembalikan false", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-pengguna-1",
      peran: "PENGGUNA",
    });
    vi.mocked(hapusItemMilik).mockResolvedValue(false);
    const fd = new FormData();
    fd.set("id", "9002");

    const hasil = await hapusItem({}, fd);

    expect(hasil).toEqual({ pesan: "Item tidak ditemukan." });
    expect(hapusItemMilik).toHaveBeenCalledWith(
      { id: "u-pengguna-1", peran: "PENGGUNA" },
      9002,
    );
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("menghapus item milik sendiri dan memanggil revalidasi", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-pengguna-1",
      peran: "PENGGUNA",
    });
    vi.mocked(hapusItemMilik).mockResolvedValue(true);
    const fd = new FormData();
    fd.set("id", "9001");

    const hasil = await hapusItem({}, fd);

    expect(hasil).toEqual({ pesan: "Item dihapus." });
    expect(hapusItemMilik).toHaveBeenCalledWith(
      { id: "u-pengguna-1", peran: "PENGGUNA" },
      9001,
    );
    expect(updateTag).toHaveBeenCalledWith("item");
    expect(revalidatePath).toHaveBeenCalledWith("/katalog");
    expect(revalidatePath).toHaveBeenCalledWith("/dasbor");
  });
});
