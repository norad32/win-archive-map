import { Config } from "../config.js";
import { extractFirstYear } from "../../core/parse.js";

export function buildSignatureLink(props) {
  const signature = (props.signature || "").trim();

  if (!signature) {
    return null;
  }

  return `https://bilddatenbank.winterthur.ch/ims_publisher/images?query=${encodeURIComponent(signature)}`;
}

export function buildCustomLink(props) {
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

export function glossaryUrl(value) {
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

function singleLine(value) {
  return String(value)
    .replace(/[\r\n\u2028\u2029]+/gu, " ")
    .slice(0, 300);
}

function metadata(value) {
  return singleLine(value ?? "(none)").replace(/[\\`*_[\]<>@#!~|]/gu, "\\$&");
}

export function buildReportIssueUrl(props) {
  const title = singleLine(props.title || "Untitled entry");
  const issueTitle = `Incorrect metadata: ${title}`;

  const bodyLines = [
    "## Reported entry metadata",
    "",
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

function extractFirstHouseNumber(housenumber) {
  if (!housenumber) {
    return "";
  }

  const match = String(housenumber).match(/\d+/);
  return match ? match[0] : "";
}
