import { describe, expect, it } from "vitest";
import { extractUidFromPath, isPdfUpload } from "./onStoryUpload.js";

describe("isPdfUpload", () => {
  it("accepts PDF content types and file extensions", () => {
    expect(isPdfUpload("users/u1/imports/book.bin", "application/pdf")).toBe(true);
    expect(isPdfUpload("users/u1/imports/book.PDF", "")).toBe(true);
    expect(isPdfUpload("users/u1/imports/book.txt", "text/plain")).toBe(false);
  });
});

describe("extractUidFromPath", () => {
  it("extracts uid from user-owned upload paths", () => {
    expect(extractUidFromPath("users/user_1/imports/book.pdf")).toBe("user_1");
    expect(extractUidFromPath("public/book.pdf")).toBeNull();
  });
});
