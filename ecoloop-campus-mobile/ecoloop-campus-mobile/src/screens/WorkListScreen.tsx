import React, { useEffect, useState } from "react";
import { Text, TextInput, View, StyleSheet } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList } from "../types";
import { Screen } from "../components/Screen";
import { Card } from "../components/Card";
import { AppButton } from "../components/AppButton";
import { useAppContext } from "../context/AppContext";
type Row = Record<string, any>;

function ReturnIntake({
  id,
  request,
  busy,
  run,
}: {
  id: string;
  request: (
    kind: "inventory" | "work",
    path?: string,
    body?: Row,
  ) => Promise<Row>;
  busy: boolean;
  run: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const [data, setData] = useState<Row | null>(null);
  const [values, setValues] = useState<Row>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    request("inventory", "/returns/" + id)
      .then((r) => setData(r.data))
      .catch((e) => setError(e.message));
  }, [id, request]);
  if (!data) return <Text>{error || "Đang mở hồ sơ tiếp nhận…"}</Text>;
  return (
    <View>
      {data.lines.map((l: Row) => (
        <View key={l.id}>
          <Text>
            {l.rewardTitle} · yêu cầu {l.quantity}
          </Text>
          {l.fulfillmentKind === "physical" ? (
            ["goodQuantity", "damagedQuantity"].map((kind) => (
              <TextInput
                key={kind}
                style={styles.input}
                accessibilityLabel={`${kind === "goodQuantity" ? "Số tốt" : "Số hỏng"} ${l.rewardTitle}`}
                keyboardType="number-pad"
                value={values[l.id]?.[kind] || ""}
                onChangeText={(v) =>
                  setValues((q) => ({
                    ...q,
                    [l.id]: { ...q[l.id], [kind]: v },
                  }))
                }
                placeholder={kind === "goodQuantity" ? "Số tốt" : "Số hỏng"}
              />
            ))
          ) : (
            <Text>
              Voucher/dịch vụ cần quản trị xác minh với đối tác tại hồ sơ nguồn.
            </Text>
          )}
        </View>
      ))}
      <TextInput
        style={styles.input}
        accessibilityLabel="Bằng chứng tiếp nhận hàng trả"
        value={note}
        onChangeText={setNote}
        placeholder="Bằng chứng thực nhận"
      />
      <AppButton
        title="Ghi nhận hàng trả vào cách ly"
        disabled={
          busy ||
          !note.trim() ||
          data.lines.some((l: Row) => l.fulfillmentKind !== "physical")
        }
        onPress={() =>
          void run(async () => {
            // This existing domain endpoint remains responsible for quantity, actor and stock checks.
            const body = {
              reason: note,
              locationId: data.inventoryLocationId,
              lines: data.lines.map((l: Row) => ({
                id: l.id,
                condition: "restockable",
                goodQuantity: Number(values[l.id]?.goodQuantity || 0),
                damagedQuantity: Number(values[l.id]?.damagedQuantity || 0),
              })),
            };
            await request("inventory", `/returns/${id}/receive`, body);
            setData(null);
          })
        }
      />
    </View>
  );
}

