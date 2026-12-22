import "server-only";

export type SecuritySeverity = "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type SecurityEvent = {
  event: string;
  severity: SecuritySeverity;
  src_ip?: string;
  actor?: string;
  role?: string;
  target?: string;
  method?: string;
  path?: string;
  status?: number;
  req_id?: string;
  details?: Record<string, string | number | boolean | null>;
};

const SENSITIVE_KEYS = /password|secret|token|cookie|authorization|key/i;

function sanitizeDetails(
  details?: Record<string, string | number | boolean | null>,
): Record<string, string | number | boolean | null> | undefined {
  if (!details) return undefined;
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(details)) {
    clean[k] = SENSITIVE_KEYS.test(k) ? "[REDACTED]" : v;
  }
  return clean;
}

/**
 * Logger keamanan terstruktur JSON dengan stempel waktu tersinkron UTC (ISO-8601).
 * Bidang sensitif (password, token, secret, cookie) selalu disensor otomatis.
 */
export function logSecurityEvent(entry: SecurityEvent): void {
  const payload = {
    ts: new Date().toISOString(),
    service: "agromarket-app",
    env: process.env.NODE_ENV ?? "development",
    event: entry.event,
    severity: entry.severity,
    src_ip: entry.src_ip ?? "unknown",
    actor: entry.actor ?? "anonymous",
    role: entry.role ?? "TAMU",
    target: entry.target ?? null,
    method: entry.method ?? null,
    path: entry.path ?? null,
    status: entry.status ?? null,
    req_id: entry.req_id ?? null,
    details: sanitizeDetails(entry.details),
  };

  console.info(JSON.stringify(payload));
}

export function catatKejadian(
  event: string,
  details: {
    userId?: string;
    itemId?: number;
    rute?: string;
    [key: string]: string | number | boolean | null | undefined;
  },
): void {
  const cleanDetails: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(details)) {
    if (v !== undefined) cleanDetails[k] = v;
  }
  logSecurityEvent({
    event,
    severity: event === "akses_ditolak" ? "MEDIUM" : "INFO",
    actor: details.userId ?? "anonymous",
    target: details.itemId !== undefined ? `item:${details.itemId}` : undefined,
    path: details.rute,
    status: event === "akses_ditolak" ? 404 : undefined,
    details: cleanDetails,
  });
}
