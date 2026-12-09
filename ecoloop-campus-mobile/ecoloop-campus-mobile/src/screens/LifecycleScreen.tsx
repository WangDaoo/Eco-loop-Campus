import React, { useEffect, useState } from "react";
import { Alert, StyleSheet, Text, TextInput, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { Screen } from "../components/Screen";
import { Card } from "../components/Card";
import { AppButton } from "../components/AppButton";
import { useAppContext } from "../context/AppContext";

type Row = Record<string, any>;
const labels: Record<string, string> = {
  pending: "Chờ nhận",
  fulfilled: "Đã nhận",
  expired: "Hết hạn",
  cancelled: "Đã hủy",
  suspended: "Đình chỉ",
  revoked: "Thu hồi",
  partially_returned: "Trả một phần",
  returned: "Đã trả",
  issued: "Có hiệu lực",
  requested: "Chờ tiếp nhận",
  received: "Đã kiểm nhận",
  approved: "Đã duyệt",
  rejected: "Từ chối",
  active: "Đang hiệu lực",
};
const date = (value: string) => new Date(value).toLocaleString("vi-VN");

function ReturnForm({
  grant,
  busy,
  send,
}: {
  grant: Row;
  busy: boolean;
  send: (id: string, body: Row) => void;
}) {
  const [reason, setReason] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  return (
    <View style={styles.group}>
      <Text style={styles.title}>Yêu cầu trả từng phần</Text>
      {grant.items.map((i: Row) => (
        <View key={i.id}>
          <Text>
            {i.rewardTitle} · đã nhận {i.quantity}
          </Text>
          <TextInput
            accessibilityLabel={`Số lượng trả ${i.rewardTitle}`}
            editable={!busy}
            keyboardType="number-pad"
            style={styles.input}
            value={quantities[i.id] || ""}
            placeholder="0"
            onChangeText={(v) => setQuantities((q) => ({ ...q, [i.id]: v }))}
          />
        </View>
      ))}
      <TextInput
        accessibilityLabel="Lý do trả quà"
        editable={!busy}
        style={styles.input}
        maxLength={2000}
        value={reason}
        onChangeText={setReason}
        placeholder="Lý do trả quà"
        multiline
      />
      <AppButton
        title="Gửi yêu cầu trả"
        disabled={busy || !reason.trim()}
        onPress={() => {
          const lines = grant.items
            .map((i: Row) => ({
              itemId: i.id,
              quantity: Number(quantities[i.id] || 0),
            }))
            .filter((l: Row) => l.quantity > 0);
          if (
            !lines.length ||
            lines.some((l: Row) => !Number.isInteger(l.quantity))
          ) {
            Alert.alert(
              "Kiểm tra số lượng",
              "Nhập số nguyên dương cho ít nhất một phần quà.",
            );
            return;
          }
          send(grant.id, { reason, lines });
        }}
      />
    </View>
  );
}

function RelocateForm({
  grant,
  items,
  busy,
  submit,
}: {
  grant: Row;
  items: Row[];
  busy: boolean;
  submit: (body: Row) => void;
}) {
  const [bin, setBin] = useState("");
  const [reason, setReason] = useState("");
  const [key, setKey] = useState(
    () => `relocate-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  useEffect(() => {
    setKey(`relocate-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    setBin("");
  }, [grant.inventoryLocationId]);
  const choices = items.filter(
    (r) =>
      r.rewardId === grant.items[0]?.rewardId &&
      r.binId !== grant.pickupBinId &&
      grant.items.every((line: Row) =>
        items.some(
          (candidate) =>
            candidate.binId === r.binId &&
            candidate.rewardId === line.rewardId &&
            !candidate.counting &&
            (candidate.available === null ||
              candidate.available >= line.quantity),
        ),
      ),
  );
  return (
    <View>
      <Text style={styles.title}>Đổi điểm nhận trước khi phát</Text>
      {choices.map((r) => (
        <AppButton
          key={r.binId}
          title={`${bin === r.binId ? "✓ " : ""}${r.name} · còn ${r.available ?? "theo hạn mức"}`}
          variant="light"
          disabled={busy || r.available === 0}
          onPress={() => setBin(r.binId)}
        />
      ))}
      <TextInput
        accessibilityLabel="Lý do đổi nơi nhận"
        style={styles.input}
        value={reason}
        maxLength={2000}
        onChangeText={setReason}
        placeholder="Lý do đổi nơi nhận"
      />
      <AppButton
        title="Đổi nơi nhận và cấp mã mới"
        disabled={busy || !bin || !reason.trim()}
        onPress={() =>
          submit({
            batchId: grant.id,
            pickupBinId: bin,
            expectedLocationId: grant.inventoryLocationId,
            reason,
            clientRequestId: key,
          })
        }
      />
      <Text>
        Hạn nhận và điểm giữ không đổi. Mã QR cũ hết hiệu lực sau khi đổi thành
        công.
      </Text>
    </View>
  );
}

