/**
 * Skrip Replayable Demonstrasi Deteksi Serangan & Triage Alert — AgroMarket (sec-0.3)
 * Jalankan dengan: npm run security:demo
 *
 * Menggunakan IP dokumentasi RFC 5737 (203.0.113.x, 198.51.100.x, 192.0.2.x)
 * dan akun sintetis (@contoh.test) — TIDAK menggunakan data pribadi nyata.
 */

import { detectAlerts } from "../security/detection-rules.mjs";

const baseMs = Date.parse("2026-12-19T15:00:00.000Z");
const ts = (offsetSec) => new Date(baseMs + offsetSec * 1000).toISOString();

const events = [
  // Aktivitas normal pengguna sah
  {
    ts: ts(0),
    service: "agromarket-app",
    event: "api.read",
    severity: "INFO",
    src_ip: "198.51.100.5",
    actor: "uji-a",
    role: "PENGGUNA",
    method: "GET",
    path: "/api/v1/item",
    status: 200,
    req_id: "req-norm-01",
  },
  // Skenario FALSE POSITIVE (FP-01): pengguna sah salah klik tautan admin 1x lalu berhenti
  {
    ts: ts(5),
    service: "agromarket-app",
    event: "api.forbidden",
    severity: "LOW",
    src_ip: "198.51.100.5",
    actor: "uji-a",
    role: "PENGGUNA",
    method: "GET",
    path: "/api/v1/pengguna",
    status: 403,
    req_id: "req-fp-01",
  },
  // Skenario SERANGAN 1 (TP-01): Brute-force login terhadap akun admin (6x gagal / 18s)
  ...Array.from({ length: 6 }, (_, i) => ({
    ts: ts(10 + i * 3),
    service: "agromarket-app",
    event: "auth.login.failed",
    severity: "MEDIUM",
    src_ip: "203.0.113.45",
    actor: "admin@contoh.test",
    role: "TAMU",
    method: "POST",
    path: "/api/auth/sign-in/email",
    status: 401,
    req_id: `req-bf-0${i + 1}`,
  })),
  // Skenario SERANGAN 2 (TP-02): IDOR probing DELETE item milik pengguna lain (4x 404 / 24s)
  ...[1, 2, 3, 4].map((itemId, i) => ({
    ts: ts(40 + i * 8),
    service: "agromarket-app",
    event: "api.access.denied",
    severity: "MEDIUM",
    src_ip: "198.51.100.12",
    actor: "uji-b",
    role: "PENGGUNA",
    target: `item:${itemId}`,
    method: "DELETE",
    path: `/api/v1/item/${itemId}`,
    status: 404,
    req_id: `req-idor-0${i + 1}`,
  })),
  // Skenario SERANGAN 3 (TP-03): Injeksi role=ADMIN + 3x akses paksa GET /api/v1/pengguna
  {
    ts: ts(90),
    service: "agromarket-app",
    event: "auth.role_injection_attempt",
    severity: "HIGH",
    src_ip: "192.0.2.88",
    actor: "penyusup@contoh.test",
    role: "PENGGUNA",
    method: "POST",
    path: "/api/auth/sign-up/email",
    status: 200,
    req_id: "req-inj-01",
    details: { requested_role: "ADMIN", stored_role: "PENGGUNA" },
  },
  ...[0, 1, 2].map((i) => ({
    ts: ts(95 + i * 5),
    service: "agromarket-app",
    event: "api.forbidden",
    severity: "MEDIUM",
    src_ip: "192.0.2.88",
    actor: "penyusup@contoh.test",
    role: "PENGGUNA",
    method: "GET",
    path: "/api/v1/pengguna",
    status: 403,
    req_id: `req-priv-0${i + 1}`,
  })),
  // Skenario SERANGAN 4 (TP-04): Pemindaian berkas rahasia /.env & /.git/config
  {
    ts: ts(130),
    service: "agromarket-proxy",
    event: "proxy.blocked_path",
    severity: "MEDIUM",
    src_ip: "203.0.113.99",
    actor: "anonymous",
    role: "TAMU",
    method: "GET",
    path: "/.env",
    status: 404,
    req_id: "req-scan-01",
  },
  {
    ts: ts(132),
    service: "agromarket-proxy",
    event: "proxy.blocked_path",
    severity: "MEDIUM",
    src_ip: "203.0.113.99",
    actor: "anonymous",
    role: "TAMU",
    method: "GET",
    path: "/.git/config",
    status: 404,
    req_id: "req-scan-02",
  },
];

const baseline = detectAlerts(events, "baseline");
const tuned = detectAlerts(events, "tuned");

const isFalsePositive = (a) => a.actor === "uji-a" && a.rule_id === "RULE-03";
const stats = (list) => {
  const fp = list.filter(isFalsePositive).length;
  const tp = list.length - fp;
  const precision = list.length ? ((tp / list.length) * 100).toFixed(1) : "0.0";
  return { total: list.length, tp, fp, precision: `${precision}%` };
};

console.log("=== AGROMARKET SECURITY LOGGING & ALERT DETECTION DEMO (sec-0.3) ===");
console.log(`Total Event Log (UTC ISO-8601) : ${events.length}`);
console.log(`Rentang Waktu                  : ${events[0].ts} s/d ${events[events.length - 1].ts}`);

console.log("\n--- [1] BASELINE (SEBELUM PENYETELAN ATURAN) ---");
console.log("Statistik:", JSON.stringify(stats(baseline)));
for (const a of baseline) {
  const cls = isFalsePositive(a) ? "FALSE POSITIVE" : "TRUE POSITIVE ";
  console.log(`  [${cls}] ${a.rule_id} (${a.severity}) | ${a.summary} | req_ids=${a.evidence_req_ids.join(",")}`);
}

console.log("\n--- [2] TUNED (SESUDAH PENYETELAN ATURAN) ---");
console.log("Statistik:", JSON.stringify(stats(tuned)));
for (const a of tuned) {
  const cls = isFalsePositive(a) ? "FALSE POSITIVE" : "TRUE POSITIVE ";
  console.log(`  [${cls}] ${a.rule_id} (${a.severity}) | ${a.summary} | req_ids=${a.evidence_req_ids.join(",")}`);
}
