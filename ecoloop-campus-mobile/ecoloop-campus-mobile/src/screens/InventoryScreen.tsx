import React, { useEffect, useState } from "react";
import { Text, TextInput, View, StyleSheet } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList } from "../types";
import { Screen } from "../components/Screen";
import { Card } from "../components/Card";
import { AppButton } from "../components/AppButton";
import { useAppContext } from "../context/AppContext";
type Row = Record<string, any>;
const labels: Record<string, string> = {
  submitted: "Chờ duyệt",
  approved: "Đã duyệt",
  dispatched: "Đang vận chuyển",
  partially_received: "Nhận một phần",
  received: "Nhận đủ",
  closed: "Đã chốt",
  cancelled: "Đã hủy",
  counting: "Đang kiểm kê",
  interrupted: "Quá hạn kiểm kê",
};
const newKey = () =>
  `mobile-${Date.now()}-${Math.random().toString(36).slice(2)}`;

function ReceiveForm({
  transfer,
  busy,
  send,
}: {
  transfer: Row;
  busy: boolean;
  send: (body: Row) => Promise<boolean>;
}) {
  const [values, setValues] = useState<Record<string, Row>>({});
  const [reason, setReason] = useState("");
  const [key, setKey] = useState(newKey);
  return (
    <View>
      {transfer.lines.map((l: Row) => (
        <View key={l.id}>
          <Text>
            {l.title} · còn nhận{" "}
            {l.quantity - l.receivedGood - l.receivedDamaged - l.writtenOff}
          </Text>
          {["good", "damaged"].map((kind) => (
            <TextInput
              key={kind}
              accessibilityLabel={`${kind === "good" ? "Số tốt" : "Số hỏng"} ${l.title}`}
              style={styles.input}
              keyboardType="number-pad"
              editable={!busy}
              placeholder={kind === "good" ? "Số tốt" : "Số hỏng"}
              value={values[l.id]?.[kind] || ""}
              onChangeText={(v) =>
                setValues((q) => ({ ...q, [l.id]: { ...q[l.id], [kind]: v } }))
              }
            />
          ))}
        </View>
      ))}
      <TextInput
        accessibilityLabel="Bằng chứng nhận điều chuyển"
        style={styles.input}
        value={reason}
        onChangeText={setReason}
        maxLength={2000}
        placeholder="Bằng chứng thực nhận"
      />
      <AppButton
        title="Ghi nhận số thực nhận"
        disabled={busy || !reason.trim()}
        onPress={() =>
          void (async () => {
            const lines = transfer.lines
              .map((l: Row) => ({
                id: l.id,
                good: Number(values[l.id]?.good || 0),
                damaged: Number(values[l.id]?.damaged || 0),
              }))
              .filter((l: Row) => l.good + l.damaged > 0);
            if (await send({ lines, reason, clientRequestId: key })) {
              setKey(newKey());
              setValues({});
            }
          })()
        }
      />
    </View>
  );
}

function CountForm({
  row,
  busy,
  send,
}: {
  row: Row;
  busy: boolean;
  send: (action: string, body: Row) => Promise<boolean>;
}) {
  const [usable, setUsable] = useState("");
  const [quarantine, setQuarantine] = useState("");
  const [reason, setReason] = useState("");
  return (
    <View>
      <TextInput
        accessibilityLabel="Số dùng được kiểm đếm"
        style={styles.input}
        keyboardType="number-pad"
        value={usable}
        onChangeText={setUsable}
        placeholder="Số dùng được"
      />
      <TextInput
        accessibilityLabel="Số cách ly kiểm đếm"
        style={styles.input}
        keyboardType="number-pad"
        value={quarantine}
        onChangeText={setQuarantine}
        placeholder="Số cách ly"
      />
      <TextInput
        accessibilityLabel="Lý do kiểm kê"
        style={styles.input}
        value={reason}
        onChangeText={setReason}
        placeholder="Bằng chứng kiểm đếm"
      />
      {["record", "approve", "cancel"].map((a) => (
        <AppButton
          key={a}
          disabled={busy || !reason.trim() || (a === "record" && !usable)}
          title={
            {
              record: "Ghi số đếm",
              approve: "Duyệt độc lập",
              cancel: "Hủy phiên kiểm kê",
            }[a] || a
          }
          onPress={() =>
            void send(a, {
              usable: Number(usable),
              quarantine: Number(quarantine || 0),
              reason,
            })
          }
        />
      ))}
    </View>
  );
}

