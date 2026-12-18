import { Kategori } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { Pengguna } from "@/lib/otorisasi";

export const A: Pengguna = { id: "uji-a", peran: "PENGGUNA" };
export const B: Pengguna = { id: "uji-b", peran: "PENGGUNA" };
export const ADMIN: Pengguna = { id: "uji-admin", peran: "ADMIN" };

const akun = (p: Pengguna) => ({
  id: p.id,
  name: p.id,
  email: `${p.id}@contoh.test`,
  emailVerified: false,
  role: p.peran,
  createdAt: new Date(),
  updatedAt: new Date(),
});

export async function buatDataUji() {
  if (!process.env.DATABASE_URL?.includes("produk_test")) {
    throw new Error("Uji wajib menggunakan basis data produk_test!");
  }
  await prisma.ulasan.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany({
    where: { email: { endsWith: "@contoh.test" } },
  });
  await prisma.user.createMany({ data: [A, B, ADMIN].map(akun) });
  return prisma.item.create({
    data: {
      judul: "Pupuk Organik Uji Akses",
      kategori: Kategori.Pupuk_Tani,
      deskripsi: "Data uji kepemilikan dan kontrol akses AgroMarket.",
      tersedia: true,
      pemilikId: A.id,
    },
  });
}