export default function LifecycleScreen() {
  const { lifecycleRequest, operationsRequest, currentUser, points } =
    useAppContext();
  const [data, setData] = useState<Row>({
    grants: [],
    returns: [],
    awards: [],
    permissions: [],
    scores: [],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const owner = currentUser.id;
  async function load() {
    const [benefits, recognition, permissions, inventory] = await Promise.all([
      lifecycleRequest("benefits"),
      lifecycleRequest("recognition"),
      lifecycleRequest("permissions"),
      operationsRequest("inventory", "/catalog"),
    ]);
    return {
      ...benefits.data,
      ...recognition.data,
      permissions: permissions.data,
      inventory: inventory.data,
    };
  }
  useEffect(() => {
    let active = true;
    setBusy(true);
    load()
      .then((value) => {
        if (active) setData(value);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [owner, lifecycleRequest]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  async function run(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
      setData(await load());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen scroll>
      <Text style={styles.heading}>Danh hiệu và quyền lợi</Text>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Card>
        <Text style={styles.title}>Điểm của bạn</Text>
        <Text>
          {points} điểm khả dụng · {currentUser.heldPoints ?? 0} điểm đang giữ
        </Text>
        <Text>{data.achievementPoints ?? 0} điểm thành tích đã xác minh</Text>
        <Text>Đổi quà không làm giảm điểm thành tích.</Text>
        <AppButton
          title={busy ? "Đang tải…" : "Tải lại dữ liệu"}
          disabled={busy}
          onPress={() => void run(async () => undefined)}
        />
      </Card>
      <Text style={styles.title}>Quyền nhận quà</Text>
      {!data.grants.length && (
        <Text>Chưa có phần quà được cấp hoặc yêu cầu đổi quà.</Text>
      )}
      {data.grants.map((g: Row) => {
        const live =
          g.status === "pending" && new Date(g.expiresAt).getTime() > now;
        return (
          <Card key={g.id}>
            <Text style={styles.title}>
              {g.items
                .map((i: Row) => `${i.rewardTitle} × ${i.quantity}`)
                .join(", ")}
            </Text>
            <Text>
              {labels[
                live ? g.status : g.status === "pending" ? "expired" : g.status
              ] || g.status}{" "}
              · {g.totalCostPoints} điểm
            </Text>
            <Text>
              Nơi nhận: {g.pickupBinName || "Theo hướng dẫn của quản trị"}
            </Text>
            <Text>Hạn nhận: {date(g.expiresAt)}</Text>
            {live && (
              <View style={styles.qr}>
                <QRCode value={g.qrToken} size={190} />
                <Text>Đưa mã cho người được phân công tại đúng nơi nhận.</Text>
              </View>
            )}
            {live &&
              g.sourceKind === "points_redemption" &&
              g.inventoryLocationId &&
              data.inventory?.active && (
                <RelocateForm
                  grant={g}
                  items={data.inventory.items}
                  busy={busy}
                  submit={(body) =>
                    void run(() =>
                      operationsRequest("inventory", "/relocate", body),
                    )
                  }
                />
              )}
            {["fulfilled", "partially_returned"].includes(g.status) && (
              <ReturnForm
                grant={g}
                busy={busy}
                send={(id, body) =>
                  void run(() =>
                    lifecycleRequest(
                      "benefits",
                      `/grants/${encodeURIComponent(id)}/returns`,
                      body,
                    ),
                  )
                }
              />
            )}
          </Card>
        );
      })}
      <Text style={styles.title}>Lịch sử hoàn trả</Text>
      {data.returns.map((r: Row) => (
        <Card key={r.id}>
          <Text>
            {labels[r.status]} · {r.refundedPoints} điểm hoàn
          </Text>
          <Text>{r.reason}</Text>
          {r.lines.map((l: Row) => (
            <Text key={l.id}>
              {l.rewardTitle}: yêu cầu {l.quantity}, đã nhận{" "}
              {l.receivedQuantity}
            </Text>
          ))}
          <Text>{r.reviewNote}</Text>
        </Card>
      ))}
      <Text style={styles.title}>Danh hiệu được cấp</Text>
      {!data.awards.length && (
        <Text>
          Danh hiệu sẽ xuất hiện sau khi kết thúc kỳ xét và được xác nhận.
        </Text>
      )}
      {data.awards.map((a: Row) => (
        <Card key={a.id}>
          <Text style={styles.title}>
            {a.title} · {labels[a.effectiveStatus]}
          </Text>
          <Text>
            {a.periodTitle} · {a.score} theo tiêu chí v
            {a.criteriaSnapshot.version}
          </Text>
          <Text>Hiệu lực đến {date(a.expiresAt)}</Text>
          <Text>
            {a.evidence.pointEvidence.length} bằng chứng điểm và{" "}
            {a.evidence.dutyShifts.length} ca trực
          </Text>
          <Text>{a.reason}</Text>
          <Text>
            Tra cứu công khai: {a.publicVisible ? "Đang bật" : "Đang tắt"}. Kết
            quả tra cứu không công bố thông tin cá nhân.
          </Text>
          <AppButton
            title={a.publicVisible ? "Tắt tra cứu" : "Cho phép tra cứu"}
            disabled={busy}
            onPress={() =>
              void run(() =>
                lifecycleRequest(
                  "recognition",
                  `/${encodeURIComponent(a.id)}/visibility`,
                  { visible: !a.publicVisible },
                ),
              )
            }
          />
          {a.publicVisible && (
            <View style={styles.qr}>
              <QRCode value={a.verificationUrl} size={150} />
              <Text selectable>Mã tra cứu: {a.verificationCode}</Text>
            </View>
          )}
        </Card>
      ))}
      <Text style={styles.title}>Kỳ thành tích đã chốt</Text>
      {data.scores.map((s: Row) => (
        <Card key={s.periodId}>
          <Text>
            {s.periodTitle} · hạng {s.rank}
          </Text>
          <Text>
            {s.points} điểm · {s.submissions} đóng góp · {s.shifts} ca trực
          </Text>
        </Card>
      ))}
      <Text style={styles.title}>Quyền nghiệp vụ của bạn</Text>
      {data.permissions.map((p: Row) => (
        <Card key={p.id}>
          <Text>
            {p.permission === "reward.fulfill"
              ? "Bàn giao và nhận trả quà"
              : "Xác minh đóng góp"}{" "}
            · {p.binName || "Toàn hệ thống (kế thừa)"}
          </Text>
          <Text>
            {p.status === "revoked"
              ? "Đã thu hồi"
              : new Date(p.startsAt).getTime() > now
                ? "Chưa đến hạn"
                : p.endsAt && new Date(p.endsAt).getTime() <= now
                  ? "Hết hạn"
                  : "Đang hiệu lực"}
          </Text>
          <Text>
            {date(p.startsAt)} →{" "}
            {p.endsAt ? date(p.endsAt) : "Cần quản trị rà soát thời hạn"}
          </Text>
          <Text>{p.reason}</Text>
        </Card>
      ))}
    </Screen>
  );
}
const styles = StyleSheet.create({
  heading: { fontSize: 24, fontWeight: "700", marginBottom: 16 },
  title: { fontSize: 17, fontWeight: "600", marginVertical: 10 },
  input: {
    borderWidth: 1,
    borderColor: "#83998c",
    padding: 12,
    borderRadius: 8,
    marginVertical: 8,
  },
  group: { gap: 8 },
  qr: { alignItems: "center", gap: 12, paddingVertical: 16 },
  error: { color: "#a02525", paddingVertical: 12 },
});
