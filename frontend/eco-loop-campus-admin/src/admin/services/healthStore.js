import { useEffect, useState } from "react";
import { requestBackend } from "./supabaseStore";

export const HEALTH_REFRESH_MS = 60000;
export const CHECKING_HEALTH = { state: "checking", title: "Đang kiểm tra", detail: "Đang hỏi máy chủ" };

export async function loadBackendHealth() {
  try {
    const payload = await requestBackend("/api/health/db", { publicRequest: true });
    if (payload?.status === "ok") return { state: "ok", title: "Đang vận hành", detail: "Máy chủ và dữ liệu sẵn sàng" };
    return { state: "error", title: "Cần kiểm tra", detail: "Máy chủ chạy nhưng chưa kết nối được dữ liệu" };
  } catch (error) {
    return { state: "error", title: "Mất kết nối", detail: "Không gọi được máy chủ" };
  }
}

/** Tình trạng máy chủ thật, hỏi lại mỗi phút khi tab đang mở và ngay khi quay lại tab. */
export function useBackendHealth() {
  const [health, setHealth] = useState(CHECKING_HEALTH);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (document.visibilityState === "hidden") return;
      const next = await loadBackendHealth();
      if (active) setHealth(next);
    };
    refresh();
    const timer = setInterval(refresh, HEALTH_REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return health;
}
