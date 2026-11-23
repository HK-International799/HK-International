/**
 * annotationRender.js
 *
 * Shared layout rules for the "text" and "mark" document annotations.
 *
 * The on-screen overlay (DocumentAnnotator) and the burned-in PDF export both
 * call into this module so that what the reviewer sees is what gets exported
 * (WYSIWYG). Every size is expressed relative to the rendered page WIDTH:
 *
 *     fontPx = pageWidth * FONT_REL
 *
 * where pageWidth is CSS px on screen and PDF points in the export. Line
 * breaks are computed once at a fixed reference width (REF_W) so they are
 * identical at every zoom level and in the export.
 *
 * Anchors (also documented in LEARNER_APP_HANDOFF.md):
 *   - text: (xPct, yPct) is the box's TOP-LEFT corner. If the box would run
 *           past the right edge it is shifted left (see textBoxLeftPct).
 *   - mark: (xPct, yPct) is the badge CENTRE.
 */

export const FONT_REL = 0.02;
export const FONT_FAMILY =
  '"Segoe UI", "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", Mangal, Arial, Helvetica, sans-serif';

export const PEN_RED = "#dc2626";
export const TEXT_COLOR = "#991b1b";
export const TEXT_BG = "rgba(254, 249, 195, 0.9)"; // light yellow, semi-opaque
export const MARK_BG = "rgba(255, 255, 255, 0.92)";

export const TEXT_DEFAULT_WPCT = 28;
export const TEXT_MIN_WPCT = 10;
export const TEXT_MAX_WPCT = 90;
export const TEXT_MAX_LEN = 2000;

// All of these are multiples of fontPx.
export const TEXT_LINE_HEIGHT = 1.3;
export const TEXT_PAD = 0.45;
export const TEXT_BORDER = 0.1;
export const TEXT_RADIUS = 0.35;
export const MARK_FONT = 1.3;
export const MARK_HEIGHT = 2.1;
export const MARK_PAD_X = 0.55;
export const MARK_BORDER = 0.14;

const REF_W = 1000; // reference page width used for line breaking
const REF_FONT = REF_W * FONT_REL;

export const FEEDBACK_TYPES = ["text", "mark"];
export const isFeedbackType = (t) => FEEDBACK_TYPES.includes(t);

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export const roundHalf = (n) => Math.round(Number(n) * 2) / 2;

/** "7", "7.5" — never "7.0". */
export const fmtMarks = (n) =>
  Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);

export const markLabel = (marks, maxMarks) =>
  Number(maxMarks) > 0 ? `${fmtMarks(marks)}/${fmtMarks(Number(maxMarks))}` : fmtMarks(marks);

export const effectiveWPct = (wPct) =>
  clamp(Number(wPct) > 0 ? Number(wPct) : TEXT_DEFAULT_WPCT, TEXT_MIN_WPCT, TEXT_MAX_WPCT);

/** Left edge in % of page width, shifted so the box never overflows right. */
export const textBoxLeftPct = (xPct, wPct) =>
  clamp(Number(xPct) || 0, 0, 100 - effectiveWPct(wPct));

// ─── Text measurement (browser canvas) ───────────────────────────────────────
let _measureCtx = null;
const measureCtx = () => {
  if (_measureCtx) return _measureCtx;
  if (typeof document === "undefined") return null;
  _measureCtx = document.createElement("canvas").getContext("2d");
  return _measureCtx;
};

/** Width of `text` at `sizePx` (falls back to a rough estimate without canvas). */
export const measureText = (text, sizePx, weight = 400) => {
  const ctx = measureCtx();
  if (!ctx) return String(text).length * sizePx * 0.55;
  ctx.font = `${weight} ${sizePx}px ${FONT_FAMILY}`;
  return ctx.measureText(String(text)).width;
};

const graphemes = (s) => {
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(seg.segment(s), (x) => x.segment);
  }
  return Array.from(s);
};

/**
 * Greedy word wrap. `measure(str)` returns the width in the same unit as
 * `maxW`. Explicit newlines are honoured; over-long words break by grapheme
 * (so Devanagari conjuncts / combining marks are never split).
 */
export const wrapLines = (text, maxW, measure) => {
  const out = [];
  for (const para of String(text ?? "").split(/\r?\n/)) {
    const words = para.split(/[ \t]+/).filter((w) => w !== "");
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const trial = line ? `${line} ${word}` : word;
      if (measure(trial) <= maxW) {
        line = trial;
        continue;
      }
      if (line) out.push(line);
      if (measure(word) <= maxW) {
        line = word;
        continue;
      }
      // break an over-long word
      line = "";
      for (const g of graphemes(word)) {
        if (line && measure(line + g) > maxW) {
          out.push(line);
          line = g;
        } else line += g;
      }
    }
    out.push(line);
  }
  return out.length ? out : [""];
};

