import { expect, test } from "@playwright/test";

test.use({ storageState: "playwright/.auth/pengguna1.json" });

test("pengguna dapat menambah item lewat formulir dan item tampil di katalog", async ({
  page,
}) => {
  const judulUnik = `Pupuk Hayati E2E ${Date.now()}`;

  await page.goto("/katalog/tambah");
  await expect(
    page.getByRole("heading", { name: "Tambah Item Katalog" }),
  ).toBeVisible();

  await page.getByLabel("Nama Sarana Pertanian / Produk").fill(judulUnik);
  await page.getByLabel("Kategori").selectOption("Pupuk Tani");
  await page
    .getByLabel("Deskripsi Produk & SOP Dosis")
    .fill("Pupuk hayati organik sintetis hasil pengujian otomatis Playwright.");
  await page.getByRole("button", { name: "Simpan" }).click();

  await expect(page.getByRole("status")).toHaveText("Item tersimpan.");

  await page.goto("/katalog");
  await expect(page.getByRole("heading", { name: judulUnik })).toBeVisible();
});
