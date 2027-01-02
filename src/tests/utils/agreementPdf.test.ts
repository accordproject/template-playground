import { afterEach, describe, expect, it, vi } from "vitest";

const saveMock = vi.fn().mockResolvedValue(undefined);
const fromMock = vi.fn<[HTMLElement], { save: typeof saveMock }>(() => ({ save: saveMock }));
const setMock = vi.fn<[unknown], { from: typeof fromMock }>(() => ({ from: fromMock }));
const html2pdfMock = vi.fn(() => ({ set: setMock }));

vi.mock("html2pdf.js", () => ({
  default: html2pdfMock,
}));

describe("saveAgreementPdf", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("renders a borderless, light-themed element without the nd-preview-page card class", async () => {
    const { saveAgreementPdf } = await import("../../utils/agreementPdf");
    await saveAgreementPdf("<p>Agreement body</p>", "custom.pdf");

    expect(setMock).toHaveBeenCalledWith(
      expect.objectContaining({
        filename: "custom.pdf",
      }),
    );
    expect(fromMock).toHaveBeenCalledTimes(1);
    const page = fromMock.mock.calls[0][0];
    expect(page.className).toBe("");
    expect(page.style.borderWidth).toBe("0px");
    expect(page.style.boxShadow).toBe("none");
    expect(page.style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(page.style.color).toBe("rgb(0, 0, 0)");
    expect(page.innerHTML).toBe("<p>Agreement body</p>");
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it("sanitizes unsafe HTML before passing the element to html2pdf", async () => {
    const { saveAgreementPdf } = await import("../../utils/agreementPdf");
    await saveAgreementPdf('<p>Safe</p><script>alert(1)</script><img src="x" onerror="alert(2)">');

    const page = fromMock.mock.calls[0][0];
    expect(page.querySelector("script")).toBeNull();
    expect(page.querySelector("img")?.getAttribute("onerror")).toBeNull();
    expect(page.innerHTML).toContain("<p>Safe</p>");
  });
});