const _lineCache = new Map();
/** Line breaks for a text box — identical at every zoom level. */
export const textBoxLines = (text, wPct) => {
  const w = effectiveWPct(wPct);
  const key = `${w}\u0000${text}`;
  const hit = _lineCache.get(key);
  if (hit) return hit;
  const boxW = (w / 100) * REF_W;
  // 3% slack absorbs tiny hinting differences between canvas and CSS text.
  const inner = (boxW - 2 * (TEXT_PAD + TEXT_BORDER) * REF_FONT) * 0.97;
  const lines = wrapLines(text, inner, (s) => measureText(s, REF_FONT));
  if (_lineCache.size > 500) _lineCache.clear();
  _lineCache.set(key, lines);
  return lines;
};

/**
 * Geometry of a text box on a page `pageW` wide (CSS px or PDF pt).
 * Returns left/top (top-left corner) and size in the same unit.
 */
export const textBoxGeometry = (ann, pageW, pageH) => {
  const fontPx = pageW * FONT_REL;
  const lines = textBoxLines(ann.text || "", ann.wPct);
  const wPct = effectiveWPct(ann.wPct);
  const pad = TEXT_PAD * fontPx;
  const border = Math.max(0.75, TEXT_BORDER * fontPx);
  const lineH = TEXT_LINE_HEIGHT * fontPx;
  return {
    fontPx,
    lines,
    lineH,
    pad,
    border,
    radius: TEXT_RADIUS * fontPx,
    leftPct: textBoxLeftPct(ann.xPct, ann.wPct),
    wPct,
    left: (textBoxLeftPct(ann.xPct, ann.wPct) / 100) * pageW,
    top: ((Number(ann.yPct) || 0) / 100) * pageH,
    width: (wPct / 100) * pageW,
    height: lines.length * lineH + 2 * (pad + border),
  };
};

/** Geometry of a mark badge (centre-anchored) on a page `pageW` wide. */
export const markGeometry = (ann, maxMarks, pageW, pageH) => {
  const fontPx = pageW * FONT_REL;
  const label = markLabel(Number(ann.marks) || 0, maxMarks);
  const markFont = MARK_FONT * fontPx;
  // Measure at reference size, then scale — keeps width zoom-independent.
  const textW = measureText(label, MARK_FONT * REF_FONT, 700) * (pageW / REF_W);
  const height = MARK_HEIGHT * fontPx;
  const width = Math.max(height, textW + 2 * MARK_PAD_X * fontPx);
  return {
    label,
    fontPx,
    markFont,
    border: Math.max(1, MARK_BORDER * fontPx),
    width,
    height,
    cx: ((Number(ann.xPct) || 0) / 100) * pageW,
    cy: ((Number(ann.yPct) || 0) / 100) * pageH,
  };
};

// ─── Draft validation (editor + flush on close) ──────────────────────────────
/**
 * Validates an editor draft. Returns { ok:true, value } with the cleaned
 * annotation, or { ok:false, error }.
 */
export const validateDraft = (draft, maxMarks) => {
  if (!draft) return { ok: false, error: "Nothing to save" };
  if (draft.type === "text") {
    const text = String(draft.text ?? "").trim().slice(0, TEXT_MAX_LEN);
    if (!text) return { ok: false, error: "Type some feedback first" };
    return {
      ok: true,
      value: { ...draft, text, wPct: effectiveWPct(draft.wPct), marks: null },
    };
  }
  if (draft.type === "mark") {
    const raw = draft.marks;
    if (raw === "" || raw === null || raw === undefined)
      return { ok: false, error: "Enter a mark" };
    const n = Number(raw);
    if (!Number.isFinite(n)) return { ok: false, error: "Enter a number" };
    if (n < 0) return { ok: false, error: "Mark cannot be negative" };
    const marks = roundHalf(n);
    if (Number(maxMarks) > 0 && marks > Number(maxMarks))
      return { ok: false, error: `Mark cannot exceed ${fmtMarks(Number(maxMarks))}` };
    return { ok: true, value: { ...draft, marks, text: "", wPct: null } };
  }
  return { ok: true, value: draft };
};

// ─── PDF coordinate mapping ──────────────────────────────────────────────────
/**
 * Map a point given in DISPLAY space (origin top-left of the page as a viewer
 * shows it, i.e. after /Rotate is applied, units = PDF points) to PDF user
 * space, honouring the CropBox offset and the page rotation.
 *
 * @param {number} rot  page rotation, one of 0/90/180/270 (clockwise)
 * @param {{x,y,width,height}} box  the page CropBox
 */
export const displayToUser = (rot, box, dx, dy) => {
  const { x: bx, y: by, width: bw, height: bh } = box;
  const DW = rot % 180 === 0 ? bw : bh;
  const DH = rot % 180 === 0 ? bh : bw;
  const u = dx / DW;
  const v = dy / DH;
  switch (rot) {
    case 90:
      return { x: bx + v * bw, y: by + u * bh };
    case 180:
      return { x: bx + (1 - u) * bw, y: by + v * bh };
    case 270:
      return { x: bx + (1 - v) * bw, y: by + (1 - u) * bh };
    default:
      return { x: bx + u * bw, y: by + (1 - v) * bh };
  }
};

