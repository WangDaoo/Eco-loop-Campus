import { useEffect, useState } from "react";
import { dailyRequest } from "../services/dailyStore";

const emptyWaste = {
  name: "",
  unit: "item",
  pointPerUnit: 0,
  pointsEnabled: true,
  recycleMethod: "",
  status: "active",
};
const emptyMission = {
  title: "",
  description: "",
  target: 1,
  rewardPoints: 0,
  actionLabel: "Tiếp tục",
  eventType: "submission_confirmed",
  filterWasteTypeId: "",
  status: "active",
};
const events = [
  ["submission_confirmed", "Đóng góp được xác nhận"],
  ["feedback_created", "Gửi phản hồi"],
  ["feedback_bin_full_resolved", "Báo trạm đầy được xử lý"],
];

export default function CatalogPage() {
  const [data, setData] = useState({ wasteTypes: [], missions: [] });
  const [waste, setWaste] = useState(emptyWaste);
  const [mission, setMission] = useState(emptyMission);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    dailyRequest("/catalog")
      .then((r) => {
        if (active) setData(r.data);
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  const save = async (event, resource, value) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await dailyRequest(`/catalog/${resource}`, value);
      setData((await dailyRequest("/catalog")).data);
      if (resource === "missions") setMission(emptyMission);
      else setWaste(emptyWaste);
      setMessage("Đã lưu danh mục.");
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="eg-page eg-daily-tools">
      <h1>Loại rác và nhiệm vụ</h1>
      <p>
        Quản lý danh mục sử dụng trong app. Mức điểm mới áp dụng cho lượt gửi
        mới.
      </p>
      {message && <p role="status">{message}</p>}
      <section className="eg-card">
        <h2>Loại rác</h2>
        <form onSubmit={(e) => save(e, "waste-types", waste)}>
          <fieldset
            disabled={busy}
            style={{ display: "grid", gap: 12, border: 0 }}
          >
            <legend>{waste.id ? "Sửa loại rác" : "Thêm loại rác"}</legend>
            <label>
              Tên{" "}
              <input
                required
                maxLength={200}
                value={waste.name}
                onChange={(e) => setWaste({ ...waste, name: e.target.value })}
              />
            </label>
            <label>
              Đơn vị{" "}
              <input
                required
                maxLength={32}
                value={waste.unit}
                onChange={(e) => setWaste({ ...waste, unit: e.target.value })}
              />
            </label>
            <label>
              Điểm mỗi đơn vị{" "}
              <input
                required
                type="number"
                min="0"
                max="1000000"
                step="1"
                value={waste.pointPerUnit}
                onChange={(e) =>
                  setWaste({ ...waste, pointPerUnit: Number(e.target.value) })
                }
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={waste.pointsEnabled}
                onChange={(e) =>
                  setWaste({ ...waste, pointsEnabled: e.target.checked })
                }
              />{" "}
              Tính điểm
            </label>
            <label>
              Hướng dẫn tái chế{" "}
              <textarea
                value={waste.recycleMethod}
                maxLength={2000}
                onChange={(e) =>
                  setWaste({ ...waste, recycleMethod: e.target.value })
                }
              />
            </label>
            <label>
              Trạng thái{" "}
              <select
                value={waste.status}
                onChange={(e) => setWaste({ ...waste, status: e.target.value })}
              >
                <option value="active">Đang dùng</option>
                <option value="inactive">Tạm ngừng</option>
              </select>
            </label>
            <div>
              <button type="submit">Lưu loại rác</button>{" "}
              <button type="button" onClick={() => setWaste(emptyWaste)}>
                Tạo mới
              </button>
            </div>
          </fieldset>
        </form>
        <ul>
          {data.wasteTypes.map((w) => (
            <li key={w.id}>
              {w.name} · {w.unit} · {w.pointsEnabled ? w.pointPerUnit : 0} điểm
              · {w.status === "active" ? "Đang dùng" : "Tạm ngừng"}{" "}
              <button type="button" disabled={busy} onClick={() => setWaste(w)}>
                Sửa {w.name}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="eg-card">
        <h2>Nhiệm vụ</h2>
        <form onSubmit={(e) => save(e, "missions", mission)}>
          <fieldset
            disabled={busy}
            style={{ display: "grid", gap: 12, border: 0 }}
          >
            <legend>{mission.id ? "Sửa nhiệm vụ" : "Thêm nhiệm vụ"}</legend>
            {mission.hasProgress && (
              <p>
                Đã có người tham gia. Điều kiện và điểm thưởng được giữ nguyên.
              </p>
            )}
            <label>
              Tiêu đề{" "}
              <input
                required
                maxLength={200}
                value={mission.title}
                onChange={(e) =>
                  setMission({ ...mission, title: e.target.value })
                }
              />
            </label>
            <label>
              Mô tả{" "}
              <textarea
                maxLength={2000}
                value={mission.description}
                onChange={(e) =>
                  setMission({ ...mission, description: e.target.value })
                }
              />
            </label>
            <label>
              Hoạt động{" "}
              <select
                disabled={mission.hasProgress}
                value={mission.eventType}
                onChange={(e) =>
                  setMission({
                    ...mission,
                    eventType: e.target.value,
                    filterWasteTypeId:
                      e.target.value === "submission_confirmed"
                        ? mission.filterWasteTypeId
                        : "",
                  })
                }
              >
                {events.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Loại rác{" "}
              <select
                disabled={
                  mission.hasProgress ||
                  mission.eventType !== "submission_confirmed"
                }
                value={mission.filterWasteTypeId || ""}
                aria-describedby="mission-filter-help"
                onChange={(e) =>
                  setMission({ ...mission, filterWasteTypeId: e.target.value })
                }
              >
                <option value="">Tất cả</option>
                {data.wasteTypes.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <p id="mission-filter-help">
              Bộ lọc loại rác chỉ áp dụng cho nhiệm vụ đóng góp được xác nhận.
            </p>
            <label>
              Mục tiêu{" "}
              <input
                disabled={mission.hasProgress}
                required
                type="number"
                min="1"
                max="1000000"
                step="1"
                value={mission.target}
                onChange={(e) =>
                  setMission({ ...mission, target: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Điểm thưởng{" "}
              <input
                disabled={mission.hasProgress}
                required
                type="number"
                min="0"
                max="1000000"
                step="1"
                value={mission.rewardPoints}
                onChange={(e) =>
                  setMission({
                    ...mission,
                    rewardPoints: Number(e.target.value),
                  })
                }
              />
            </label>
            <label>
              Trạng thái{" "}
              <select
                value={mission.status}
                onChange={(e) =>
                  setMission({ ...mission, status: e.target.value })
                }
              >
                <option value="active">Đang dùng</option>
                <option value="inactive">Tạm ngừng</option>
              </select>
            </label>
            <div>
              <button type="submit">Lưu nhiệm vụ</button>{" "}
              <button type="button" onClick={() => setMission(emptyMission)}>
                Tạo mới
              </button>
            </div>
          </fieldset>
        </form>
        <ul>
          {data.missions.map((m) => (
            <li key={m.id}>
              {m.title} · Mục tiêu {m.target} · {m.rewardPoints} điểm ·{" "}
              {m.status === "active" ? "Đang dùng" : "Tạm ngừng"}{" "}
              <button
                type="button"
                disabled={busy}
                onClick={() => setMission(m)}
              >
                Sửa {m.title}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
