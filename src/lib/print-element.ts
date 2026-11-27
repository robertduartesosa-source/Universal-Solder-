export interface PrintableSheetOptions {
  title: string;
  fileName?: string;
  widthIn: number;
  heightIn: number;
  marginIn?: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function captureElementCanvas(element: HTMLElement): Promise<HTMLCanvasElement> {
  const { default: html2canvas } = await import('html2canvas');
  return html2canvas(element, {
    scale: 3,
    backgroundColor: '#FFFFFF',
    useCORS: true,
    logging: false,
  });
}

function computeFittedInches(
  canvasWidth: number,
  canvasHeight: number,
  widthIn: number,
  heightIn: number,
  marginIn: number
) {
  const maxW = Math.max(0.5, widthIn - marginIn * 2);
  const maxH = Math.max(0.5, heightIn - marginIn * 2);
  const ratio = Math.min(maxW / canvasWidth, maxH / canvasHeight);
  return {
    drawW: canvasWidth * ratio,
    drawH: canvasHeight * ratio,
  };
}

/**
 * Exporta únicamente el elemento HTML objetivo (etiqueta o recibo) como PDF exacto.
 */
export async function exportElementToPdf(
  element: HTMLElement,
  options: PrintableSheetOptions
): Promise<void> {
  const marginIn = options.marginIn ?? 0.08;
  const [canvas, { jsPDF }] = await Promise.all([
    captureElementCanvas(element),
    import('jspdf'),
  ]);

  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({
    orientation: options.widthIn > options.heightIn ? 'landscape' : 'portrait',
    unit: 'in',
    format: [options.widthIn, options.heightIn],
  });

  const { drawW, drawH } = computeFittedInches(
    canvas.width,
    canvas.height,
    options.widthIn,
    options.heightIn,
    marginIn
  );
  const offsetX = (options.widthIn - drawW) / 2;

  pdf.addImage(imgData, 'PNG', offsetX, marginIn, drawW, drawH);
  pdf.save(options.fileName || `${options.title}.pdf`);
}

/**
 * Imprime únicamente el elemento objetivo (recibo, etiqueta de garantía o etiqueta UPS),
 * idéntico al PDF generado, mediante un iframe aislado sin mostrar el resto de la página
 * ni verse afectado por modo oscuro o bloqueo de ventanas emergentes.
 */
export async function printElementOnly(
  element: HTMLElement,
  options: PrintableSheetOptions
): Promise<void> {
  const marginIn = options.marginIn ?? 0.08;
  const canvas = await captureElementCanvas(element);
  const imgData = canvas.toDataURL('image/png');
  const { drawW, drawH } = computeFittedInches(
    canvas.width,
    canvas.height,
    options.widthIn,
    options.heightIn,
    marginIn
  );

  // Elimina cualquier frame de impresión anterior
  const existing = document.getElementById('snapfix-isolated-print-frame');
  if (existing) {
    existing.remove();
  }

  const iframe = document.createElement('iframe');
  iframe.id = 'snapfix-isolated-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = '0';

  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  const iframeWin = iframe.contentWindow;
  if (!iframeDoc || !iframeWin) {
    iframe.remove();
    return;
  }

  const safeTitle = escapeHtml(options.title);
  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <style>
      @page {
        size: ${options.widthIn}in ${options.heightIn}in;
        margin: 0;
      }
      * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
      }
      html, body {
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #ffffff;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .sheet {
        width: 100%;
        height: 100%;
        padding: ${marginIn}in;
        display: flex;
        align-items: flex-start;
        justify-content: center;
        overflow: hidden;
        background: #ffffff;
      }
      .sheet img {
        display: block;
        width: ${drawW.toFixed(3)}in;
        height: ${drawH.toFixed(3)}in;
        max-width: 100%;
        max-height: 100%;
        object-fit: contain;
      }
    </style>
  </head>
  <body>
    <div class="sheet">
      <img id="snapfix-print-target" src="${imgData}" alt="${safeTitle}" />
    </div>
  </body>
</html>`;

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  const img = iframeDoc.getElementById('snapfix-print-target') as HTMLImageElement | null;
  if (img) {
    if (!img.complete) {
      await new Promise<void>((resolve) => {
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      });
    }
    if (typeof img.decode === 'function') {
      await img.decode().catch(() => undefined);
    }
  }

  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
  });

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.remove();
      }
    }, 300);
  };

  iframeWin.addEventListener('afterprint', cleanup, { once: true });
  // Respaldo de limpieza si el navegador no dispara afterprint
  window.setTimeout(cleanup, 60_000);

  iframeWin.focus();
  iframeWin.print();
}

export interface PrintableBarcodeTagOptions {
  svgElement: SVGSVGElement;
  title?: string;
  code: string;
  widthIn?: number;
  heightIn?: number;
}

/**
 * Imprime directamente una etiqueta pequeña de código de barras (vector SVG nítido)
 * en un iframe aislado, sin mostrar el resto de la página ni verse afectada por modo oscuro.
 */
export async function printBarcodeTag(
  options: PrintableBarcodeTagOptions
): Promise<void> {
  const widthIn = options.widthIn ?? 2.6;
  const heightIn = options.heightIn ?? 1.35;
  const marginIn = 0.06;

  const clonedSvg = options.svgElement.cloneNode(true) as SVGSVGElement;
  const rawWidth = Number(clonedSvg.getAttribute('width')) || 260;
  const rawHeight = Number(clonedSvg.getAttribute('height')) || 80;
  if (!clonedSvg.getAttribute('viewBox')) {
    clonedSvg.setAttribute('viewBox', `0 0 ${rawWidth} ${rawHeight}`);
  }
  clonedSvg.removeAttribute('width');
  clonedSvg.removeAttribute('height');
  const svgMarkup = new XMLSerializer().serializeToString(clonedSvg);

  const existing = document.getElementById('snapfix-isolated-print-frame');
  if (existing) {
    existing.remove();
  }

  const iframe = document.createElement('iframe');
  iframe.id = 'snapfix-isolated-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = '0';

  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  const iframeWin = iframe.contentWindow;
  if (!iframeDoc || !iframeWin) {
    iframe.remove();
    return;
  }

  const safeTitle = escapeHtml(options.title || options.code);
  const labelHeading = options.title
    ? `<div class="tag-title">${escapeHtml(options.title)}</div>`
    : '';

  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <style>
      @page {
        size: ${widthIn}in ${heightIn}in;
        margin: 0;
      }
      * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
      }
      html, body {
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #ffffff;
        color: #0f172a;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .sheet {
        width: 100%;
        height: 100%;
        padding: ${marginIn}in;
        display: flex;
        align-items: flex-start;
        justify-content: center;
        overflow: hidden;
        background: #ffffff;
      }
      .tag {
        width: ${(widthIn - marginIn * 2).toFixed(3)}in;
        max-width: 100%;
        max-height: 100%;
        border: 1.5px solid #0f172a;
        border-radius: 6px;
        padding: 0.06in 0.08in;
        background: #ffffff;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 3px;
      }
      .tag-title {
        font-size: 7.5pt;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: #0f172a;
        text-align: center;
        line-height: 1.1;
      }
      .tag-svg {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .tag-svg svg {
        display: block;
        width: 100%;
        height: auto;
        max-height: ${(heightIn - marginIn * 2 - 0.3).toFixed(3)}in;
      }
    </style>
  </head>
  <body>
    <div class="sheet">
      <div class="tag">
        ${labelHeading}
        <div class="tag-svg">${svgMarkup}</div>
      </div>
    </div>
  </body>
</html>`;

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
  });

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.remove();
      }
    }, 300);
  };

  iframeWin.addEventListener('afterprint', cleanup, { once: true });
  window.setTimeout(cleanup, 60_000);

  iframeWin.focus();
  iframeWin.print();
}

