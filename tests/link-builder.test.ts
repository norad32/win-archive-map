import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildCustomLink,
  buildReportIssueUrl,
  buildSignatureLink,
} from "../src/core/link-builder.ts";

function queryOf(url: string) {
  const query = new URL(url).searchParams.get("query");
  assert.ok(query !== null);
  return decodeURIComponent(query);
}

describe("buildSignatureLink", () => {
  it("buildSignatureLink_Should_QueryBySignature_If_SignaturePresent", () => {
    const url = buildSignatureLink({ signature: "042119" });
    assert.ok(url);

    assert.ok(
      url.startsWith(
        "https://bilddatenbank.winterthur.ch/ims_publisher/images?query=",
      ),
    );
    assert.equal(new URL(url).searchParams.get("query"), "042119");
  });

  it("buildSignatureLink_Should_ReturnNull_If_SignatureMissing", () => {
    assert.equal(buildSignatureLink({}), null);
    assert.equal(buildSignatureLink({ signature: "" }), null);
    assert.equal(buildSignatureLink({ signature: "   " }), null);
  });
});

describe("buildCustomLink", () => {
  it("buildCustomLink_Should_BuildArchiveQueryUrl_If_AllFieldsPresent", () => {
    const url = buildCustomLink({
      street: "Römerstrasse",
      housenumber: "8",
      year: "1956",
    });

    assert.ok(
      url.startsWith(
        "https://bilddatenbank.winterthur.ch/ims_publisher/images?query=",
      ),
    );
    const query = queryOf(url);
    assert.deepEqual(query.split(" ").sort(), [
      "HAUSNUMMER=8",
      "JAHR=1956",
      "STRASSE=Römerstrasse",
    ]);
  });

  it("buildCustomLink_Should_ExtractFirstYear_If_YearIsARange", () => {
    const query = queryOf(buildCustomLink({ year: "1950-1960" }));

    assert.equal(query, "JAHR=1950");
  });

  it("buildCustomLink_Should_OmitEmptyParts_If_FieldsAreMissing", () => {
    const query = queryOf(buildCustomLink({}));

    assert.equal(query, "");
  });

  it("buildCustomLink_Should_UseFirstNumberOnly_If_HousenumberIsAComposite", () => {
    const query = queryOf(buildCustomLink({ housenumber: "31-35" }));

    assert.equal(query, "HAUSNUMMER=31");
  });
});

describe("buildReportIssueUrl", () => {
  it("buildReportIssueUrl_Should_IdentifyTheSelectedRecord_If_MetadataIsShared", () => {
    const params = new URL(
      buildReportIssueUrl(
        {
          id: "73",
          signature: "A_3",
          loc: ["west", "east"],
        },
        "east",
      ),
    ).searchParams;
    assert.ok(
      params
        .get("body")
        ?.includes(
          "- Archive ID: 73\n- Signature: A\\_3\n- Location ID: east\n",
        ),
    );
  });

  it("buildReportIssueUrl_Should_BuildGitHubIssueUrl_If_Called", () => {
    const url = buildReportIssueUrl({ title: "Römerstrasse 8", year: "1956" });

    assert.ok(
      url.startsWith("https://github.com/norad32/win-archive-map/issues/new?"),
    );
    const params = new URL(url).searchParams;
    assert.ok(params.get("title")?.includes("Römerstrasse 8"));
    assert.ok(params.get("body")?.includes("1956"));
    assert.equal(params.get("labels"), "metadata");
  });

  it("buildReportIssueUrl_Should_Untitled_If_TitleIsMissing", () => {
    const params = new URL(buildReportIssueUrl({})).searchParams;

    assert.ok(params.get("title")?.includes("Untitled entry"));
  });
});
