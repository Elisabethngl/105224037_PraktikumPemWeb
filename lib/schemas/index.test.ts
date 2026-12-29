import { describe, expect, it } from "vitest";
import { authSchema, orderSchema, productSchema } from "./index";

describe("lib/schemas (re-export & orderSchema)", () => {
  it("orderSchema memvalidasi pesanan sah dan menolak nomor telepon tidak valid", () => {
    const sah = orderSchema.safeParse({
      fullName: "Petani Sintetis",
      email: "petani@uji.local",
      phone: "081234567890",
      address: "Jl. Sawah Uji No. 12, Desa Sintetis",
      productId: "1",
      quantity: "5",
      paymentMethod: "E-Wallet (QRIS)",
      agreedSOP: true,
    });
    expect(sah.success).toBe(true);

    const gagal = orderSchema.safeParse({
      fullName: "A",
      email: "bukan-email",
      phone: "123",
      address: "pendek",
      productId: 0,
      quantity: 0,
      paymentMethod: "Hutang",
      agreedSOP: false,
    });
    expect(gagal.success).toBe(false);
    expect(authSchema).toBeDefined();
    expect(productSchema).toBeDefined();
  });
});
