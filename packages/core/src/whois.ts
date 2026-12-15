// The shape the API answers a whois (RDAP) lookup with, so the terminal can
// print it without knowing RDAP's object model.

export type WhoisRow = { label: string; value: string };

export type WhoisResult = {
  query: string;
  kind: "ip" | "asn" | "domain";
  /** The RDAP server that answered, after the rdap.org bootstrap redirect. */
  source: string;
  title: string;
  rows: WhoisRow[];
};
