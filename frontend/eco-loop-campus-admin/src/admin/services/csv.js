export function buildCsvContent(rows) {
  const rowList = Array.isArray(rows) ? rows : [];
  const safeRows = rowList.length ? rowList : [{ empty: "Không có dữ liệu" }];
  const headers = Object.keys(safeRows[0]);
  // Ô chữ bắt đầu bằng = + - @ được thêm dấu nháy để bảng tính không hiểu thành công thức.
  const safeText = value => (typeof value === "string" && /^\s*[=+\-@]/.test(value) ? `'${value}` : String(value ?? ""));
  const escapeCell = value => `"${safeText(value).replace(/"/g, '""')}"`;
  return [headers.join(","), ...safeRows.map(row => headers.map(header => escapeCell(row[header])).join(","))].join("\n");
}

export function downloadCsv(filename, rows) {
  const csv = buildCsvContent(rows);
  // BOM giúp Excel nhận đúng UTF-8, không lỗi dấu tiếng Việt.
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
