import { expect, test as setup } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const authDir = path.resolve(process.cwd(), "playwright/.auth");
fs.mkdirSync(authDir, { recursive: true });

const sandi = process.env.SANDI_UJI;
if (!sandi) {
  throw new Error("SANDI_UJI belum diatur di .env.test.");
}

const AKUN = [
  { nama: "pengguna1", email: "pengguna1@uji.local" },
  { nama: "pengguna2", email: "pengguna2@uji.local" },
  { nama: "admin", email: "admin@uji.local" },
] as const;

for (const akun of AKUN) {
  setup(`autentikasi sebagai ${akun.nama}`, async ({ page }) => {
    await page.goto("/masuk");
    await page.getByLabel("Email").fill(akun.email);
    await page.getByLabel("Kata sandi").fill(sandi);
    await page.getByRole("button", { name: "Masuk" }).click();

    await expect(page).toHaveURL(/\/dasbor$/);
    await expect(
      page.getByRole("heading", { name: "Item Saya" }),
    ).toBeVisible();

    await page
      .context()
      .storageState({ path: path.join(authDir, `${akun.nama}.json`) });
  });
}
