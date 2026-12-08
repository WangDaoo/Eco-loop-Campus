import { loadPartnerHandover, confirmPartnerHandover } from "./operationsStore";

test("partner requests keep the capability in a header and preserve an unrelated admin session", async () => {
  localStorage.setItem("ecoloop_admin_token", "admin-session");
  global.fetch = jest
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({ data: {} }) });
  await loadPartnerHandover("private-link-token");
  const [url, options] = global.fetch.mock.calls[0];
  expect(url).not.toContain("private-link-token");
  expect(options.headers).toEqual({ "X-Handover-Token": "private-link-token" });
  global.fetch.mockResolvedValueOnce({
    ok: false,
    status: 401,
    json: async () => ({ detail: "HANDOVER_LINK_INVALID" }),
  });
  await expect(confirmPartnerHandover("bad-token", {})).rejects.toThrow(
    /liên kết/i,
  );
  expect(localStorage.getItem("ecoloop_admin_token")).toBe("admin-session");
  localStorage.clear();
});
