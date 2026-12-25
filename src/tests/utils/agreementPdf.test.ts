import { beforeEach, describe, expect, it, vi } from "vitest";
import { AGREEMENT_PDF_FILE, saveAgreementPdf } from "../../utils/agreementPdf";

const html2pdf = vi.hoisted(() => {
  const chain = { set: vi.fn(), from: vi.fn(), save: vi.fn() };
  chain.set.mockReturnValue(chain);
  chain.from.mockReturnValue(chain);
  chain.save.mockResolvedValue(undefined);
  return { chain, factory: vi.fn(() => chain) };
});
vi.mock("html2pdf.js", () => ({ default: html2pdf.factory }));

const savedPage = () => (html2pdf.chain.from.mock.calls as unknown[][])[0][0] as HTMLElement;

describe("saveAgreementPdf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sanitises the agreement before adding it to the PDF container", async () => {
    await saveAgreementPdf(
      '<p>Terms</p><script>alert("blocked")</script><img src="https://example.com/agreement.png" onerror="alert(1)">',
    );

    const page = savedPage();
    expect(page.innerHTML).toContain("Terms");
    expect(page.querySelector("script")).toBeNull();
    const image = page.querySelector("img");
    expect(image).not.toBeNull();
    expect(image!.hasAttribute("onerror")).toBe(false);
  });

  it("uses agreement.pdf and the configured PDF options by default", async () => {
    expect(AGREEMENT_PDF_FILE).toBe("agreement.pdf");

    await saveAgreementPdf("<p>Terms</p>");

    expect(html2pdf.chain.set).toHaveBeenCalledWith({
      margin: 10,
      filename: "agreement.pdf",
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
    });
  });

  it("passes a custom filename to html2pdf", async () => {
    await saveAgreementPdf("<p>Terms</p>", "consulting-agreement.pdf");

    expect(html2pdf.chain.set).toHaveBeenCalledWith(
      expect.objectContaining({ filename: "consulting-agreement.pdf" }),
    );
  });

  it("builds a light-theme page and saves it after setting the options", async () => {
    await saveAgreementPdf("<p>Terms</p>");

    const page = savedPage();
    expect(page.tagName).toBe("DIV");
    expect(page.className).toBe("nd-preview-page");
    expect(page.style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(page.style.color).toBe("rgb(0, 0, 0)");
    expect(page.style.padding).toBe("16px");
    expect(html2pdf.factory).toHaveBeenCalledWith();
    expect(html2pdf.chain.from).toHaveBeenCalledWith(page);
    expect(html2pdf.chain.save).toHaveBeenCalledTimes(1);

    const [setOrder] = html2pdf.chain.set.mock.invocationCallOrder;
    const [fromOrder] = html2pdf.chain.from.mock.invocationCallOrder;
    const [saveOrder] = html2pdf.chain.save.mock.invocationCallOrder;
    expect(setOrder).toBeLessThan(fromOrder);
    expect(fromOrder).toBeLessThan(saveOrder);
  });
});
