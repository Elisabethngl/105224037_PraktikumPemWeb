import { expect, test } from "@playwright/test";

test.describe("Pengujian akses tidak sah dan kontrol positif", () => {
  test("GET /katalog/tambah tanpa login dialihkan ke /masuk", async ({
    page,
  }) => {
    await page.goto("/katalog/tambah");
    await expect(page).toHaveURL(/\/masuk$/);
    await expect(page.getByRole("button", { name: "Masuk" })).toBeVisible();
  });

  test("POST /api/v1/item tanpa login mengembalikan 401 dan tidak menambah item", async ({
    request,
  }) => {
    const sebelumRes = await request.get("/api/v1/item?batas=50");
    expect(sebelumRes.status()).toBe(200);
    const sebelumBody = (await sebelumRes.json()) as {
      meta: { total: number };
    };

    const judulIlegal = `Item Tanpa Login ${Date.now()}`;
    const res = await request.post("/api/v1/item", {
      data: {
        judul: judulIlegal,
        kategori: "Pupuk Tani",
        deskripsi: "Seharusnya ditolak karena tidak ada sesi login.",
      },
    });
    expect(res.status()).toBe(401);

    const sesudahRes = await request.get("/api/v1/item?batas=50");
    expect(sesudahRes.status()).toBe(200);
    const sesudahBody = (await sesudahRes.json()) as {
      data: Array<{ judul: string }>;
      meta: { total: number };
    };
    expect(sesudahBody.meta.total).toBe(sebelumBody.meta.total);
    expect(sesudahBody.data.map((i) => i.judul)).not.toContain(judulIlegal);
  });

  test("GET /api/v1/pengguna sebagai pengguna1 mengembalikan 403 tanpa membocorkan email", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      storageState: "playwright/.auth/pengguna1.json",
    });
    const res = await ctx.request.get("/api/v1/pengguna");
    expect(res.status()).toBe(403);
    const teks = await res.text();
    expect(teks).not.toContain("@uji.local");
    await ctx.close();
  });

  test("PATCH /api/v1/item/9002 sebagai pengguna1 mengembalikan 404 tanpa membocorkan judul item pengguna2", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      storageState: "playwright/.auth/pengguna1.json",
    });
    const res = await ctx.request.patch("/api/v1/item/9002", {
      data: { judul: "Diubah Ilegal Pengguna1" },
    });
    expect(res.status()).toBe(404);
    const teks = await res.text();
    expect(teks).not.toContain("Benih Padi Uji 9002");
    await ctx.close();
  });

  test("DELETE /api/v1/item/9002 sebagai pengguna1 mengembalikan 404 tanpa membocorkan judul item pengguna2", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      storageState: "playwright/.auth/pengguna1.json",
    });
    const res = await ctx.request.delete("/api/v1/item/9002");
    expect(res.status()).toBe(404);
    const teks = await res.text();
    expect(teks).not.toContain("Benih Padi Uji 9002");
    await ctx.close();
  });

  test("GET /api/v1/pengguna sebagai admin mengembalikan 200 (kontrol positif)", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      storageState: "playwright/.auth/admin.json",
    });
    const res = await ctx.request.get("/api/v1/pengguna");
    expect(res.status()).toBe(200);
    const body = (await res.json()) as {
      data: Array<{ email: string; role: string }>;
    };
    expect(body.data.map((u) => u.email)).toContain("pengguna1@uji.local");
    await ctx.close();
  });
});
