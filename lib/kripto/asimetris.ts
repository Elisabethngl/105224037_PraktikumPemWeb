import crypto from "node:crypto";

/**
 * Modul Kriptografi Kunci Publik (Asimetris) — AgroMarket (v0.3)
 * Standar: Ed25519 (RFC 8032) via pustaka resmi node:crypto
 *
 * Alur Utama Produk:
 * Penandatanganan dan verifikasi digital Sertifikat Izin Edar Kementan RI
 * untuk produk pupuk & pestisida pada katalog AgroMarket.
 * - Distributor/Verifier resmi memegang Private Key (di luar repositori).
 * - Marketplace/Petani memverifikasi memakai Public Key saja (non-repudiation).
 */

export type Ed25519KeyPair = {
  kid: string;
  publicKeyPem: string;
  privateKeyPem: string;
  algorithm: "Ed25519";
  createdAt: string;
};

export type SertifikatProduk = {
  productId: string;
  namaProduk: string;
  nomorIzinKementan: string;
  penerbit: string;
  dosisAman: string;
  diterbitkanPada: string;
};

export type SertifikatTertanda = {
  kid: string;
  algorithm: "Ed25519";
  payload: SertifikatProduk;
  signatureBase64: string;
};

/**
 * Kanonisasi JSON deterministik dengan pengurutan kunci objek alfabetis
 * agar tanda tangan tidak berubah akibat perbedaan urutan properti JSON.
 */
export function canonicalizeCertificate(payload: SertifikatProduk): string {
  const ordered = {
    diterbitkanPada: payload.diterbitkanPada,
    dosisAman: payload.dosisAman,
    namaProduk: payload.namaProduk,
    nomorIzinKementan: payload.nomorIzinKementan,
    penerbit: payload.penerbit,
    productId: payload.productId,
  };
  return JSON.stringify(ordered);
}

/**
 * Membangkitkan pasangan kunci asimetris Ed25519 baru (RFC 8032).
 * Private key wajib disimpan di luar repositori (env/secret manager).
 */
export function generateEd25519KeyPair(kid: string): Ed25519KeyPair {
  if (!kid || kid.trim().length < 2) {
    throw new Error("Key ID (kid) wajib diisi minimal 2 karakter.");
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  return {
    kid: kid.trim(),
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
    algorithm: "Ed25519",
    createdAt: new Date().toISOString(),
  };
}

/**
 * Menandatangani sertifikat izin edar produk menggunakan private key Ed25519.
 */
export function signCertificate(
  payload: SertifikatProduk,
  privateKeyPem: string,
  kid: string,
): SertifikatTertanda {
  if (!privateKeyPem || !privateKeyPem.includes("BEGIN PRIVATE KEY")) {
    throw new Error("Private key Ed25519 tidak valid (PKCS#8 PEM wajib).");
  }
  const canonical = canonicalizeCertificate(payload);
  const signature = crypto.sign(
    null,
    Buffer.from(canonical, "utf8"),
    privateKeyPem,
  );
  return {
    kid,
    algorithm: "Ed25519",
    payload,
    signatureBase64: signature.toString("base64"),
  };
}

/**
 * Memverifikasi tanda tangan digital sertifikat menggunakan public key Ed25519.
 * Bersifat gagal tertutup (fail-closed): seluruh kesalahan format, signature,
 * atau kunci publik dikembalikan sebagai `false` tanpa membocorkan detail internal.
 */
export function verifyCertificate(
  signed: SertifikatTertanda,
  publicKeyPem: string,
): boolean {
  if (
    !signed ||
    signed.algorithm !== "Ed25519" ||
    !signed.payload ||
    typeof signed.signatureBase64 !== "string" ||
    signed.signatureBase64.trim() === "" ||
    !publicKeyPem ||
    !publicKeyPem.includes("BEGIN PUBLIC KEY")
  ) {
    return false;
  }

  try {
    const signatureBuf = Buffer.from(signed.signatureBase64, "base64");
    if (signatureBuf.length !== 64) {
      // Tanda tangan Ed25519 selalu tepat 64 byte (512-bit)
      return false;
    }
    const canonical = canonicalizeCertificate(signed.payload);
    return crypto.verify(
      null,
      Buffer.from(canonical, "utf8"),
      publicKeyPem,
      signatureBuf,
    );
  } catch {
    return false;
  }
}
