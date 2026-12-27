/** Bỏ dấu và chữ hoa để so khớp khi tìm kiếm: "Nguyễn Đức" thành "nguyen duc". */
export function foldText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Đúng khi mọi từ trong câu tìm đều xuất hiện ở ít nhất một trường. */
export function matchesQuery(query, fields) {
  const words = foldText(query).split(" ").filter(Boolean);
  if (!words.length) return true;
  const haystack = foldText(fields.filter(field => field !== null && field !== undefined).join(" "));
  return words.every(word => haystack.includes(word));
}

/** Hai chữ cái đại diện cho tên người dùng, lấy từ tên đệm và tên. */
export function initialsOf(name) {
  const words = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const picked = words.length === 1 ? words[0].slice(0, 2) : `${words[words.length - 2][0]}${words[words.length - 1][0]}`;
  return picked.toLocaleUpperCase("vi-VN");
}
