/**
 * Mesin Deteksi Keamanan Berbasis Log Terpusat (JSON Lines, UTC ISO-8601)
 * AgroMarket — Tugas 3 Keamanan Siber (sec-0.3, Bagian B)
 *
 * Mendukung mode:
 * - "baseline": aturan awal sebelum penyetelan (memicu 1 false positive RULE-03)
 * - "tuned"   : aturan setelah penyetelan ambang batas (0 false positive)
 */

function parseMs(ts) {
  return Date.parse(ts);
}

function groupByWindow(events, keyFn, windowSec) {
  const buckets = new Map();
  for (const ev of events) {
    const key = keyFn(ev);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(ev);
  }
  const matches = [];
  for (const [key, list] of buckets.entries()) {
    list.sort((a, b) => parseMs(a.ts) - parseMs(b.ts));
    let start = 0;
    for (let end = 0; end < list.length; end++) {
      while (parseMs(list[end].ts) - parseMs(list[start].ts) > windowSec * 1000) {
        start++;
      }
      matches.push({ key, slice: list.slice(start, end + 1) });
    }
  }
  return matches;
}

export function detectAlerts(events, mode = "tuned") {
  const alerts = [];
  const emitted = new Set();

  const pushAlert = (ruleId, dedupeKey, alert) => {
    const k = `${ruleId}:${dedupeKey}`;
    if (emitted.has(k)) return;
    emitted.add(k);
    alerts.push({ rule_id: ruleId, mode, ...alert });
  };

  // RULE-01: Brute-force / Credential Stuffing (>= 5 gagal login dalam 60 detik per IP)
  const failedLogins = events.filter((e) => e.event === "auth.login.failed");
  for (const { key, slice } of groupByWindow(failedLogins, (e) => e.src_ip, 60)) {
    if (slice.length >= 5) {
      pushAlert("RULE-01", key, {
        name: "Brute-Force / Credential Stuffing Login",
        severity: "HIGH",
        ref_risk: "R-04 / T-09",
        src_ip: key,
        count: slice.length,
        window_sec: 60,
        first_ts: slice[0].ts,
        last_ts: slice[slice.length - 1].ts,
        evidence_req_ids: slice.map((e) => e.req_id),
        summary: `${slice.length} percobaan login gagal beruntun dari IP ${key} dalam 60 detik`,
      });
    }
  }

  // RULE-02: IDOR / Probing Kepemilikan Data (>= 3 penolakan 404 pada mutasi item dalam 120 detik)
  const idorProbes = events.filter(
    (e) =>
      e.event === "api.access.denied" &&
      e.status === 404 &&
      ["PATCH", "DELETE"].includes(e.method) &&
      String(e.path).startsWith("/api/v1/item/"),
  );
  for (const { key, slice } of groupByWindow(idorProbes, (e) => `${e.actor}@${e.src_ip}`, 120)) {
    if (slice.length >= 3) {
      pushAlert("RULE-02", key, {
        name: "IDOR / Object Ownership Probing",
        severity: "HIGH",
        ref_risk: "R-02 / T-07",
        src_ip: slice[0].src_ip,
        actor: slice[0].actor,
        count: slice.length,
        window_sec: 120,
        first_ts: slice[0].ts,
        last_ts: slice[slice.length - 1].ts,
        evidence_req_ids: slice.map((e) => e.req_id),
        summary: `${slice.length} percobaan mutasi objek di luar kepemilikan oleh ${slice[0].actor} (${slice[0].src_ip})`,
      });
    }
  }

  // RULE-03: Privilege Escalation / Role Injection
  // - Baseline: memicu pada 1x 403 /api/v1/pengguna (rawan false positive salah klik!)
  // - Tuned   : hanya memicu bila ada injeksi role eksplisit ATAU >= 2x 403 dalam 60 detik
  const roleInjections = events.filter((e) => e.event === "auth.role_injection_attempt");
  const forbiddenAdmin = events.filter(
    (e) => e.event === "api.forbidden" && e.status === 403 && e.path === "/api/v1/pengguna",
  );
  const privThreshold = mode === "baseline" ? 1 : 2;

  for (const ev of roleInjections) {
    pushAlert("RULE-03", `inj:${ev.actor}@${ev.src_ip}`, {
      name: "Privilege Escalation / Role Injection",
      severity: "CRITICAL",
      ref_risk: "R-03 / T-10",
      src_ip: ev.src_ip,
      actor: ev.actor,
      count: 1,
      window_sec: 60,
      first_ts: ev.ts,
      last_ts: ev.ts,
      evidence_req_ids: [ev.req_id],
      summary: `Percobaan injeksi field role=ADMIN terdeteksi saat pendaftaran dari ${ev.src_ip}`,
    });
  }

  for (const { key, slice } of groupByWindow(forbiddenAdmin, (e) => `${e.actor}@${e.src_ip}`, 60)) {
    if (slice.length >= privThreshold) {
      pushAlert("RULE-03", `403:${key}`, {
        name: "Privilege Escalation / Repeated Admin Endpoint Access",
        severity: "CRITICAL",
        ref_risk: "R-03 / T-10",
        src_ip: slice[0].src_ip,
        actor: slice[0].actor,
        count: slice.length,
        window_sec: 60,
        first_ts: slice[0].ts,
        last_ts: slice[slice.length - 1].ts,
        evidence_req_ids: slice.map((e) => e.req_id),
        summary: `${slice.length} akses terlarang (403) ke /api/v1/pengguna oleh ${slice[0].actor} (${slice[0].src_ip})`,
      });
    }
  }

  // RULE-04: Probing Berkas Sensitif (/.env, /.git)
  const dotfileProbes = events.filter(
    (e) =>
      e.event === "proxy.blocked_path" &&
      (/^\/\.env/.test(String(e.path)) || /^\/\.git/.test(String(e.path))),
  );
  for (const { key, slice } of groupByWindow(dotfileProbes, (e) => e.src_ip, 60)) {
    if (slice.length >= 1) {
      pushAlert("RULE-04", key, {
        name: "Sensitive Dotfile / Secret Scanning",
        severity: "MEDIUM",
        ref_risk: "T-08",
        src_ip: key,
        count: slice.length,
        window_sec: 60,
        first_ts: slice[0].ts,
        last_ts: slice[slice.length - 1].ts,
        evidence_req_ids: slice.map((e) => e.req_id),
        summary: `${slice.length} percobaan pemindaian berkas rahasia (${slice.map((e) => e.path).join(", ")}) dari ${key}`,
      });
    }
  }

  return alerts;
}
