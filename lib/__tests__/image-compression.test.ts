import { describe, it, expect } from "vitest";
import {
  isConvertibleImage,
  replaceExtensionWithWebp,
} from "@/lib/image-compression";

describe("isConvertibleImage", () => {
  it("returns true for raster image formats", () => {
    expect(isConvertibleImage({ name: "a.jpg", type: "image/jpeg" })).toBe(true);
    expect(isConvertibleImage({ name: "b.JPEG", type: "" })).toBe(true);
    expect(isConvertibleImage({ name: "c.png", type: "image/png" })).toBe(true);
    expect(isConvertibleImage({ name: "d.webp", type: "image/webp" })).toBe(true);
  });

  it("returns false for SVG, GIF, and non-image files", () => {
    expect(isConvertibleImage({ name: "logo.svg", type: "image/svg+xml" })).toBe(false);
    expect(isConvertibleImage({ name: "anim.gif", type: "image/gif" })).toBe(false);
    expect(isConvertibleImage({ name: "doc.pdf", type: "application/pdf" })).toBe(false);
    expect(isConvertibleImage({ name: "notes.md", type: "text/markdown" })).toBe(false);
  });
});

describe("replaceExtensionWithWebp", () => {
  it("replaces raster image extensions case-insensitively", () => {
    expect(replaceExtensionWithWebp("photo.jpg")).toBe("photo.webp");
    expect(replaceExtensionWithWebp("folder/BANNER.PNG")).toBe("folder/BANNER.webp");
    expect(replaceExtensionWithWebp("pic.jpeg")).toBe("pic.webp");
    expect(replaceExtensionWithWebp("already.webp")).toBe("already.webp");
  });

  it("appends .webp when no raster extension is present", () => {
    expect(replaceExtensionWithWebp("avatar")).toBe("avatar.webp");
  });
});
