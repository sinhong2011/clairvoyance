// `hackme`: an attacker's-eye recon dossier of what any site can read from
// this browser without asking, plus a stealth/defense grade (A–F) and
// hardening tips. Plain `hackme` runs 100% locally and sends nothing anywhere.
// `hackme ports [ipv4]` queries Shodan InternetDB directly from the browser
// (CORS open, no API key, never through our Workers).

import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import { computeFingerprint, printFindings, type Session } from "./commands";
import { parseAgent } from "./fetch";
import { isLocalAddress } from "./findings";
import { formatId, shortGpu } from "./fingerprint";
import { countryName, flag } from "./format";
import {
  assessHackme,
  assessPorts,
  HIDDEN_IP,
  isIpv4,
  parseHackmeArgs,
  parseInternetDb,
  scoreStealth,
  SHODAN_HOST,
  type HackmeInput,
  type InternetDbResult,
  type PermissionReading,
  type SilentSignals,
  type StealthGrade,
} from "./hackme";
import { errorText, locale, t, tNow } from "./i18n";
import { Status } from "./net-commands";
import { describeError } from "./probe";
import type { IO } from "./terminal";
import { summarizeWebRTC } from "./webrtc";

export const HACKME_SUBCOMMANDS = ["ports", "--no-ip"];

const gradeTone = (g: StealthGrade) => (g === "A" || g === "B" ? "tone-ok" : g === "C" ? "tone-info" : "tone-warn");

const PERM_NAMES = ["geolocation", "notifications", "camera", "microphone", "clipboard-read"] as const;

type BatteryLike = { level?: number; charging?: boolean };
type NavExtra = Navigator & {
  getBattery?: () => Promise<BatteryLike>;
  globalPrivacyControl?: boolean;
};

async function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]).catch(() => fallback);
}

/** Reads every silent browser signal without prompting the user for permission. */
async function collectSilentSignals(): Promise<SilentSignals> {
  const nav = navigator as NavExtra;

  const battery = nav.getBattery
    ? await withTimeout(
        nav.getBattery().then((b) =>
          typeof b?.level === "number" ? { level: Math.round(b.level * 100), charging: Boolean(b.charging) } : null,
        ),
        600,
        null,
      )
    : null;

  const devices = navigator.mediaDevices?.enumerateDevices
    ? await withTimeout(
        navigator.mediaDevices.enumerateDevices().then((list) => {
          let cameras = 0;
          let mics = 0;
          let speakers = 0;
          for (const d of list) {
            if (d.kind === "videoinput") cameras++;
            else if (d.kind === "audioinput") mics++;
            else if (d.kind === "audiooutput") speakers++;
          }
          return cameras + mics + speakers > 0 ? { cameras, mics, speakers } : null;
        }),
        600,
        null,
      )
    : null;

  const permissions: PermissionReading[] = navigator.permissions?.query
    ? (
        await Promise.all(
          PERM_NAMES.map((name) =>
            withTimeout<PermissionReading | null>(
              navigator.permissions
                .query({ name: name as PermissionName })
                .then((res) => ({ name, state: res.state as PermissionReading["state"] })),
              400,
              null,
            ),
          ),
        )
      ).filter((x): x is PermissionReading => x !== null)
    : [];

  const storageQuotaGb = navigator.storage?.estimate
    ? await withTimeout(
        navigator.storage.estimate().then((e) => (typeof e.quota === "number" && e.quota > 0 ? Math.round((e.quota / 1e9) * 10) / 10 : null)),
        500,
        null,
      )
    : null;

  const mm = (q: string) => {
    try {
      return typeof matchMedia === "function" && matchMedia(q).matches;
    } catch {
      return false;
    }
  };

  const colorScheme = mm("(prefers-color-scheme: dark)") ? "dark" : mm("(prefers-color-scheme: light)") ? "light" : null;
  const gamut = mm("(color-gamut: rec2020)") ? "rec2020" : mm("(color-gamut: p3)") ? "p3" : mm("(color-gamut: srgb)") ? "srgb" : null;

  return {
    battery,
    devices,
    permissions,
    colorScheme,
    reducedMotion: mm("(prefers-reduced-motion: reduce)"),
    hdr: mm("(dynamic-range: high)"),
    gamut,
    touchPoints: navigator.maxTouchPoints ?? 0,
    cookies: navigator.cookieEnabled,
    gpc: nav.globalPrivacyControl === true,
    dnt: navigator.doNotTrack === "1",
    webdriver: navigator.webdriver === true,
    storageQuotaGb,
  };
}