export default function InventoryScreen({
  route,
}: NativeStackScreenProps<RootStackParamList, "Inventory">) {
  const { operationsRequest, currentUser } = useAppContext();
  const [data, setData] = useState<Row>({
    locations: [],
    balances: [],
    transfers: [],
    counts: [],
    holds: [],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [search, setSearch] = useState(route.params?.transferId || "");
  const [focusedId, setFocusedId] = useState(route.params?.transferId);
  async function load(id?: string) {
    const r = await operationsRequest("inventory");
    if (id) {
      const t = (
        await operationsRequest(
          "inventory",
          "/transfers/" + encodeURIComponent(id),
        )
      ).data;
      r.data.transfers = [
        t,
        ...r.data.transfers.filter((row: Row) => row.id !== t.id),
      ];
    }
    if (route.params?.countId) {
      const c = (
        await operationsRequest("inventory", "/counts/" + route.params.countId)
      ).data;
      r.data.counts = [
        c,
        ...r.data.counts.filter((row: Row) => row.id !== c.id),
      ];
    }
    setData(r.data);
    setFocusedId(id);
  }
  useEffect(() => {
    load(route.params?.transferId).catch((e) => setError(e.message));
  }, [currentUser.id, route.params?.transferId, route.params?.countId]);
  async function run(
    work: () => Promise<unknown>,
    keepId: string | undefined = focusedId,
  ) {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      await work();
      await load(keepId);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const name = (id: string) =>
    data.locations.find((l: Row) => l.id === id)?.name || id;
  const action = (t: Row, a: string) => {
    if (!reason.trim()) {
      setError("Ghi lý do quyết định.");
      return;
    }
    void run(() =>
      operationsRequest("inventory", `/transfers/${t.id}/${a}`, {
        reason,
        clientRequestId: newKey(),
        acceptShortage: a === "close",
      }),
    );
  };
  return (
    <Screen scroll>
      <Text style={styles.heading}>Kho và chứng từ</Text>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Text>
        {data.active
          ? "Tồn đang quản lý theo địa điểm"
          : "Đang chuẩn bị chuyển đổi kho"}
      </Text>
      <AppButton
        title="Tải lại kho"
        disabled={busy}
        onPress={() => void run(async () => undefined)}
      />
      <TextInput
        style={styles.input}
        accessibilityLabel="Mã phiếu điều chuyển"
        value={search}
        onChangeText={setSearch}
        placeholder="Nhập mã phiếu điều chuyển"
      />
      <AppButton
        title="Mở phiếu theo mã"
        disabled={busy || !search}
        onPress={() => void run(async () => undefined, search)}
      />
      <Text style={styles.title}>Tồn trong phạm vi của bạn</Text>
      {data.balances.map((b: Row) => (
        <Card key={b.locationId + b.rewardId}>
          <Text style={styles.title}>
            {name(b.locationId)} · {b.title}
          </Text>
          <Text>
            Dùng được {b.usable} · đang giữ {b.reserved} · khả dụng{" "}
            {b.available}
          </Text>
          <Text>Cách ly {b.quarantine}</Text>
          <AppButton
            title="Mở kiểm kê mặt hàng này"
            disabled={busy || !data.active || !reason.trim()}
            onPress={() =>
              void run(() =>
                operationsRequest("inventory", "/counts", {
                  locationId: b.locationId,
                  rewardId: b.rewardId,
                  reason,
                }),
              )
            }
          />
        </Card>
      ))}
      {data.holds.map((h: Row) => (
        <Text key={h.batchId + h.rewardId}>
          Giữ cho {h.recipientName} · {h.quantity} món tại{" "}
          {name(h.inventoryLocationId)} đến{" "}
          {new Date(h.expiresAt).toLocaleString("vi-VN")}
        </Text>
      ))}
      <TextInput
        style={styles.input}
        accessibilityLabel="Lý do quyết định kho"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={2000}
        placeholder="Lý do giao, duyệt hoặc chốt phiếu"
      />
      {data.transfers.map((t: Row) => (
        <Card key={t.id}>
          <Text style={styles.title}>
            {t.reference} · {labels[t.status]}
          </Text>
          <Text selectable>Mã phiếu: {t.id}</Text>
          <Text>
            {name(t.sourceId)} → {name(t.destinationId)}
          </Text>
          {t.lines.map((l: Row) => (
            <Text key={l.id}>
              {l.title} × {l.quantity} · nhận tốt {l.receivedGood}, hỏng{" "}
              {l.receivedDamaged}
            </Text>
          ))}
          {t.status === "submitted" && t.requestedBy !== currentUser.id && (
            <AppButton
              title="Duyệt điều chuyển"
              disabled={busy}
              onPress={() => action(t, "approve")}
            />
          )}{" "}
          {t.status === "approved" && (
            <AppButton
              title="Xác nhận giao hàng"
              disabled={busy}
              onPress={() => action(t, "dispatch")}
            />
          )}{" "}
          {["dispatched", "partially_received"].includes(t.status) &&
            t.dispatchedBy !== currentUser.id && (
              <ReceiveForm
                transfer={t}
                busy={busy}
                send={(body) =>
                  run(() =>
                    operationsRequest(
                      "inventory",
                      `/transfers/${t.id}/receive`,
                      body,
                    ),
                  )
                }
              />
            )}{" "}
          {t.status === "received" && t.dispatchedBy !== currentUser.id && (
            <AppButton
              title="Chốt phiếu đã nhận đủ"
              disabled={busy}
              onPress={() => action(t, "close")}
            />
          )}
        </Card>
      ))}
      <Text style={styles.title}>Kiểm kê</Text>
      {data.counts.map((c: Row) => (
        <Card key={c.id}>
          <Text>
            {name(c.locationId)} · {c.title} ·{" "}
            {labels[c.effectiveStatus] || c.effectiveStatus}
          </Text>
          <Text>
            Sổ {c.expectedUsable} / {c.expectedQuarantine} · đếm{" "}
            {c.countedUsable ?? "Chưa có"} / {c.countedQuarantine ?? "Chưa có"}
          </Text>
          {c.status === "counting" && (
            <CountForm
              row={c}
              busy={busy}
              send={(a, body) =>
                run(() =>
                  operationsRequest("inventory", `/counts/${c.id}/${a}`, body),
                )
              }
            />
          )}
        </Card>
      ))}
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
