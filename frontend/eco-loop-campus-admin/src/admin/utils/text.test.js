import { foldText, initialsOf, matchesQuery } from "./text";

test("foldText removes Vietnamese diacritics, case and extra spaces", () => {
  expect(foldText("  Nguyễn   ĐỨC ")).toBe("nguyen duc");
  expect(foldText(null)).toBe("");
});

test("matchesQuery needs every word but accepts any field and order", () => {
  expect(matchesQuery("anh nguyen", ["Nguyễn Minh Anh", "sv@utehy.edu.vn"])).toBe(true);
  expect(matchesQuery("anh tran", ["Nguyễn Minh Anh", null, undefined])).toBe(false);
  expect(matchesQuery("   ", ["Bất kỳ"])).toBe(true);
});

test("initialsOf uses the last two words of a Vietnamese name", () => {
  expect(initialsOf("Nguyễn Minh Anh")).toBe("MA");
  expect(initialsOf("admin")).toBe("AD");
  expect(initialsOf("")).toBe("?");
});
