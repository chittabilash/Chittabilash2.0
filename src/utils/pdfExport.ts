import { LedgerEntry } from "../types";
import { formatDateTimeBn, formatINR } from "./formatters";

export interface PdfSummaryRow {
  label: string;
  count: number;
  cashSales: number;
  dueCollections: number;
  expenses: number;
  netProfit: number;
  sellerSummary: string;
}

export interface PdfSection {
  title: string;
  rows: PdfSummaryRow[];
}

export interface PdfReportInput {
  filename: string;
  reportTitle: string;
  subtitle: string;
  totals: {
    totalCashIn: number;
    expenses: number;
    netProfit: number;
    count: number;
  };
  sections: PdfSection[];
  entries: LedgerEntry[];
}

const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN = 64;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM_LIMIT = PAGE_H - 76;

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] || "";
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function buildMultiPagePdfFromJpegs(
  pages: Array<{ jpeg: Uint8Array; width: number; height: number }>
): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    cursor += bytes.length;
  };
  const pushStr = (s: string) => pushBytes(encoder.encode(s));

  pushStr("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");

  const pageCount = pages.length;
  const pageObjNums: number[] = [];
  for (let i = 0; i < pageCount; i++) {
    pageObjNums.push(3 + i * 3);
  }

  // Object 1: Catalog
  offsets[1] = cursor;
  pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // Object 2: Pages
  offsets[2] = cursor;
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums
      .map((n) => `${n} 0 R`)
      .join(" ")}] /Count ${pageCount} >>\nendobj\n`
  );

  // Per page: Page obj (3+i*3), Image XObject (4+i*3), Contents stream (5+i*3)
  for (let i = 0; i < pageCount; i++) {
    const pageObj = 3 + i * 3;
    const imgObj = 4 + i * 3;
    const contentObj = 5 + i * 3;
    const page = pages[i];

    offsets[pageObj] = cursor;
    pushStr(
      `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im${i} ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
    );

    offsets[imgObj] = cursor;
    pushStr(
      `${imgObj} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`
    );
    pushBytes(page.jpeg);
    pushStr("\nendstream\nendobj\n");

    const streamStr = `q\n595.28 0 0 841.89 0 0 cm\n/Im${i} Do\nQ\n`;
    const streamBytes = encoder.encode(streamStr);
    offsets[contentObj] = cursor;
    pushStr(
      `${contentObj} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`
    );
    pushBytes(streamBytes);
    pushStr("endstream\nendobj\n");
  }

  const totalObjs = 2 + pageCount * 3;
  const xrefPos = cursor;
  pushStr(`xref\n0 ${totalObjs + 1}\n`);
  pushStr("0000000000 65535 f \n");
  for (let objNum = 1; objNum <= totalObjs; objNum++) {
    const offStr = String(offsets[objNum]).padStart(10, "0");
    pushStr(`${offStr} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`
  );

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export async function exportReportPdf(input: PdfReportInput): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const canvases: HTMLCanvasElement[] = [];

  const createPage = (): {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    y: number;
  } => {
    const canvas = document.createElement("canvas");
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    canvases.push(canvas);
    return { canvas, ctx, y: MARGIN };
  };

  let page = createPage();
  let { ctx, y } = page;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > BOTTOM_LIMIT) {
      page = createPage();
      ctx = page.ctx;
      y = MARGIN;
    }
  };

  const fontSans = "'Hind Siliguri', 'Noto Sans Bengali', sans-serif";
  const fontMono = "'JetBrains Mono', 'Hind Siliguri', monospace";

  // Top Header Banner
  ctx.fillStyle = "#9F1239";
  ctx.fillRect(MARGIN, y, 8, 62);

  ctx.fillStyle = "#1C1917";
  ctx.font = `700 32px ${fontSans}`;
  ctx.fillText("চিত্তবিলাস", MARGIN + 22, y + 30);

  ctx.fillStyle = "#57534E";
  ctx.font = `500 18px ${fontSans}`;
  ctx.fillText(
    `মন ছুঁয়ে যাক প্রতিটি পছন্দ · ${input.reportTitle} · ${input.subtitle}`,
    MARGIN + 22,
    y + 58
  );

  const generatedAt = new Intl.DateTimeFormat("bn-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());
  ctx.fillStyle = "#78716C";
  ctx.font = `400 15px ${fontSans}`;
  ctx.textAlign = "right";
  ctx.fillText(`তারিখ: ${generatedAt}`, PAGE_W - MARGIN, y + 30);
  ctx.textAlign = "left";

  y += 88;

  // KPI Summary Strip
  const kpiW = (CONTENT_W - 36) / 4;
  const kpis = [
    { label: "নগদ + বাকি আদায়", val: formatINR(input.totals.totalCashIn), color: "#1C1917" },
    { label: "মোট দোকান খরচ", val: formatINR(input.totals.expenses), color: "#BE123C" },
    {
      label: "প্রকৃত নিট লাভ",
      val: formatINR(input.totals.netProfit),
      color: input.totals.netProfit >= 0 ? "#15803D" : "#BE123C",
    },
    { label: "মোট লেনদেন", val: `${input.totals.count} টি`, color: "#1C1917" },
  ];

  kpis.forEach((k, idx) => {
    const x = MARGIN + idx * (kpiW + 12);
    ctx.fillStyle = "#FAF9F7";
    ctx.fillRect(x, y, kpiW, 86);
    ctx.strokeStyle = "#E7E5E4";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, kpiW, 86);

    ctx.fillStyle = "#57534E";
    ctx.font = `500 15px ${fontSans}`;
    ctx.fillText(k.label, x + 16, y + 28);

    ctx.fillStyle = k.color;
    ctx.font = `700 24px ${fontMono}`;
    ctx.fillText(k.val, x + 16, y + 64);
  });

  y += 116;

  // Summary Sections (Daily / Weekly / Monthly / Yearly)
  const colX = [
    MARGIN + 12,
    MARGIN + 270,
    MARGIN + 370,
    MARGIN + 520,
    MARGIN + 670,
    MARGIN + 820,
    MARGIN + 960,
  ];

  for (const section of input.sections) {
    ensureSpace(120);
    ctx.fillStyle = "#1C1917";
    ctx.font = `700 21px ${fontSans}`;
    ctx.fillText(section.title, MARGIN, y + 22);
    y += 36;

    // Table Header
    ctx.fillStyle = "#9F1239";
    ctx.fillRect(MARGIN, y, CONTENT_W, 38);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `600 14px ${fontSans}`;
    ctx.fillText("সময়কাল", colX[0], y + 24);
    ctx.fillText("লেনদেন", colX[1], y + 24);
    ctx.fillText("নগদ বিক্রি", colX[2], y + 24);
    ctx.fillText("বাকি আদায়", colX[3], y + 24);
    ctx.fillText("খরচ", colX[4], y + 24);
    ctx.fillText("নিট লাভ", colX[5], y + 24);
    ctx.fillText("বিক্রেতা", colX[6], y + 24);
    y += 38;

    if (section.rows.length === 0) {
      ctx.fillStyle = "#78716C";
      ctx.font = `400 15px ${fontSans}`;
      ctx.fillText("এই বিভাগে কোনো লেনদেন নেই।", MARGIN + 12, y + 28);
      y += 46;
      continue;
    }

    section.rows.forEach((row, idx) => {
      if (y + 38 > BOTTOM_LIMIT) {
        page = createPage();
        ctx = page.ctx;
        y = MARGIN;
        ctx.fillStyle = "#9F1239";
        ctx.fillRect(MARGIN, y, CONTENT_W, 38);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `600 14px ${fontSans}`;
        ctx.fillText("সময়কাল", colX[0], y + 24);
        ctx.fillText("লেনদেন", colX[1], y + 24);
        ctx.fillText("নগদ বিক্রি", colX[2], y + 24);
        ctx.fillText("বাকি আদায়", colX[3], y + 24);
        ctx.fillText("খরচ", colX[4], y + 24);
        ctx.fillText("নিট লাভ", colX[5], y + 24);
        ctx.fillText("বিক্রেতা", colX[6], y + 24);
        y += 38;
      }

      if (idx % 2 === 1) {
        ctx.fillStyle = "#FAF9F7";
        ctx.fillRect(MARGIN, y, CONTENT_W, 36);
      }
      ctx.strokeStyle = "#E7E5E4";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN, y + 36);
      ctx.lineTo(MARGIN + CONTENT_W, y + 36);
      ctx.stroke();

      ctx.fillStyle = "#1C1917";
      ctx.font = `600 14px ${fontSans}`;
      ctx.fillText(truncateTextToWidth(ctx, row.label, 245), colX[0], y + 23);

      ctx.font = `500 14px ${fontMono}`;
      ctx.fillText(`${row.count}`, colX[1], y + 23);
      ctx.fillText(formatINR(row.cashSales), colX[2], y + 23);
      ctx.fillText(formatINR(row.dueCollections), colX[3], y + 23);
      ctx.fillStyle = "#BE123C";
      ctx.fillText(formatINR(row.expenses), colX[4], y + 23);
      ctx.fillStyle = row.netProfit >= 0 ? "#15803D" : "#BE123C";
      ctx.fillText(formatINR(row.netProfit), colX[5], y + 23);

      ctx.fillStyle = "#57534E";
      ctx.font = `400 13px ${fontSans}`;
      ctx.fillText(
        truncateTextToWidth(ctx, row.sellerSummary || "-", 140),
        colX[6],
        y + 23
      );
      y += 36;
    });

    y += 28;
  }

  // Detailed Transactions Section
  if (input.entries.length > 0) {
    ensureSpace(120);
    ctx.fillStyle = "#1C1917";
    ctx.font = `700 21px ${fontSans}`;
    ctx.fillText("বিস্তারিত লেনদেন তালিকা", MARGIN, y + 22);
    y += 36;

    const txColX = [
      MARGIN + 12,
      MARGIN + 205,
      MARGIN + 325,
      MARGIN + 770,
      MARGIN + 985,
    ];

    const drawTxHeader = () => {
      ctx.fillStyle = "#292524";
      ctx.fillRect(MARGIN, y, CONTENT_W, 36);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `600 14px ${fontSans}`;
      ctx.fillText("তারিখ ও সময়", txColX[0], y + 23);
      ctx.fillText("ধরন", txColX[1], y + 23);
      ctx.fillText("বিবরণ (বিক্রেতা)", txColX[2], y + 23);
      ctx.fillText("ক্রেতা / খাত", txColX[3], y + 23);
      ctx.fillText("টাকা", txColX[4], y + 23);
      y += 36;
    };

    drawTxHeader();

    input.entries.slice(0, 200).forEach((e, idx) => {
      if (y + 36 > BOTTOM_LIMIT) {
        page = createPage();
        ctx = page.ctx;
        y = MARGIN;
        drawTxHeader();
      }
      if (idx % 2 === 1) {
        ctx.fillStyle = "#FAF9F7";
        ctx.fillRect(MARGIN, y, CONTENT_W, 34);
      }
      ctx.strokeStyle = "#E7E5E4";
      ctx.beginPath();
      ctx.moveTo(MARGIN, y + 34);
      ctx.lineTo(MARGIN + CONTENT_W, y + 34);
      ctx.stroke();

      const typeLabel =
        e.type === "cash_sale"
          ? "নগদ বিক্রি"
          : e.type === "due_collection"
          ? "বাকি আদায়"
          : "দোকান খরচ";
      const isExpense = e.type === "expense";
      const titleWithSeller = e.soldBy ? `${e.title} (${e.soldBy})` : e.title;

      ctx.fillStyle = "#57534E";
      ctx.font = `400 13px ${fontSans}`;
      ctx.fillText(
        truncateTextToWidth(ctx, formatDateTimeBn(e.date), 180),
        txColX[0],
        y + 22
      );
      ctx.fillStyle = isExpense ? "#BE123C" : "#15803D";
      ctx.font = `600 13px ${fontSans}`;
      ctx.fillText(typeLabel, txColX[1], y + 22);

      ctx.fillStyle = "#1C1917";
      ctx.font = `500 14px ${fontSans}`;
      ctx.fillText(truncateTextToWidth(ctx, titleWithSeller, 430), txColX[2], y + 22);

      ctx.fillStyle = "#57534E";
      ctx.font = `400 13px ${fontSans}`;
      ctx.fillText(truncateTextToWidth(ctx, e.partyOrCategory, 200), txColX[3], y + 22);

      ctx.fillStyle = isExpense ? "#BE123C" : "#15803D";
      ctx.font = `700 14px ${fontMono}`;
      ctx.fillText(
        `${isExpense ? "-" : "+"}${formatINR(e.amount)}`,
        txColX[4],
        y + 22
      );
      y += 34;
    });
  }

  // Page numbers footer
  const totalPages = canvases.length;
  const jpegPages = canvases.map((canvas, idx) => {
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#78716C";
    c.font = `400 14px ${fontSans}`;
    c.textAlign = "center";
    c.fillText(`পৃষ্ঠা ${idx + 1} / ${totalPages}`, PAGE_W / 2, PAGE_H - 32);
    c.textAlign = "left";

    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    return {
      jpeg: dataUrlToUint8Array(dataUrl),
      width: PAGE_W,
      height: PAGE_H,
    };
  });

  const pdfBytes = buildMultiPagePdfFromJpegs(jpegPages);
  const blobBuffer = new ArrayBuffer(pdfBytes.byteLength);
  new Uint8Array(blobBuffer).set(pdfBytes);
  const blob = new Blob([blobBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = input.filename.endsWith(".pdf")
    ? input.filename
    : `${input.filename}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
