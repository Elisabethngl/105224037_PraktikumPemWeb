import { PrismaPg } from "@prisma/adapter-pg";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { Kategori, PrismaClient } from "../generated/prisma/client";

function pastikanDbUji() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error("seed-uji gagal: DATABASE_URL tidak terdefinisi.");
  }
  const dbName = new URL(rawUrl).pathname.replace(/^\//, "").split("?")[0];
  if (!dbName.includes("_uji")) {
    throw new Error(
      `seed-uji ditolak: basis data "${dbName}" tidak memuat "_uji"!`,
    );
  }
  return rawUrl;
}

const connectionString = pastikanDbUji();
const sandiUji = process.env.SANDI_UJI;
if (!sandiUji || sandiUji.length < 8) {
  throw new Error(
    "seed-uji gagal: SANDI_UJI belum diatur di .env.test (minimal 8 karakter).",
  );
}

// Klien Prisma & Better Auth mandiri agar tidak mengimpor "server-only" dari lib/prisma.ts
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  user: {
    additionalFields: {
      role: {
        type: ["PENGGUNA", "ADMIN"],
        required: false,
        defaultValue: "PENGGUNA",
        input: false,
      },
    },
  },
});

const AKUN_UJI = [
  {
    name: "Pengguna Satu Uji",
    email: "pengguna1@uji.local",
    role: "PENGGUNA" as const,
  },
  {
    name: "Pengguna Dua Uji",
    email: "pengguna2@uji.local",
    role: "PENGGUNA" as const,
  },
  {
    name: "Admin Uji",
    email: "admin@uji.local",
    role: "ADMIN" as const,
  },
];

async function pastikanAkun(akun: (typeof AKUN_UJI)[number]) {
  let user = await prisma.user.findUnique({ where: { email: akun.email } });
  if (!user) {
    const hasil = await auth.api.signUpEmail({
      body: {
        name: akun.name,
        email: akun.email,
        password: sandiUji!,
      },
    });
    user = await prisma.user.findUniqueOrThrow({ where: { id: hasil.user.id } });
  }
  if (user.role !== akun.role) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { role: akun.role },
    });
  }
  return user;
}

async function main() {
  const petaAkun = new Map<string, string>();
  for (const akun of AKUN_UJI) {
    const user = await pastikanAkun(akun);
    petaAkun.set(akun.email, user.id);
  }

  const pengguna1Id = petaAkun.get("pengguna1@uji.local")!;
  const pengguna2Id = petaAkun.get("pengguna2@uji.local")!;

  await prisma.item.upsert({
    where: { id: 9001 },
    update: {
      judul: "Pupuk NPK Uji 9001",
      kategori: Kategori.Pupuk_Tani,
      deskripsi: "Item sintetis milik pengguna1 untuk pengujian E2E Modul 12.",
      tersedia: true,
      pemilikId: pengguna1Id,
    },
    create: {
      id: 9001,
      judul: "Pupuk NPK Uji 9001",
      kategori: Kategori.Pupuk_Tani,
      deskripsi: "Item sintetis milik pengguna1 untuk pengujian E2E Modul 12.",
      tersedia: true,
      pemilikId: pengguna1Id,
    },
  });

  await prisma.item.upsert({
    where: { id: 9002 },
    update: {
      judul: "Benih Padi Uji 9002",
      kategori: Kategori.Benih_Unggul,
      deskripsi: "Item sintetis milik pengguna2 untuk pengujian akses Modul 12.",
      tersedia: true,
      pemilikId: pengguna2Id,
    },
    create: {
      id: 9002,
      judul: "Benih Padi Uji 9002",
      kategori: Kategori.Benih_Unggul,
      deskripsi: "Item sintetis milik pengguna2 untuk pengujian akses Modul 12.",
      tersedia: true,
      pemilikId: pengguna2Id,
    },
  });

  // Majukan sequence agar insert baru tidak bentrok dengan ID 9001/9002
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Item"', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM "Item"), 9002));`,
  );

  const jumlahUser = await prisma.user.count();
  const jumlahItem = await prisma.item.count();
  console.log(`Seed uji selesai: ${jumlahUser} akun, ${jumlahItem} item.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
