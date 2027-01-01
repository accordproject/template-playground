import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pdf = vi.hoisted(() => {
  const events: string[] = [];
  const calls: { options?: Record<string, unknown>; source?: HTMLElement } = {};
  const worker = {
    set: (options: Record<string, unknown>) => ((calls.options = options), worker),
    from: (source: HTMLElement) => ((calls.source = source), worker),
    save: vi.fn(() => {
      events.push("save");
      return Promise.resolve();
    }),
  };
  return {
    calls,
    events,
    worker,
    factory: vi.fn(() => {
      events.push("html2pdf");
      return worker;
    }),
  };
});

vi.mock("html2pdf.js", () => ({ default: pdf.factory }));

import { saveAgreementPdf } from "../../utils/agreementPdf";

const originalFontsDescriptor = Object.getOwnPropertyDescriptor(document, "fonts");

describe("saveAgreementPdf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pdf.events.length = 0;
    delete pdf.calls.options;
    delete pdf.calls.source;
    pdf.worker.save.mockImplementation(() => {
      pdf.events.push("save");
      return Promise.resolve();
    });
  });

  afterEach(() => {
    if (originalFontsDescriptor) {
      Object.defineProperty(document, "fonts", originalFontsDescriptor);
    } else {
      Reflect.deleteProperty(document, "fonts");
    }
  });

  it("waits for Rubik and avoids splitting text elements across pages", async () => {
    const load = vi.fn(() => {
      pdf.events.push("font-load");
      return Promise.resolve([]);
    });
    Object.defineProperty(document, "fonts", { configurable: true, value: { load } });

    await saveAgreementPdf('<p>Terms</p><script>alert("x")</script>');

    expect(load).toHaveBeenCalledWith("16px Rubik");
    expect(pdf.events).toEqual(["font-load", "html2pdf", "save"]);
    expect(pdf.calls.options).toMatchObject({
      pagebreak: {
        mode: ["css", "legacy"],
        avoid: ["p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "tr", "img"],
      },
    });
    expect(pdf.calls.source?.innerHTML).toBe("<p>Terms</p>");
  });

  it("exports without waiting when the Font Loading API is unavailable", async () => {
    Object.defineProperty(document, "fonts", { configurable: true, value: undefined });

    await saveAgreementPdf("<p>Terms</p>");

    expect(pdf.factory).toHaveBeenCalledOnce();
    expect(pdf.calls.source?.innerHTML).toBe("<p>Terms</p>");
  });

  it("does not start PDF generation when the font load fails", async () => {
    const load = vi.fn().mockRejectedValue(new Error("font load failed"));
    Object.defineProperty(document, "fonts", { configurable: true, value: { load } });

    await expect(saveAgreementPdf("<p>Terms</p>")).rejects.toThrow("font load failed");

    expect(pdf.factory).not.toHaveBeenCalled();
  });

  it.each(["", " \n\t"])("exports empty-like HTML unchanged: %j", async (html) => {
    Object.defineProperty(document, "fonts", { configurable: true, value: undefined });

    await saveAgreementPdf(html);

    expect(pdf.calls.source?.innerHTML).toBe(html);
    expect(pdf.worker.save).toHaveBeenCalledOnce();
  });

  it("propagates a PDF save failure without attaching the temporary page to the document", async () => {
    Object.defineProperty(document, "fonts", { configurable: true, value: undefined });
    pdf.worker.save.mockRejectedValueOnce(new Error("PDF save failed"));

    await expect(saveAgreementPdf("<p>Terms</p>")).rejects.toThrow("PDF save failed");

    const page = pdf.calls.source;
    expect(page).toBeDefined();
    expect(page?.parentNode).toBeNull();
    expect(page?.isConnected).toBe(false);
    expect(document.querySelector(".nd-preview-page")).toBeNull();
  });
});