export interface PrintableDataMatrixTagOptions {
  svgMarkup: string;
  title?: string;
  code: string;
  widthIn?: number;
  heightIn?: number;
}

/**
 * Imprime directamente una etiqueta pequeña Data Matrix ECC200 (vector SVG nítido)
 * con su texto legible debajo, en un iframe aislado sin mostrar el resto de la página.
 */
export async function printDataMatrixTag(
  options: PrintableDataMatrixTagOptions
): Promise<void> {
  const widthIn = options.widthIn ?? 2.0;
  const heightIn = options.heightIn ?? 1.75;
  const marginIn = 0.06;

  const existing = document.getElementById('snapfix-isolated-print-frame');
  if (existing) {
    existing.remove();
  }

  const iframe = document.createElement('iframe');
  iframe.id = 'snapfix-isolated-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = '0';

  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  const iframeWin = iframe.contentWindow;
  if (!iframeDoc || !iframeWin) {
    iframe.remove();
    return;
  }

  const safeTitle = escapeHtml(options.title || options.code);
  const labelHeading = options.title
    ? `<div class="tag-title">${escapeHtml(options.title)}</div>`
    : '';
  const safeCode = escapeHtml(options.code);

  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <style>
      @page {
        size: ${widthIn}in ${heightIn}in;
        margin: 0;
      }
      * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
      }
      html, body {
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #ffffff;
        color: #0f172a;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .sheet {
        width: 100%;
        height: 100%;
        padding: ${marginIn}in;
        display: flex;
        align-items: flex-start;
        justify-content: center;
        overflow: hidden;
        background: #ffffff;
      }
      .tag {
        width: ${(widthIn - marginIn * 2).toFixed(3)}in;
        max-width: 100%;
        max-height: 100%;
        border: 1.5px solid #0f172a;
        border-radius: 6px;
        padding: 0.08in;
        background: #ffffff;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 4px;
      }
      .tag-title {
        font-size: 7pt;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: #0f172a;
        text-align: center;
        line-height: 1.1;
      }
      .tag-svg {
        width: 1.02in;
        height: 1.02in;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .tag-svg svg {
        display: block;
        width: 100%;
        height: 100%;
        shape-rendering: crispEdges;
      }
      .tag-code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 8.5pt;
        font-weight: 800;
        color: #0f172a;
        letter-spacing: 0.04em;
        text-align: center;
      }
    </style>
  </head>
  <body>
    <div class="sheet">
      <div class="tag">
        ${labelHeading}
        <div class="tag-svg">${options.svgMarkup}</div>
        <div class="tag-code">${safeCode}</div>
      </div>
    </div>
  </body>
</html>`;

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
  });

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.remove();
      }
    }, 300);
  };

  iframeWin.addEventListener('afterprint', cleanup, { once: true });
  window.setTimeout(cleanup, 60_000);

  iframeWin.focus();
  iframeWin.print();
}
