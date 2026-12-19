import { z } from "zod";
import { bacaJson, galatValidasi, problem } from "@/lib/api/problem";
import { verifyCertificate } from "@/lib/kripto/asimetris";

const skemaVerifikasiSertifikat = z.object({
  publicKeyPem: z.string().min(40, "Public key PEM wajib diisi."),
  sertifikat: z.object({
    kid: z.string().min(2),
    algorithm: z.literal("Ed25519"),
    signatureBase64: z.string().min(20),
    payload: z.object({
      productId: z.string().min(1),
      namaProduk: z.string().min(2),
      nomorIzinKementan: z.string().min(5),
      penerbit: z.string().min(2),
      dosisAman: z.string().min(3),
      diterbitkanPada: z.string().min(10),
    }),
  }),
});

/**
 * POST /api/v1/sertifikat/verifikasi
 * Endpoint publik verifikasi tanda tangan digital Ed25519 Sertifikat Izin Edar Kementan.
 * Hanya membutuhkan kunci publik (tanpa pernah menerima atau menyimpan kunci privat).
 */
export async function POST(request: Request) {
  const body = await bacaJson(request);
  if (!body.ok) return body.res;

  const parsed = skemaVerifikasiSertifikat.safeParse(body.data);
  if (!parsed.success) return galatValidasi(parsed.error);

  const valid = verifyCertificate(
    parsed.data.sertifikat,
    parsed.data.publicKeyPem,
  );

  if (!valid) {
    return problem(422, "Unprocessable Content", {
      detail:
        "Tanda tangan digital Ed25519 tidak sah atau isi sertifikat telah dimodifikasi.",
      valid: false,
      kid: parsed.data.sertifikat.kid,
    });
  }

  return Response.json({
    valid: true,
    algorithm: "Ed25519",
    kid: parsed.data.sertifikat.kid,
    nomorIzinKementan: parsed.data.sertifikat.payload.nomorIzinKementan,
    pesan: "Sertifikat izin edar produk asli dan terverifikasi.",
  });
}
