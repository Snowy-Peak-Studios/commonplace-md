// Locally bundled HTML-to-PDF rendering; no note text or images are uploaded.
import { preparePrintView, clearPrintView } from "./print.js";
import { fitPages, unfitPages, splitWrappedInlines, innerRatio, pageHeight, pdfScale, copyWidth } from "./pdf-pages.js";

const MARGIN = 16;

export async function exportPdf({ preview, title, isCurrent, drawDiagram }) {
  if (document.getElementById("print-note")) throw Error("Another export is running. Wait for it to finish.");
  let wrapper, overlay;
  try {
    const root = await preparePrintView({ preview, title, isCurrent, drawDiagram });
    // The copy has a width of its own, in whole px: html2pdf's container is 178 mm (672.75 px), and the renderer draws
    // ceil(672.75) = 673 px. At that one width the copy is fitted here and laid out the same way in the container.
    root.classList.add("pdf-copy"); root.style.display = "block"; root.style.width = copyWidth(MARGIN) + "px";
    wrapper = document.createElement("div");
    Object.assign(wrapper.style, { position: "fixed", left: "-100000px", top: "0", width: copyWidth(MARGIN) + "px", pointerEvents: "none" });
    document.body.append(wrapper); wrapper.append(root);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    // A code chip or highlight that wraps would be painted as one box over both lines' text: one box per line instead.
    splitWrappedInlines(root);
    const width = wrapper.getBoundingClientRect().width, tooLong = () => Error("This note is too long for direct PDF export. Export smaller sections instead.");
    let height = wrapper.getBoundingClientRect().height, scale = pdfScale(width, height);
    if (!width || !height || height > 14000 || scale < 1) throw tooLong();
    // Page cuts fall between lines. The gaps make the copy taller; if that lowers the scale, fit again at the new page height.
    fitPages(wrapper, pageHeight(width, scale, innerRatio(MARGIN)));
    height = wrapper.getBoundingClientRect().height;
    if (pdfScale(width, height) < scale) {
      scale = pdfScale(width, height);
      if (scale < 1) throw tooLong();
      unfitPages(root); fitPages(wrapper, pageHeight(width, scale, innerRatio(MARGIN)));
    }
    const html2pdf = (await import("../vendor/pdf-export.js")).default;
    if (!isCurrent()) throw Error("The page changed. Export the current page again.");
    const worker = html2pdf().set({ margin: MARGIN, enableLinks: true,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale, backgroundColor: "#ffffff", logging: false, useCORS: false, scrollX: 0, scrollY: 0 },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait", compress: true },
      // The copy is already fitted to pages; html2pdf's own page breaks would move it off its cuts.
      pagebreak: { mode: [] },
    }).from(root).toContainer();
    overlay = await worker.get("overlay");
    const blob = await worker.toPdf().outputPdf("blob");
    if (!blob?.size) throw Error("The PDF could not be created. Try a smaller note.");
    if (!isCurrent()) throw Error("The page changed. Export the current page again.");
    return blob;
  } finally { overlay?.remove(); clearPrintView(); wrapper?.remove(); }
}
