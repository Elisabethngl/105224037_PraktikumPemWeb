import { existsSync } from "node:fs";
import path from "node:path";

const envTestPath = path.resolve(process.cwd(), ".env.test");
if (!existsSync(envTestPath)) {
  console.error("Penjaga DB uji gagal: berkas .env.test tidak ditemukan.");
  process.exit(1);
}

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl) {
  console.error("Penjaga DB uji gagal: DATABASE_URL tidak terdefinisi.");
  process.exit(1);
}

let dbName = "";
try {
  const parsed = new URL(rawUrl);
  dbName = parsed.pathname.replace(/^\//, "").split("?")[0];
} catch {
  console.error("Penjaga DB uji gagal: format DATABASE_URL tidak valid.");
  process.exit(1);
}

if (!dbName.includes("_uji")) {
  console.error(
    `Penjaga DB uji gagal: nama basis data ("${dbName}") tidak memuat "_uji". Operasi dibatalkan.`,
  );
  process.exit(1);
}

console.log(`Penjaga DB uji lolos: basis data "${dbName}" terverifikasi mengandung "_uji".`);
