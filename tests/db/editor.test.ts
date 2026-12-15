import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { buildZipBuffer, editDocumentFile } from "../../db/editor";
import { parseHwpxBuffer } from "../../db/hwp";
import { parseDocxBuffer } from "../../db/office";

describe("Synapse-DCI Document Editor", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "synapse-dci-edit-"));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("edits Markdown with replace_text, append, and backup", () => {
    const mdPath = join(tempDir, "notes.md");
    writeFileSync(mdPath, "# Hello\nStatus: draft\n", "utf-8");

    const res = editDocumentFile(mdPath, {
      operation: "replace_text",
      target: "draft",
      replacement: "published",
      backup: true,
    });

    expect(res.ok).toBe(true);
    expect(res.replacementsCount).toBe(1);
    expect(existsSync(`${mdPath}.bak`)).toBe(true);
    expect(readFileSync(mdPath, "utf-8")).toContain("Status: published");

    const appendRes = editDocumentFile(mdPath, {
      operation: "append",
      content: "## End",
    });
    expect(appendRes.replacementsCount).toBe(1);
    expect(readFileSync(mdPath, "utf-8")).toContain("## End");
  });

  it("patches nested keys in JSON files via json_patch", () => {
    const jsonPath = join(tempDir, "config.json");
    writeFileSync(jsonPath, JSON.stringify({ app: { version: "1.0.0" } }, null, 2), "utf-8");

    const res = editDocumentFile(jsonPath, {
      operation: "json_patch",
      keyPath: "app.version",
      value: "2.0.0",
    });

    expect(res.ok).toBe(true);
    const updated = JSON.parse(readFileSync(jsonPath, "utf-8"));
    expect(updated.app.version).toBe("2.0.0");
  });

  it("edits HWPX XML content and re-packages valid ZIP preserving parseability", () => {
    const encoder = new TextEncoder();
    const hwpxPath = join(tempDir, "sample.hwpx");
    const zipEntries = new Map<string, Uint8Array>([
      ["mimetype", encoder.encode("application/hwp+zip")],
      [
        "Contents/section0.xml",
        encoder.encode('<?xml version="1.0" encoding="UTF-8"?><hs:sec><hp:p><hp:t>기존 계약 금액: 100만원</hp:t></hp:p></hs:sec>'),
      ],
    ]);
    writeFileSync(hwpxPath, buildZipBuffer(zipEntries));

    const res = editDocumentFile(hwpxPath, {
      operation: "replace_text",
      target: "100만원",
      replacement: "250만원",
    });

    expect(res.ok).toBe(true);
    expect(res.replacementsCount).toBe(1);
    expect(res.modifiedParts).toEqual(["Contents/section0.xml"]);

    const reparsed = parseHwpxBuffer(new Uint8Array(readFileSync(hwpxPath)));
    expect(reparsed.text).toContain("250만원");
    expect(reparsed.text).not.toContain("100만원");
  });

  it("edits DOCX XML content and re-packages valid ZIP preserving parseability", () => {
    const encoder = new TextEncoder();
    const docxPath = join(tempDir, "report.docx");
    const zipEntries = new Map<string, Uint8Array>([
      [
        "word/document.xml",
        encoder.encode('<?xml version="1.0" encoding="UTF-8"?><w:document><w:body><w:p><w:r><w:t>Phase Alpha</w:t></w:r></w:p></w:body></w:document>'),
      ],
    ]);
    writeFileSync(docxPath, buildZipBuffer(zipEntries));

    const res = editDocumentFile(docxPath, {
      operation: "replace_text",
      target: "Phase Alpha",
      replacement: "Phase Omega",
    });

    expect(res.ok).toBe(true);
    expect(res.replacementsCount).toBe(1);
    const reparsed = parseDocxBuffer(new Uint8Array(readFileSync(docxPath)));
    expect(reparsed.text).toContain("Phase Omega");
  });

  it("handles split-run XML text nodes without corrupting XML tag names or attributes", () => {
    const encoder = new TextEncoder();
    const docxPath = join(tempDir, "split-run.docx");
    const xml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<w:document><w:body>' +
      '<w:p><w:r><w:t>상태: (미</w:t></w:r><w:r><w:t>실시) / document</w:t></w:r></w:p>' +
      '</w:body></w:document>';
    writeFileSync(docxPath, buildZipBuffer(new Map([["word/document.xml", encoder.encode(xml)]])));

    const res = editDocumentFile(docxPath, {
      operation: "batch",
      edits: [
        { operation: "replace_text", target: "(미실시)", replacement: "(완료)" },
        { operation: "replace_text", target: "document", replacement: "report" },
      ],
    });

    expect(res.ok).toBe(true);
    expect(res.replacementsCount).toBe(2);

    const reparsed = parseDocxBuffer(new Uint8Array(readFileSync(docxPath)));
    expect(reparsed.text).toContain("상태: (완료) / report");
  });

  it("removes forced page breaks and appends a paragraph in DOCX via batch", () => {
    const encoder = new TextEncoder();
    const docxPath = join(tempDir, "breaks.docx");
    const xml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<w:document><w:body>' +
      '<w:p><w:r><w:t>Page 1</w:t></w:r></w:p>' +
      '<w:p><w:pPr><w:pageBreakBefore/></w:pPr><w:r><w:br w:type="page"/><w:t>Page 2</w:t></w:r></w:p>' +
      '<w:sectPr/>' +
      '</w:body></w:document>';
    writeFileSync(docxPath, buildZipBuffer(new Map([["word/document.xml", encoder.encode(xml)]])));

    const res = editDocumentFile(docxPath, {
      operation: "batch",
      edits: [
        { operation: "remove_page_breaks" },
        { operation: "append_paragraph", content: "Appended Summary" },
      ],
    });

    expect(res.ok).toBe(true);
    expect(res.replacementsCount).toBe(3); // 2 page breaks + 1 appended paragraph
    const reparsed = parseDocxBuffer(new Uint8Array(readFileSync(docxPath)));
    expect(reparsed.text).toContain("Appended Summary");
  });
});
