import { describe, it, expect } from "vitest";
import {
  DOCUMENT_TYPES,
  formatJson,
  getDocumentMimeType,
  normalizeDocumentFileName,
  parseCsv,
  validateJson,
} from "@/lib/document-files";

describe("document file helpers", () => {
  it("exposes MIME types for every supported document type", () => {
    expect(DOCUMENT_TYPES).toHaveLength(4);
    expect(getDocumentMimeType("md")).toBe("text/markdown");
    expect(getDocumentMimeType("json")).toBe("application/json");
    expect(getDocumentMimeType("txt")).toBe("text/plain");
    expect(getDocumentMimeType("csv")).toBe("text/csv");
  });

  it("normalizes file names with the selected extension", () => {
    expect(normalizeDocumentFileName("notes", "md")).toBe("notes.md");
    expect(normalizeDocumentFileName("  /notes.md  ", "json")).toBe("notes.json");
    expect(normalizeDocumentFileName("data.json", "csv")).toBe("data.csv");
    expect(normalizeDocumentFileName("report.v2", "txt")).toBe("report.v2.txt");
  });

  it("rejects empty file names", () => {
    expect(() => normalizeDocumentFileName("", "md")).toThrow("Please enter a file name");
    expect(() => normalizeDocumentFileName("   ", "json")).toThrow("Please enter a file name");
    expect(() => normalizeDocumentFileName("/", "txt")).toThrow("Please enter a file name");
    expect(() => normalizeDocumentFileName(".md", "md")).toThrow("Please enter a file name");
  });

  it("validates and formats JSON content", () => {
    expect(validateJson('{"name":"asset"}')).toEqual({ valid: true });
    expect(validateJson("")).toEqual({ valid: false, error: "JSON content is empty" });
    expect(validateJson("   ")).toEqual({ valid: false, error: "JSON content is empty" });

    const invalid = validateJson('{"name":}');
    expect(invalid.valid).toBe(false);
    if (!invalid.valid) {
      expect(invalid.error).toContain("Invalid JSON");
      expect(invalid.error).toContain("line");
    }

    expect(formatJson('{"name":"asset","items":[1,2]}')).toBe(
      '{\n  "name": "asset",\n  "items": [\n    1,\n    2\n  ]\n}\n'
    );
    expect(() => formatJson("{invalid")).toThrow("Invalid JSON");
  });

  it("parses CSV rows with quotes, commas, escaped quotes, and newlines", () => {
    expect(parseCsv("name,value\nasset,1")).toEqual([
      ["name", "value"],
      ["asset", "1"],
    ]);

    expect(parseCsv('name,note\nasset,"hello, world"\n')).toEqual([
      ["name", "note"],
      ["asset", "hello, world"],
    ]);

    expect(parseCsv('id,description\n1,"line one\nline two"\n2,"a ""quoted"" value"')).toEqual([
      ["id", "description"],
      ["1", "line one\nline two"],
      ["2", 'a "quoted" value'],
    ]);

    expect(parseCsv("a,b,\r\n1,2,")).toEqual([
      ["a", "b", ""],
      ["1", "2", ""],
    ]);

    expect(parseCsv("")).toEqual([]);
  });
});
