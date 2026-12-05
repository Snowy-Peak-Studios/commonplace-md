// Locally bundled HTML-to-PDF rendering; no note text or images are uploaded.
import { preparePrintView, clearPrintView } from "./print.js";

export async function exportPdf({ preview, title, isCurrent, drawDiagram }) {
  if (document.getElementById("print-note")) throw Error("Another export is running. Wait for it to finish.");
  let wrapper, overlay;
  try {
    const root = await preparePrintView({ preview, title, isCurrent, drawDiagram });
    root.classList.add("pdf-copy"); root.style.display = "block";
    wrapper = document.createElement("div");
    Object.assign(wrapper.style, { position: "fixed", left: "-100000px", top: "0", width: "178mm", pointerEvents: "none" });
    document.body.append(wrapper); wrapper.append(root);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const width = root.getBoundingClientRect().width, height = root.scrollHeight;
    const scale = Math.min(2, Math.sqrt(10000000 / (width * height)));
    if (!width || !height || height > 14000 || scale < 1) throw Error("This note is too long for direct PDF export. Export smaller sections instead.");
    const html2pdf = (await import("../vendor/pdf-export.js")).default;
    if (!isCurrent()) throw Error("The page changed. Export the current page again.");
    const worker = html2pdf().set({ margin: 16, enableLinks: true,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale, backgroundColor: "#ffffff", logging: false, useCORS: false, scrollX: 0, scrollY: 0 },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait", compress: true },
      pagebreak: { mode: ["css", "legacy"], avoid: ["tr", "img", ".callout", ".mermaid-diagram"] },
    }).from(root).toContainer();
    overlay = await worker.get("overlay");
    const blob = await worker.toPdf().outputPdf("blob");
    if (!blob?.size) throw Error("The PDF could not be created. Try a smaller note.");
    if (!isCurrent()) throw Error("The page changed. Export the current page again.");
    return blob;
  } finally { overlay?.remove(); clearPrintView(); wrapper?.remove(); }
}
