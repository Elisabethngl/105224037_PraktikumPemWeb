import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { serialisasiItem } from "@/lib/api/item-mapper";

/**
 * Mengambil daftar seluruh item katalog publik dengan Cache Components
 * (profil "hours" dan tag "item").
 */
export async function daftarItemPublik() {
  "use cache";
  cacheLife("hours");
  cacheTag("item");

  const baris = await prisma.item.findMany({
    orderBy: { id: "asc" },
  });

  return {
    items: baris.map(serialisasiItem),
    diambilPada: new Date().toISOString(),
  };
}
