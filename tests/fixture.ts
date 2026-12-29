import { Kategori } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Peran, Pengguna } from "@/lib/otorisasi";

function pastikanDbUji() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error("Fixture: DATABASE_URL tidak terdefinisi.");
  }
  const dbName = new URL(rawUrl).pathname.replace(/^\//, "").split("?")[0];
  if (!dbName.includes("_uji")) {
    throw new Error(
      `Fixture ditolak: basis data "${dbName}" tidak memuat "_uji"!`,
    );
  }
}

function ambilSandiUji() {
  const sandi = process.env.SANDI_UJI;
  if (!sandi || sandi.length < 8) {
    throw new Error(
      "Fixture: SANDI_UJI belum diatur di .env.test (minimal 8 karakter).",
    );
  }
  return sandi;
}

export async function bersihkanDb() {
  pastikanDbUji();
  await prisma.$transaction([
    prisma.ulasan.deleteMany(),
    prisma.item.deleteMany(),
    prisma.session.deleteMany(),
    prisma.account.deleteMany(),
    prisma.verification.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

let nomorAkun = 0;

export async function buatAkunUji(opsi: {
  slug?: string;
  email?: string;
  nama?: string;
  peran?: Peran;
}): Promise<Pengguna & { email: string; name: string }> {
  pastikanDbUji();
  nomorAkun += 1;
  const slug = opsi.slug ?? `akun-${nomorAkun}`;
  const email = opsi.email ?? `${slug}@uji.local`;
  const name = opsi.nama ?? `Pengguna Uji ${slug}`;
  const peran: Peran = opsi.peran ?? "PENGGUNA";

  const hasil = await auth.api.signUpEmail({
    body: {
      name,
      email,
      password: ambilSandiUji(),
    },
  });

  if (peran !== "PENGGUNA") {
    await prisma.user.update({
      where: { id: hasil.user.id },
      data: { role: peran },
    });
  }

  return {
    id: hasil.user.id,
    peran,
    email,
    name,
  };
}

let nomorItem = 0;

export async function buatItemUji(
  pemilikId: string,
  timpa?: Partial<{
    id: number;
    judul: string;
    kategori: Kategori;
    deskripsi: string;
    tersedia: boolean;
  }>,
) {
  pastikanDbUji();
  nomorItem += 1;
  return prisma.item.create({
    data: {
      ...(timpa?.id !== undefined ? { id: timpa.id } : {}),
      judul: timpa?.judul ?? `Sarana Uji ${nomorItem}`,
      kategori: timpa?.kategori ?? Kategori.Pupuk_Tani,
      deskripsi:
        timpa?.deskripsi ??
        "Deskripsi sarana pertanian sintetis untuk pengujian integrasi DAL.",
      tersedia: timpa?.tersedia ?? true,
      pemilikId,
    },
  });
}