export default function WorkListScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, "WorkList">) {
  const { operationsRequest, currentUser } = useAppContext();
  const [rows, setRows] = useState<Row[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [mine, setMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [selected, setSelected] = useState("");
  const [history, setHistory] = useState<Record<string, Row[]>>({});
  async function load(append = false) {
    const p = new URLSearchParams();
    if (mine) p.set("mine", "true");
    if (append && cursor) p.set("cursor", cursor);
    const r = await operationsRequest("work", "?" + p);
    setRows((v) => (append ? [...v, ...r.data] : r.data));
    setCursor(r.nextCursor);
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [mine, currentUser.id]);
  async function run(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const update = (w: Row, action: string, extra: Row = {}) => {
    if (!note.trim()) {
      setError("Nhập lý do thay đổi công việc.");
      return;
    }
    void run(() =>
      operationsRequest("work", `/${w.id}/${action}`, {
        reason: note,
        version: w.version,
        ...extra,
      }),
    );
  };
  return (
    <Screen scroll>
      <Text style={styles.heading}>Công việc cần xử lý</Text>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <AppButton
        title={
          mine
            ? "Đang xem việc của tôi · xem tất cả trong quyền"
            : "Xem việc của tôi"
        }
        disabled={busy}
        onPress={() => setMine((v) => !v)}
      />
      <AppButton
        title="Tải lại công việc"
        disabled={busy}
        onPress={() => void run(async () => undefined)}
      />
      <TextInput
        style={styles.input}
        accessibilityLabel="Lý do thay đổi công việc"
        value={note}
        onChangeText={setNote}
        placeholder="Lý do nhận việc hoặc chờ xử lý"
      />
      {rows.map((w) => (
        <Card key={w.id}>
          <Text style={styles.title}>{w.title}</Text>
          <Text>
            Hạn {new Date(w.dueAt).toLocaleString("vi-VN")} · ưu tiên{" "}
            {w.priority}
          </Text>
          <Text selectable>Mã hồ sơ: {w.sourceId}</Text>
          <AppButton
            title="Lịch sử quyết định"
            disabled={busy}
            onPress={() => {
              void operationsRequest("work", "/" + w.id)
                .then((r) =>
                  setHistory((v) => ({ ...v, [w.id]: r.data.events })),
                )
                .catch((e) => setError(e.message));
            }}
          />
          {(history[w.id] || []).map((event) => (
            <Text key={event.id}>
              {new Date(event.createdAt).toLocaleString("vi-VN")} ·{" "}
              {event.actorId || "Hệ thống"} · {event.action} · {event.reason}
            </Text>
          ))}
          <Text>
            {(
              {
                open: "Chưa xử lý",
                in_progress: "Đang xử lý",
                waiting: "Đang chờ",
                blocked: "Vướng điều kiện",
              } as Row
            )[w.status] || w.status}
          </Text>
          {!w.excludedUsers.includes(currentUser.id) && (
            <AppButton
              title="Nhận việc"
              disabled={busy}
              onPress={() => update(w, "claim")}
            />
          )}
          <AppButton
            title="Ghi đang chờ điều kiện"
            disabled={busy}
            onPress={() => update(w, "state", { status: "waiting" })}
          />
          {["transfer", "count"].includes(w.sourceType) && (
            <AppButton
              title="Mở chứng từ kho"
              onPress={() =>
                navigation.navigate(
                  "Inventory",
                  w.sourceType === "transfer"
                    ? { transferId: w.sourceId }
                    : { countId: w.sourceId },
                )
              }
            />
          )}{" "}
          {w.sourceType === "return" && w.step === "receive_return" && (
            <AppButton
              title="Mở tiếp nhận hàng trả"
              onPress={() => setSelected(selected === w.id ? "" : w.id)}
            />
          )}{" "}
          {selected === w.id && (
            <ReturnIntake
              id={w.sourceId}
              request={operationsRequest}
              busy={busy}
              run={run}
            />
          )}{" "}
          {w.requiredPermission === "admin" && (
            <Text>
              Quyết định này cần quản trị xử lý tại hồ sơ nguồn trên Web Admin.
            </Text>
          )}
        </Card>
      ))}
      {!rows.length && (
        <Text>Không có công việc đang mở trong phạm vi đã chọn.</Text>
      )}
      {cursor && (
        <AppButton
          title="Xem việc tiếp"
          disabled={busy}
          onPress={() => void load(true).catch((e) => setError(e.message))}
        />
      )}
    </Screen>
  );
}
const styles = StyleSheet.create({
  heading: { fontSize: 24, fontWeight: "700", marginBottom: 12 },
  title: { fontSize: 17, fontWeight: "600", marginVertical: 10 },
  input: {
    borderWidth: 1,
    borderColor: "#82968a",
    padding: 12,
    borderRadius: 8,
    marginVertical: 10,
  },
  error: { color: "#a12626", paddingVertical: 12 },
});
