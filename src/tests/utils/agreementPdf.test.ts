import { beforeEach, describe, expect, it, vi } from "vitest";
import { AGREEMENT_PDF_FILE, saveAgreementPdf } from "../../utils/agreementPdf";

const saveMock = vi.fn<[], Promise<void>>();
const fromMock = vi.fn<[HTMLElement], { save: typeof saveMock }>();
const setMock = vi.fn<[unknown], { from: typeof fromMock }>();
const html2pdfMock = vi.fn(() => ({ set: setMock }));

vi.mock("html2pdf.js", () => ({
  default: html2pdfMock,
}));

describe("saveAgreementPdf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveMock.mockResolvedValue(undefined);
    fromMock.mockReturnValue({ save: saveMock });
    setMock.mockReturnValue({ from: fromMock });
  });

  it("exports sanitized HTML using default filename and A4 PDF options", async () => {
    await saveAgreementPdf("<h1>Agreement</h1><p>Hello world</p>");

    expect(html2pdfMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledWith({
      margin: 10,
      filename: AGREEMENT_PDF_FILE,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
    });

    expect(fromMock).toHaveBeenCalledTimes(1);
    const container = fromMock.mock.calls[0][0];
    expect(container).toBeInstanceOf(HTMLDivElement);
    expect(container.className).toBe("nd-preview-page");
    expect(container.style.background).toBe("rgb(255, 255, 255)");
    expect(container.style.color).toBe("rgb(0, 0, 0)");
    expect(container.style.padding).toBe("16px");
    expect(container.innerHTML).toBe("<h1>Agreement</h1><p>Hello world</p>");
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it("uses a custom filename when provided", async () => {
    await saveAgreementPdf("<p>Custom</p>", "custom-contract.pdf");

    expect(setMock).toHaveBeenCalledWith(
      expect.objectContaining({
        filename: "custom-contract.pdf",
      })
    );
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it("sanitizes dangerous HTML with DOMPurify before rendering", async () => {
    await saveAgreementPdf(
      '<p>Safe content</p><script>alert("xss")</script><img src="x" onerror="alert(1)" />'
    );

    const container = fromMock.mock.calls[0][0];
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("onerror")).toBeNull();
    expect(container.querySelector("p")?.textContent).toBe("Safe content");
  });

  it("propagates errors if PDF saving fails", async () => {
    saveMock.mockRejectedValueOnce(new Error("canvas failure"));

    await expect(saveAgreementPdf("<p>Agreement</p>")).rejects.toThrow("canvas failure");
  });
});
