import { afterAll, vi } from "vitest";

vi.mock("server-only", () => ({}));

function pastikanDbUji() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error("Penjaga integrasi: DATABASE_URL tidak terdefinisi.");
  }
  let dbName = "";
  try {
    dbName = new URL(rawUrl).pathname.replace(/^\//, "").split("?")[0];
  } catch {
    throw new Error("Penjaga integrasi: format DATABASE_URL tidak valid.");
  }
  if (!dbName.includes("_uji")) {
    throw new Error(
      `Penjaga integrasi: basis data "${dbName}" tidak memuat "_uji". Pengujian dibatalkan!`,
    );
  }
}

pastikanDbUji();

afterAll(async () => {
  const { prisma } = await import("@/lib/prisma");
  await prisma.$disconnect();
});
