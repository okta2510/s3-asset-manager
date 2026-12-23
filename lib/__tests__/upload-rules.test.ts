import { describe, it, expect } from "vitest";
import { validateUploadFile } from "@/lib/upload-rules";

describe("validateUploadFile", () => {
  it("accepts all supported document, media, and image file types", () => {
    const cases = [
      { name: "doc.pdf", type: "application/pdf", expectedMime: "application/pdf" },
      { name: "song.mp3", type: "audio/mpeg", expectedMime: "audio/mpeg" },
      { name: "video.mp4", type: "video/mp4", expectedMime: "video/mp4" },
      { name: "photo.jpg", type: "image/jpeg", expectedMime: "image/jpeg" },
      { name: "photo.webp", type: "image/webp", expectedMime: "image/webp" },
      { name: "icon.svg", type: "image/svg+xml", expectedMime: "image/svg+xml" },
      { name: "notes.txt", type: "text/plain", expectedMime: "text/plain" },
      { name: "readme.md", type: "text/markdown", expectedMime: "text/markdown" },
      { name: "data.json", type: "application/json", expectedMime: "application/json" },
      { name: "table.csv", type: "text/csv", expectedMime: "text/csv" },
      { name: "empty-type.json", type: "", expectedMime: "application/json" },
      { name: "empty-type.csv", type: "", expectedMime: "text/csv" },
      { name: "report.docx", type: "", expectedMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
      { name: "sheet.xlsx", type: "", expectedMime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      { name: "slides.pptx", type: "", expectedMime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
    ];

    for (const item of cases) {
      const res = validateUploadFile({ name: item.name, type: item.type, size: 1024 });
      expect(res.valid).toBe(true);
      expect(res.mimeType).toBe(item.expectedMime);
    }
  });

  it("allows 0-byte folder markers ending with slash or directory MIME type", () => {
    expect(
      validateUploadFile({ name: "assets/images/", type: "", size: 0 })
    ).toEqual({ valid: true, mimeType: "application/x-directory" });

    expect(
      validateUploadFile({ name: "folder", type: "application/x-directory", size: 0 })
    ).toEqual({ valid: true, mimeType: "application/x-directory" });
  });

  it("rejects unsupported or potentially dangerous file extensions", () => {
    for (const name of ["malware.exe", "script.sh", "page.html", "archive.zip"]) {
      const res = validateUploadFile({ name, type: "application/octet-stream", size: 100 });
      expect(res.valid).toBe(false);
      expect(res.error).toContain("is not a supported file type");
    }
  });

  it("enforces file size limits per type", () => {
    const MB = 1024 * 1024;
    const oversizedTxt = validateUploadFile({
      name: "huge.txt",
      type: "text/plain",
      size: 11 * MB,
    });
    expect(oversizedTxt.valid).toBe(false);
    expect(oversizedTxt.error).toContain("10MB");

    const validMp4 = validateUploadFile({
      name: "clip.mp4",
      type: "video/mp4",
      size: 100 * MB,
    });
    expect(validMp4.valid).toBe(true);
  });
});