// ---------- entry ----------

export async function runHackme(session: Session, args: string[], io: IO) {
  const parsed = parseHackmeArgs(args);
  if ("error" in parsed) return io.print((m) => m.hackme.usage, "dim");
  if (parsed.mode === "ports") return runPorts(session, parsed.ip, io);
  return runRecon(session, parsed.hideIp, io);
}

// ---------- recon + stealth grade ----------

async function runRecon(session: Session, hideIp: boolean, io: IO) {
  const [phase, setPhase] = createSignal<"run" | "ok" | "fail">("run");
  const [signals, setSignals] = createSignal<SilentSignals | null>(null);

  // Ensure fingerprint is ready so GPU, fonts, and canvas noise are included.
  const fpPromise = session.fingerprint().status === "idle" ? computeFingerprint(session) : Promise.resolve(null);
  const sigPromise = collectSilentSignals();

  const buildInput = (sigOverride?: SilentSignals): HackmeInput => {
    const c = session.connection();
    const v4 = session.v4();
    const v6 = session.v6();
    const ip = (v4.status === "ok" ? v4.trace.ip : null) ?? c?.ip ?? (v6.status === "ok" ? v6.trace.ip : null);
    const known = [c?.ip, v4.status === "ok" ? v4.trace.ip : null, v6.status === "ok" ? v6.trace.ip : null].filter((x): x is string => Boolean(x));
    const rtc = session.webrtc();
    const rtcSummary = rtc.status === "ok" ? summarizeWebRTC(rtc.value, known) : null;
    const b = session.browser();
    const fp = session.fingerprint();
    return {
      connection: c,
      ip,
      hideIp,
      browserTimezone: b?.timezone ?? null,
      languages: b?.languages ?? [...navigator.languages],
      agent: parseAgent(navigator.userAgent, navigator.maxTouchPoints),
      screen: b?.screen ?? null,
      cores: b?.cores ?? null,
      memoryGb: b?.memoryGb ?? null,
      fingerprint: fp.status === "ok" ? fp.value : null,
      webrtcLeaks: rtcSummary ? rtcSummary.leaked.length : 0,
      webrtcLanExposed: rtcSummary ? rtcSummary.lan.length > 0 : false,
      signals: sigOverride ?? signals() ?? {
        battery: null,
        devices: null,
        permissions: [],
        colorScheme: null,
        reducedMotion: false,
        hdr: false,
        gamut: null,
        touchPoints: navigator.maxTouchPoints ?? 0,
        cookies: navigator.cookieEnabled,
        gpc: false,
        dnt: false,
        webdriver: false,
        storageQuotaGb: null,
      },
    };
  };

  io.node(() => {
    const l = () => t().hackme;
    const inp = () => buildInput();
    const sc = () => scoreStealth(inp());

    const rows = (): Array<[string, JSX.Element]> => {
      const i = inp();
      const s = i.signals;
      const c = i.connection;
      const out: Array<[string, JSX.Element]> = [];

      // Target identity
      const shownIp = i.hideIp ? HIDDEN_IP : (i.ip ?? t().misc.unknown);
      const loc = c?.location;
      const place = loc ? [loc.city, countryName(loc.country, locale())].filter(Boolean).join(", ") : "";
      const net = c?.network.asn ? `AS${c.network.asn}${c.network.organization ? ` ${c.network.organization}` : ""}` : "";
      out.push([
        l().target,
        <>
          <span class="font-semibold text-foreground">{shownIp}</span>
          {place ? <span class="tone-dim">{`  ${flag(loc?.country)} ${place}`.trimEnd()}</span> : null}
          {net ? <span class="tone-dim">{` · ${net}`}</span> : null}
        </>,
      ]);

      // Hardware & agent
      const devParts = [
        [i.agent.browser, i.agent.os].filter(Boolean).join(" · "),
        i.cores ? l().cores(i.cores) : null,
        i.memoryGb ? `${i.memoryGb} GB` : null,
        i.fingerprint?.gpu ? shortGpu(i.fingerprint.gpu) : null,
      ].filter(Boolean);
      if (devParts.length) out.push([l().device, <span>{devParts.join(" · ")}</span>]);

      // Display & system preferences
      const prefParts = [
        i.screen,
        s.colorScheme ? (s.colorScheme === "dark" ? l().dark : l().light) : null,
        s.gamut ? s.gamut.toUpperCase() : null,
        s.hdr ? "HDR" : null,
        s.reducedMotion ? l().reducedMotion : null,
        s.touchPoints > 0 ? l().touch(s.touchPoints) : null,
      ].filter(Boolean);
      if (prefParts.length) out.push([l().display, <span>{prefParts.join(" · ")}</span>]);

      // Battery
      out.push([
        l().battery,
        s.battery ? (
          <span class="tone-info">
            {`${s.battery.level}% · ${s.battery.charging ? l().charging : l().onBattery}`}
            <span class="tone-dim">{`  (${l().silent})`}</span>
          </span>
        ) : (
          <span class="tone-ok">{l().hidden}</span>
        ),
      ]);

      // Media devices
      out.push([
        l().media,
        s.devices ? (
          <span class="tone-info">
            {l().mediaCount(s.devices.cameras, s.devices.mics, s.devices.speakers)}
            <span class="tone-dim">{`  (${l().silent})`}</span>
          </span>
        ) : (
          <span class="tone-ok">{l().hidden}</span>
        ),
      ]);

      // Permissions
      const granted = sc().grantedPermissions;
      out.push([
        l().permissions,
        granted.length ? (
          <span class="tone-warn">{l().grantedList(granted.join(", "))}</span>
        ) : (
          <span class="tone-ok">{l().noneGranted}</span>
        ),
      ]);

      // Storage quota
      if (s.storageQuotaGb !== null) {
        out.push([l().storage, <span class="tone-dim">{l().quota(s.storageQuotaGb)}</span>]);
      }

      // Privacy signals
      const flags = [
        s.gpc ? l().gpcOn : l().gpcOff,
        s.dnt ? "DNT" : null,
        s.cookies ? l().cookiesOn : l().cookiesOff,
        s.webdriver ? "webdriver" : null,
      ].filter(Boolean);
      out.push([l().signals, <span class="tone-dim">{flags.join(" · ")}</span>]);

      // Fingerprint / trackability
      if (i.fingerprint) {
        const fp = i.fingerprint;
        out.push([
          l().trackability,
          <>
            <span class="text-foreground">{formatId(fp.id)}</span>
            <span class="tone-dim">{` · ${l().fontsCount(fp.fonts.length)}`}</span>
            {" · "}
            <span class={fp.canvasNoise ? "tone-ok" : "tone-warn"}>{fp.canvasNoise ? l().noiseOn : l().noiseOff}</span>
          </>,
        ]);
      }

      // Stealth grade
      out.push([
        l().stealth,
        phase() === "run" ? (
          <span class="tone-dim">…</span>
        ) : (
          <span class={`font-semibold ${gradeTone(sc().grade)}`}>{`${sc().grade}  (${sc().score}/100)`}</span>
        ),
      ]);

      return out;
    };

    return (
      <div class="term-line" aria-live="polite">
        <div class="flex gap-2 whitespace-pre-wrap">
          <Status state={phase()} />
          <span class="min-w-0 break-words">
            {l().label} <span class="tone-dim">{l().subtitle}</span>
          </span>
        </div>
        <div class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-[3ch] ps-5">
          <For each={rows()}>
            {(row) => (
              <>
                <span class="tone-dim whitespace-pre">{row[0]}</span>
                <span class="min-w-0 whitespace-pre-wrap wrap-anywhere">{row[1]}</span>
              </>
            )}
          </For>
        </div>
      </div>
    );
  });

  const [sig] = await Promise.all([sigPromise, fpPromise]);
  if (io.signal.aborted) return setPhase("fail");
  setSignals(sig);
  setPhase("ok");

  const finalInput = buildInput(sig);
  printFindings(io, (m) => assessHackme(finalInput, m.hackme.verdicts));
  io.print((m) => m.hackme.next, "dim");
}

