import assert from "node:assert/strict";
import { test } from "node:test";
import {
  glossaryUrl,
  buildReportIssueUrl,
} from "../src/js/utils/link-builder.js";

for (const [reason, url] of Object.entries({
  Script: "javascript:alert(1)",
  Credentials: "https://user@www.winterthur-glossar.ch/p",
  Lookalike: "https://www.winterthur-glossar.ch.example.org/p",
  Insecure: "http://www.winterthur-glossar.ch/p",
  Relative: "/p",
  Blob: "blob:https://www.winterthur-glossar.ch/abc",
})) {
  test(`glossaryUrl_Should_OmitLink_If_${reason}`, () => {
    assert.equal(glossaryUrl(url), null);
  });
}

test("glossaryUrl_Should_KeepArticle_If_Trusted", () => {
  const url = "https://www.winterthur-glossar.ch/example";
  assert.equal(glossaryUrl(url), url);
});

test("buildReportIssueUrl_Should_EscapeMarkdown_If_TitleContainsMarkup", () => {
  const url = new URL(
    buildReportIssueUrl({ title: "Title\n![x](https://example.org)" }),
  );
  assert.ok(
    url.searchParams
      .get("body")
      .includes("Title \\!\\[x\\](https://example.org)"),
  );
});
