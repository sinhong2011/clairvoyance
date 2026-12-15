import type { Connection } from "./connection.ts";

// A shared report: a frozen copy of one session's results behind an
// unguessable link that expires.

export type ReportProbe = { status: "ok"; ip: string; loc: string | null; colo: string | null; ms: number } | { status: "fail" | "idle"; error?: string };

export type ReportInput = {
  connection: Connection;
  probes: { ipv4: ReportProbe; ipv6: ReportProbe };
  browser: { timezone: string | null; languages: string[]; platform: string | null } | null;
  findings: Array<{ tone: string; text: string }>;
  /** Lifetime in days: 1, 7 or 30. */
  days: number;
};

export type Report = Omit<ReportInput, "days"> & {
  id: string;
  createdAt: string;
  expiresAt: string;
};

export const REPORT_DAYS = [1, 7, 30] as const;
export const REPORT_MAX_BYTES = 32 * 1024;
export const REPORT_ID = /^[0-9A-Za-z]{12}$/;
