// WebRTC leak test. A page can open a peer connection without asking, and
// the ICE candidates it gathers carry the machine's addresses: its LAN
// address (unless the browser hides it behind an mDNS name) and the public
// address a STUN server sees. STUN runs over UDP, which many VPN and proxy
// setups do not carry, so the public address it finds can be the real one.

import type { Finding } from "./findings";
import { isLocalAddress } from "./findings";
import { en, type Messages } from "./i18n/en";
import { sameExit } from "./relay";

type Verdicts = Messages["privacy"]["verdicts"];

export type IceCandidate = {
  address: string;
  port: number | null;
  protocol: string;
  /** host: an interface on this machine · srflx/prflx: as a STUN server saw it · relay: a TURN server. */
  type: string;
  /** The browser hid a local address behind a random .local name. */
  mdns: boolean;
};

export type WebRTCResult = {
  supported: boolean;
  candidates: IceCandidate[];
  ms: number;
};

const STUN = ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"];

/** "candidate:1 1 udp 2122260223 192.168.1.4 53682 typ host generation 0 …" */
export function parseCandidate(line: string): IceCandidate | null {
  const parts = line.replace(/^a=/, "").replace(/^candidate:/, "").trim().split(/\s+/);
  // foundation component protocol priority address port "typ" type …
  if (parts.length < 8 || parts[6] !== "typ") return null;
  const address = parts[4]!.replace(/^\[|\]$/g, "");
  const port = Number(parts[5]);
  return {
    address,
    port: Number.isFinite(port) ? port : null,
    protocol: parts[2]!.toLowerCase(),
    type: parts[7]!,
    mdns: address.endsWith(".local"),
  };
}

export function dedupeCandidates(list: IceCandidate[]): IceCandidate[] {
  const seen = new Set<string>();
  return list.filter((c) => {
    const key = `${c.type}|${c.address}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Gathers ICE candidates from a throwaway peer connection that never connects anywhere. */
export async function gatherCandidates(signal?: AbortSignal, timeoutMs = 3500): Promise<WebRTCResult> {
  const started = performance.now();
  const PC = (globalThis as { RTCPeerConnection?: typeof RTCPeerConnection }).RTCPeerConnection;
  if (!PC) return { supported: false, candidates: [], ms: 0 };

  let pc: RTCPeerConnection;
  try {
    pc = new PC({ iceServers: [{ urls: STUN }] });
  } catch {
    // Disabled by policy or by an extension.
    return { supported: false, candidates: [], ms: 0 };
  }
  const found: IceCandidate[] = [];
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, timeoutMs);
      const finish = () => {
        clearTimeout(timer);
        resolve();
      };
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason);
      });
      pc.onicecandidate = (e) => {
        if (!e.candidate) return finish();
        const c = e.candidate.candidate ? parseCandidate(e.candidate.candidate) : null;
        if (c) found.push(c);
      };
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === "complete") finish();
      };
      pc.createDataChannel("probe");
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .catch(reject);
    });
    // Some browsers only put candidates in the final SDP.
    for (const line of pc.localDescription?.sdp.split(/\r?\n/) ?? []) {
      if (line.startsWith("a=candidate:")) {
        const c = parseCandidate(line);
        if (c) found.push(c);
      }
    }
  } finally {
    pc.close();
  }
  return { supported: true, candidates: dedupeCandidates(found), ms: Math.round(performance.now() - started) };
}

const isIp = (s: string) => /^[\d.]+$/.test(s) || s.includes(":");

/** What the candidates give away, given the addresses sites already see. */
export function summarizeWebRTC(result: WebRTCResult, known: string[]) {
  const knownSet = new Set(known.filter(Boolean).map((ip) => ip.toLowerCase()));
  const addresses = result.candidates.filter((c) => !c.mdns && isIp(c.address) && c.address !== "0.0.0.0");
  const pub = [...new Set(addresses.filter((c) => !isLocalAddress(c.address)).map((c) => c.address.toLowerCase()))];
  const unseen = pub.filter((ip) => !knownSet.has(ip));
  /** Another exit of a network or relay a probe left from: Private Relay gives each connection its own. */
  const isSibling = (ip: string) => [...knownSet].some((k) => sameExit(ip, k));
  return {
    publicSeen: pub,
    /** Public addresses that no HTTP probe left from, nor any exit of the same network or relay. */
    leaked: unseen.filter((ip) => !isSibling(ip)),
    /** Public addresses no probe left from, but in the same network or relay as one that did. */
    siblings: unseen.filter(isSibling),
    lan: [...new Set(addresses.filter((c) => isLocalAddress(c.address)).map((c) => c.address))],
    mdns: result.candidates.some((c) => c.mdns),
  };
}

/** What the candidates mean, in the language of `v`. */
export function assessWebRTC(result: WebRTCResult, known: string[], v: Verdicts = en.privacy.verdicts): Finding[] {
  if (!result.supported) return [{ tone: "ok", text: v.webrtcOff }];
  if (!result.candidates.length) return [{ tone: "dim", text: v.webrtcNone }];
  const s = summarizeWebRTC(result, known);
  const out: Finding[] = [];
  if (s.leaked.length) out.push({ tone: "warn", text: v.webrtcLeak(s.leaked.join(", ")) });
  else if (s.siblings.length) out.push({ tone: "ok", text: v.webrtcSibling(s.siblings.join(", ")) });
  else if (s.publicSeen.length) out.push({ tone: "ok", text: v.webrtcClean(s.publicSeen.join(", ")) });
  else out.push({ tone: "ok", text: v.webrtcNoPublic });
  if (s.lan.length) out.push({ tone: "warn", text: v.lanExposed(s.lan.join(", ")) });
  else if (s.mdns) out.push({ tone: "ok", text: v.lanHidden });
  return out;
}
