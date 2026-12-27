import { buildSearchGroups } from "./commandSearch";

const pages = [{ path: "/bins", label: "Thùng rác" }, { path: "/reports", label: "Báo cáo" }];
const data = {
  users: [{ id: "u1", name: "Nguyễn Minh Đức", email: "duc@utehy.edu.vn", studentCode: "SV001" }],
  bins: [{ id: "BIN-A1", name: "Thùng tái chế A1", location: "Sảnh nhà A1" }],
  predictions: [{ id: "scan-1", class: "plastic", binGroup: "Nhựa", status: "pending" }],
};

test("buildSearchGroups finds records without Vietnamese diacritics and links to the filtered list", () => {
  expect(buildSearchGroups("minh duc", pages, data)).toEqual([
    {
      label: "Người dùng",
      options: [{ id: "user-u1", title: "Nguyễn Minh Đức", detail: "SV001", href: "/users?q=duc%40utehy.edu.vn" }],
    },
  ]);
  expect(buildSearchGroups("nhua", pages, data)[0].options[0]).toMatchObject({ href: "/scans?q=scan-1", detail: "Cần duyệt" });
});

test("buildSearchGroups lists pages even before the data has loaded", () => {
  expect(buildSearchGroups("bao cao", pages, null)).toEqual([
    { label: "Trang", options: [{ id: "page-/reports", title: "Báo cáo", detail: "Mở trang", href: "/reports" }] },
  ]);
  expect(buildSearchGroups("  ", pages, data)).toEqual([]);
  expect(buildSearchGroups("không tồn tại", pages, data)).toEqual([]);
});

test("buildSearchGroups keeps each group short", () => {
  const users = Array.from({ length: 9 }, (_, index) => ({ id: `u${index}`, name: `Sinh viên ${index}` }));
  expect(buildSearchGroups("sinh vien", [], { users })[0].options).toHaveLength(4);
});
