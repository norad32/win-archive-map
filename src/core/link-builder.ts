import { Config } from "./config.ts";
import { extractFirstYear } from "./parse.ts";
import type { Entry } from "./domain.ts";

export function buildSignatureLink(props: { signature?: string }) {
  const signature = (props.signature || "").trim();

  if (!signature) {
    return null;
  }

  return `https://bilddatenbank.winterthur.ch/ims_publisher/images?query=${encodeURIComponent(signature)}`;
}

export function buildCustomLink(
  props: Pick<Entry, "year" | "street" | "housenumber">,
) {
  const year = extractFirstYear(props.year);
  const street = props.street || "";
  const housenumber = extractFirstHouseNumber(props.housenumber);

  const parts = [];

  if (housenumber !== "") {
    parts.push(`HAUSNUMMER=${housenumber}`);
  }

  if (!Number.isNaN(year)) {
    parts.push(`JAHR=${year}`);
  }

  if (street !== "") {
    parts.push(`STRASSE=${street}`);
  }

  const query = parts.join(" ");
  return `https://bilddatenbank.winterthur.ch/ims_publisher/images?query=${encodeURIComponent(query)}`;
}

export function glossaryUrl(value: unknown) {
  if (typeof value !== "string" || !URL.canParse(value)) {
    return null;
  }

  const url = new URL(value);

  if (
    url.origin !== "https://www.winterthur-glossar.ch" ||
    url.protocol !== "https:" ||
    url.username ||
    url.password
  ) {
    return null;
  }

  return url.href;
}

function singleLine(value: string | number) {
  return String(value)
    .replace(/[\r\n\u2028\u2029]+/gu, " ")
    .slice(0, 300);
}

function metadata(value: string | number | null | undefined) {
  return singleLine(value ?? "(none)").replace(/[\\`*_[\]<>@#!~|]/gu, "\\$&");
}

export function buildReportIssueUrl(
  props: Partial<Entry>,
  locationId?: string,
) {
  const title = singleLine(props.title || "Untitled entry");
  const issueTitle = `Incorrect metadata: ${title}`;
  const location =
    locationId ?? (Array.isArray(props.loc) ? props.loc.join(", ") : props.loc);

  const bodyLines = [
    "## Reported entry metadata",
    "",
    `- Archive ID: ${metadata(props.id)}`,
    `- Signature: ${metadata(props.signature)}`,
    `- Location ID: ${metadata(location)}`,
    `- Title: ${metadata(props.title)}`,
    `- Year: ${metadata(props.year)}`,
    `- Street: ${metadata(props.street)}`,
    `- House number: ${metadata(props.housenumber)}`,
    `- District: ${metadata(props.district)}`,
    `- Neighbourhood: ${metadata(props.neighbourhood)}`,
    "",
    "## What's incorrect?",
    "",
    "<!-- Please describe what's wrong and, if known, what the correct value should be. -->",
  ];
  const issueBody = bodyLines.join("\n");

  const params = new URLSearchParams({
    title: issueTitle,
    body: issueBody,
    labels: "metadata",
  });
  return `https://github.com/${Config.GITHUB_REPO}/issues/new?${params.toString()}`;
}

function extractFirstHouseNumber(housenumber: Entry["housenumber"]) {
  if (!housenumber) {
    return "";
  }

  const match = String(housenumber).match(/\d+/);
  return match ? match[0] : "";
}
