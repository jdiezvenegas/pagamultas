/**
 * Extracts likely receipt total from OCR text in Spanish/European receipts.
 * Handles formats like: "TOTAL 48,50 €", "IMPORTE A PAGAR: 120.40", "TOTAL EUR 19,90".
 */
export function extractTotalFromReceiptText(rawText: string): {
  total: number | null;
  candidates: number[];
} {
  if (!rawText || !rawText.trim()) {
    return { total: null, candidates: [] };
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const moneyRegex = /(\d{1,5}[.,]\d{2})(?:\s*(?:€|eur|usd|\$|£))?/gi;
  const keywordRegex =
    /(total\s*a\s*pagar|total\s*eur|total\s*ticket|importe\s*total|gran\s*total|total|importe|a\s*pagar|tarjeta|efectivo)/i;
  const ignoreLineRegex = /(iva|base\s*imponible|descuento|cambio|nif|cif|tel|fecha|hora)/i;

  const prioritized: number[] = [];
  const allAmounts: number[] = [];

  for (const line of lines) {
    const matches = Array.from(line.matchAll(moneyRegex));
    if (matches.length === 0) continue;

    const lineAmounts = matches
      .map((m) => parseFloat(m[1].replace(',', '.')))
      .filter((n) => !Number.isNaN(n) && n > 0 && n < 100000);

    if (lineAmounts.length === 0) continue;
    allAmounts.push(...lineAmounts);

    if (keywordRegex.test(line) && !ignoreLineRegex.test(line)) {
      prioritized.push(lineAmounts[lineAmounts.length - 1]);
    }
  }

  const uniqueCandidates = Array.from(new Set(allAmounts)).sort((a, b) => b - a);
  const total =
    prioritized.length > 0
      ? prioritized[prioritized.length - 1]
      : uniqueCandidates.length > 0
        ? uniqueCandidates[0]
        : null;

  return { total, candidates: uniqueCandidates.slice(0, 6) };
}

export async function recognizeReceiptImage(
  imageSource: File | string,
  onProgress?: (progress: number) => void
): Promise<{ rawText: string; total: number | null; candidates: number[] }> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('spa', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const result = await worker.recognize(imageSource);
    const rawText = result.data.text ?? '';
    const extracted = extractTotalFromReceiptText(rawText);
    return {
      rawText,
      total: extracted.total,
      candidates: extracted.candidates,
    };
  } finally {
    await worker.terminate();
  }
}
