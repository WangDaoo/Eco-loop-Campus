import React, { useEffect, useRef, useState } from "react";

function formatCellValue(value) {
  if (React.isValidElement(value)) return value;
  if (value === null || value === undefined || value === "") return "-";
  if (Array.isArray(value)) return value.map(item => formatCellValue(item)).join(", ");
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch (error) {
      return String(value);
    }
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  return value;
}

/**
 * Trên điện thoại mỗi dòng gập thành một thẻ, nhãn lấy từ `data-label`.
 * Bảng ít cột vừa màn hình hẹp thì đặt `compact` để giữ nguyên dạng bảng.
 */
export default function DataTable({ columns, rows, emptyText = "Không có dữ liệu", loading = false, compact = false }) {
  const safeColumns = Array.isArray(columns) ? columns : [];
  const safeRows = Array.isArray(rows) ? rows : [];
  const wrapRef = useRef(null);
  const [colScrolled, setColScrolled] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const handler = () => setColScrolled(wrap.scrollLeft > 0);
    wrap.addEventListener("scroll", handler, { passive: true });
    return () => wrap.removeEventListener("scroll", handler);
  }, []);

  return (
    <div ref={wrapRef} className={`eg-table-wrap${colScrolled ? " is-col-scrolled" : ""}`}>
      <table className={compact ? "eg-table is-compact" : "eg-table"} aria-busy={loading || undefined}>
        <thead>
          <tr>
            {safeColumns.map(column => (
              <th key={column.key} scope="col" className={column.className}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {safeRows.length ? safeRows.map((row, rowIndex) => (
            <tr key={row.id || rowIndex}>
              {safeColumns.map(column => (
                <td key={column.key} className={column.className} data-label={column.label || undefined}>{column.render ? column.render(row) : formatCellValue(row[column.key])}</td>
              ))}
            </tr>
          )) : loading ? [0, 1, 2, 3].map(index => (
            <tr key={`loading-${index}`} aria-hidden="true">
              {safeColumns.map(column => <td key={column.key}><span className="eg-skeleton" /></td>)}
            </tr>
          )) : (
            <tr>
              <td colSpan={Math.max(safeColumns.length, 1)} className="eg-empty-cell">{emptyText}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