export const normalizeRotation = (angle) => {
  const r = ((Math.round(Number(angle) / 90) * 90) % 360 + 360) % 360;
  return r;
};

/**
 * Wrap a pdf-lib page with helpers that work in display space.
 * drawUpright(img, left, top, w, h) places an image so it appears upright
 * with its top-left corner at (left, top) in the viewer.
 */
export const pageMapper = (page, degrees) => {
  const box = page.getCropBox();
  const rot = normalizeRotation(page.getRotation()?.angle || 0);
  const DW = rot % 180 === 0 ? box.width : box.height;
  const DH = rot % 180 === 0 ? box.height : box.width;
  const toUser = (dx, dy) => displayToUser(rot, box, dx, dy);
  const drawUpright = (img, left, top, w, h, extra = {}) => {
    // Image origin is its bottom-left corner; pdf-lib rotates CCW around it,
    // which cancels the viewer's CW /Rotate.
    const o = toUser(left, top + h);
    page.drawImage(img, {
      x: o.x,
      y: o.y,
      width: w,
      height: h,
      rotate: degrees(rot),
      ...extra,
    });
  };
  return { rot, box, DW, DH, toUser, drawUpright };
};

// ─── Canvas rasterisers (export) ─────────────────────────────────────────────
export const EXPORT_DPR = 3;

const roundRectPath = (ctx, x, y, w, h, r) => {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
};

export const canvasToPngBytes = async (canvas) => {
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
};

const newCanvas = (w, h, dpr) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w * dpr));
  c.height = Math.max(1, Math.ceil(h * dpr));
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  return { c, ctx };
};

/** Rasterise a text box (geometry from textBoxGeometry in PDF points). */
export const renderTextBoxCanvas = (g, dpr = EXPORT_DPR) => {
  const { c, ctx } = newCanvas(g.width, g.height, dpr);
  const b = g.border;
  roundRectPath(ctx, b / 2, b / 2, g.width - b, g.height - b, g.radius);
  ctx.fillStyle = TEXT_BG;
  ctx.fill();
  ctx.lineWidth = b;
  ctx.strokeStyle = PEN_RED;
  ctx.stroke();
  ctx.fillStyle = TEXT_COLOR;
  ctx.font = `400 ${g.fontPx}px ${FONT_FAMILY}`;
  ctx.textBaseline = "middle";
  g.lines.forEach((ln, i) => {
    ctx.fillText(ln, b + g.pad, b + g.pad + i * g.lineH + g.lineH / 2);
  });
  return c;
};

/** Rasterise a mark badge (geometry from markGeometry in PDF points). */
export const renderMarkCanvas = (g, dpr = EXPORT_DPR) => {
  const { c, ctx } = newCanvas(g.width, g.height, dpr);
  drawMark(ctx, g);
  return c;
};

/**
 * Draw a mark badge into an existing 2D context (already scaled so 1 unit =
 * 1 CSS px / 1 pt). Used by both the on-screen badge and the PDF export.
 */
export const drawMark = (ctx, g) => {
  const b = g.border;
  roundRectPath(ctx, b / 2, b / 2, g.width - b, g.height - b, (g.height - b) / 2);
  ctx.fillStyle = MARK_BG;
  ctx.fill();
  ctx.lineWidth = b;
  ctx.strokeStyle = PEN_RED;
  ctx.stroke();
  ctx.fillStyle = PEN_RED;
  ctx.font = `700 ${g.markFont}px ${FONT_FAMILY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(g.label, g.width / 2, g.height / 2);
};

/** Score stamp "{score} / {max}" sized relative to the page width (pt). */
export const renderScoreStampCanvas = (label, pageW, dpr = EXPORT_DPR) => {
  const font = pageW * FONT_REL * 1.6;
  const padX = font * 0.7;
  const h = font * 2.1;
  const w = measureText(label, font, 700) + 2 * padX;
  const { c, ctx } = newCanvas(w, h, dpr);
  const b = Math.max(1, font * 0.12);
  roundRectPath(ctx, b / 2, b / 2, w - b, h - b, font * 0.35);
  ctx.fillStyle = MARK_BG;
  ctx.fill();
  ctx.lineWidth = b;
  ctx.strokeStyle = PEN_RED;
  ctx.stroke();
  ctx.fillStyle = PEN_RED;
  ctx.font = `700 ${font}px ${FONT_FAMILY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, w / 2, h / 2);
  return { canvas: c, width: w, height: h, margin: pageW * 0.03 };
};

/** Rasterise one line of report text (any script) at `size` pt. */
export const renderTextLineCanvas = (
  text,
  size,
  { bold = false, color = "#1a1a1a", dpr = EXPORT_DPR } = {},
) => {
  const weight = bold ? 700 : 400;
  const w = Math.max(1, measureText(text, size, weight));
  const h = size * 1.35;
  const { c, ctx } = newCanvas(w, h, dpr);
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, h / 2);
  return { canvas: c, width: w, height: h };
};