// ---------- passive open ports & CVEs via Shodan InternetDB ----------

async function runPorts(session: Session, explicitIp: string | null, io: IO) {
  const v4 = session.v4();
  const fallbackIp = (v4.status === "ok" ? v4.trace.ip : null) ?? session.connection()?.ip ?? null;
  const target = (explicitIp ?? fallbackIp ?? "").trim();

  if (!target) return io.print((m) => m.hackme.ports.noTarget, "warn");
  if (isLocalAddress(target)) return io.print((m) => m.hackme.ports.local(target), "warn");
  if (!isIpv4(target)) return io.print((m) => m.hackme.ports.ipv4Only(target), "warn");

  const [phase, setPhase] = createSignal<"run" | "ok" | "fail">("run");
  const [result, setResult] = createSignal<InternetDbResult | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  io.node(() => {
    const l = () => t().hackme.ports;
    const r = () => result();
    const rows = (): Array<[string, JSX.Element]> => {
      const data = r();
      if (!data) return [];
      const out: Array<[string, JSX.Element]> = [];
      out.push([
        l().openPorts,
        data.ports.length ? (
          <span class={data.vulns.length ? "tone-warn font-semibold" : "text-foreground font-semibold"}>{data.ports.join(", ")}</span>
        ) : (
          <span class="tone-ok">{l().none}</span>
        ),
      ]);
      if (data.hostnames.length) out.push([l().hostnames, <span>{data.hostnames.slice(0, 6).join(", ")}</span>]);
      if (data.tags.length) out.push([l().tags, <span class="tone-info">{data.tags.join(" · ")}</span>]);
      if (data.cpes.length) {
        const clean = data.cpes.slice(0, 6).map((c) => c.replace(/^cpe:\/[aoh]:/, ""));
        out.push([l().services, <span class="tone-dim">{clean.join(", ")}</span>]);
      }
      if (data.vulns.length) {
        const shown = data.vulns.slice(0, 8).join(", ") + (data.vulns.length > 8 ? ` (+${data.vulns.length - 8})` : "");
        out.push([l().vulns, <span class="tone-warn">{shown}</span>]);
      }
      return out;
    };

    return (
      <div class="term-line" aria-live="polite">
        <div class="flex gap-2 whitespace-pre-wrap">
          <Status state={phase()} />
          <span class="min-w-0 break-words">
            {l().label(target)} <span class="tone-dim">{l().via(SHODAN_HOST)}</span>
            <Show when={error()}>{(e) => <span class="tone-err">{`  ${e()}`}</span>}</Show>
          </span>
        </div>
        <Show when={rows().length > 0}>
          <div class="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-[3ch] ps-5">
            <For each={rows()}>
              {(row) => (
                <>
                  <span class="tone-dim whitespace-pre">{row[0]}</span>
                  <span class="min-w-0 whitespace-pre-wrap wrap-anywhere">{row[1]}</span>
                </>
              )}
            </For>
          </div>
        </Show>
      </div>
    );
  });

  try {
    const res = await fetch(`https://${SHODAN_HOST}/${encodeURIComponent(target)}`, {
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.any([io.signal, AbortSignal.timeout(8000)]),
    });
    if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
    const body = res.status === 404 ? null : await res.json();
    const parsed = parseInternetDb(target, res.status, body);
    setResult(parsed);
    setPhase("ok");
    printFindings(io, (m) => assessPorts(parsed, m.hackme.ports.verdicts));
  } catch (err) {
    const code = describeError(err);
    setPhase("fail");
    setError(code === "cancelled" ? tNow().errors.cancelled : errorText(code, tNow()));
  }
}
