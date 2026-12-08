import { describe, it, expect, afterEach } from "vitest";
import {
  safeGetStorageItem,
  safeSetStorageItem,
  safeRemoveStorageItem,
} from "../../utils/storage";

describe("storage helpers", () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(window, "localStorage");

  afterEach(() => {
    if (originalDescriptor) {
      Object.defineProperty(window, "localStorage", originalDescriptor);
    }
  });

  it("reads, writes, and removes items when localStorage is available", () => {
    const store = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });

    expect(safeGetStorageItem("missing")).toBeNull();
    safeSetStorageItem("theme", "dark");
    expect(safeGetStorageItem("theme")).toBe("dark");
    safeRemoveStorageItem("theme");
    expect(safeGetStorageItem("theme")).toBeNull();
  });

  it("returns null and does not throw when window.localStorage getter throws SecurityError", () => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Access is denied for this document.", "SecurityError");
      },
    });

    expect(safeGetStorageItem("theme")).toBeNull();
    expect(() => safeSetStorageItem("theme", "dark")).not.toThrow();
    expect(() => safeRemoveStorageItem("theme")).not.toThrow();
  });

  it("does not throw when setItem throws QuotaExceededError", () => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: () => null,
        setItem: () => {
          throw new DOMException("Quota exceeded", "QuotaExceededError");
        },
        removeItem: () => {
          throw new DOMException("Blocked", "SecurityError");
        },
      },
    });

    expect(() => safeSetStorageItem("key", "value")).not.toThrow();
    expect(() => safeRemoveStorageItem("key")).not.toThrow();
  });

  it("returns null and does not throw when window.localStorage is undefined", () => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: undefined,
    });

    expect(safeGetStorageItem("theme")).toBeNull();
    expect(() => safeSetStorageItem("theme", "dark")).not.toThrow();
    expect(() => safeRemoveStorageItem("theme")).not.toThrow();
  });
});

