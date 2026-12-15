import { REPORT_ID, type Report, type ReportProbe } from "@clairvoyance/core";
import { query } from "@solidjs/router";
import type { ProbeState } from "./probe";

/** A shared report, or null when it has expired, was deleted, or never existed. */
export const getReport = query(async (id: string): Promise<Report | null> => {
  if (!REPORT_ID.test(id)) return null;
  const path = `/api/report/${id}`;
  let res: Response;
  if (import.meta.env.SSR) {
    const { callApi } = await import("../server/api");
    res = await callApi(path);
  } else {
    res = await fetch(path);
  }
  return res.ok ? ((await res.json()) as Report) : null;
}, "report");

/** The inspector reads live probe states; a report keeps a smaller copy. */
export function toProbeState(p: ReportProbe): ProbeState {
  if (p.status === "ok") return { status: "ok", trace: { ip: p.ip, loc: p.loc, colo: p.colo, ms: p.ms, warp: null, http: null, tls: null } };
  if (p.status === "fail") return { status: "fail", error: p.error ?? "failed" };
  return { status: "idle" };
}
