function extractPositiveInt(value) {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const num = Number(raw);
    return Number.isInteger(num) && num >= 1 ? String(num) : null;
  }
  const embedded = raw.match(/^(?:table|t)[\s:#_-]*(\d+)$/i);
  if (embedded) {
    const num = Number(embedded[1]);
    return Number.isInteger(num) && num >= 1 ? String(num) : null;
  }
  return null;
}

function parseUrlParams(text) {
  const candidates = [text];
  // Support hash-routed URLs like https://host/#/menu?table=2&token=...
  const hashIdx = text.indexOf('#');
  if (hashIdx !== -1) {
    candidates.push(text.slice(hashIdx + 1));
  }

  for (const candidate of candidates) {
    try {
      const normalized = /^(https?:|dineflow:)\/\//i.test(candidate)
        ? candidate
        : `http://localhost/${candidate.replace(/^\/+/, '')}`;
      const url = new URL(normalized);

      const tableRaw =
        url.searchParams.get('table') ??
        url.searchParams.get('tableNumber') ??
        url.searchParams.get('table_number') ??
        url.searchParams.get('tableNo');
      const tableIdRaw =
        url.searchParams.get('tableId') ??
        url.searchParams.get('table_id') ??
        url.searchParams.get('id') ??
        '';
      const tokenRaw =
        url.searchParams.get('token') ??
        url.searchParams.get('qrToken') ??
        url.searchParams.get('qr_token') ??
        '';

      const tableNumber = extractPositiveInt(tableRaw);
      const tableId = String(tableIdRaw || '').trim();
      const token = String(tokenRaw || '').trim();

      if (tableRaw !== null && !tableNumber) {
        return { valid: false, error: 'Invalid table number inside QR code.' };
      }

      if (tableNumber || /^[a-f0-9]{24}$/i.test(tableId)) {
        return { valid: true, tableNumber: tableNumber || '', tableId, token };
      }

      // Path-style URLs: /menu/table/2, /table/2, /tables/2
      const pathMatch = url.pathname.match(/\/(?:menu\/)?tables?\/(\d+)\/?$/i);
      if (pathMatch) {
        const pathNum = extractPositiveInt(pathMatch[1]);
        if (pathNum) {
          return { valid: true, tableNumber: pathNum, tableId, token };
        }
      }
    } catch {
      // ignore and try next candidate
    }
  }
  return null;
}

export function parseTableQrPayload(rawValue) {
  const text = String(rawValue || '').trim();
  if (!text) {
    return { valid: false, error: 'Empty QR code detected. Please scan a valid restaurant table QR code.' };
  }

  // 1. JSON payload: { tableId / _id / id, tableNumber / table / tableNo, token / qrToken }
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      const tableNumber = extractPositiveInt(
        parsed.tableNumber ?? parsed.table ?? parsed.table_number ?? parsed.tableNo
      );
      const tableId = String(parsed.tableId ?? parsed.table_id ?? parsed._id ?? parsed.id ?? '').trim();
      const token = String(parsed.token ?? parsed.qrToken ?? parsed.qr_token ?? '').trim();
      if (tableNumber || /^[a-f0-9]{24}$/i.test(tableId)) {
        return { valid: true, tableNumber: tableNumber || '', tableId, token };
      }
    } catch {
      // fall through
    }
  }

  // 2. URL or query-string style payload
  if (
    /^(https?:|dineflow:)\/\//i.test(text) ||
    text.startsWith('/') ||
    /(?:^|[?&/])(table|tableNumber|table_number|tableNo|tableId|table_id)=/i.test(text) ||
    /\/(?:menu\/)?tables?\/\d+/i.test(text)
  ) {
    const urlResult = parseUrlParams(text);
    if (urlResult) return urlResult;
  }

  // 3. Explicit DineFlow / Table label strings:
  //    "table:3", "TABLE-3", "DineFlow Table #3", "Table #3 · Indoor (4 seats)", "dineflow:table:3", "DF-T3"
  const labelMatch =
    text.match(/^(?:dineflow[\s:_-]*)?(?:table|tbl)[\s:#_-]*(\d+)(?:\b.*)?$/i) ||
    text.match(/^(?:df[\s:_-]*)?t[\s:#_-]*(\d+)$/i);
  if (labelMatch) {
    const num = extractPositiveInt(labelMatch[1]);
    if (num) {
      return { valid: true, tableNumber: num, tableId: '', token: '' };
    }
  }

  // 4. Direct MongoDB Table ObjectId (24 hex chars) or DineFlow qrToken (12 hex chars)
  //    Always validated against the database on the backend.
  if (/^[a-f0-9]{24}$/i.test(text)) {
    return { valid: true, tableNumber: '', tableId: text, token: '' };
  }
  if (/^[a-f0-9]{12}$/i.test(text)) {
    return { valid: true, tableNumber: '', tableId: '', token: text };
  }

  return {
    valid: false,
    error: 'Invalid QR code. Please scan a valid DineFlow restaurant table QR code or select a table manually.',
  };
}
