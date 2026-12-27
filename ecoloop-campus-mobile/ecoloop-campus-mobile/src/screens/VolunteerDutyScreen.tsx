import React, { useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Card } from "../components/Card";
import { Screen } from "../components/Screen";
import { useAppContext } from "../context/AppContext";
import { getPendingDutySubmissions } from "../services/scannerFlow";
import {
  getStationStatusLabel,
  isStationAcceptingWaste,
} from "../services/stationPresentation";
import { QRScanLog } from "../types";
import { colors, radius } from "../theme/colors";

function qrResultText(result: QRScanLog["result"]) {
  switch (result) {
    case "SUCCESS":
      return "Hợp lệ";
    case "EXPIRED":
      return "Hết hạn";
    case "ALREADY_USED":
      return "Đã dùng";
    case "WRONG_STATION":
      return "Sai trạm";
    case "INVALID_ROLE":
      return "Sai vai trò";
    case "SUSPECTED_FRAUD":
      return "Nghi gian lận";
    case "INVALID_TOKEN":
    default:
      return "QR không hợp lệ";
  }
}

export default function VolunteerDutyScreen() {
  const {
    currentUser,
    qrScanLogs,
    stations,
    submissions,
    dutyStationId,
    dutyShifts,
    collectionTasks,
    transitionDutyShift,
    transitionCollectionTask,
  } = useAppContext();
  const [busy, setBusy] = useState(false);
  const [taskNotes, setTaskNotes] = useState<Record<string, string>>({});
  const [handoverNote, setHandoverNote] = useState("");
  const perform = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      Alert.alert(
        "Không cập nhật được",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setBusy(false);
    }
  };
  const activeSubmissions = getPendingDutySubmissions(
    submissions,
    dutyStationId,
  );
  const selectedStation = stations.find((item) => item.id === dutyStationId);
  const recentQrScanLogs = qrScanLogs
    .filter(
      (item) =>
        item.stationId === dutyStationId || item.scannedBy === currentUser.id,
    )
    .slice(0, 5);

  return (
    <Screen scroll>
      <Text style={styles.kicker}>{currentUser.group || 'Tình nguyện viên'}</Text>
      <Text style={styles.title}>Ca trực tình nguyện viên</Text>
      <Card style={styles.summary}>
        <Text style={styles.summaryLabel}>Trạm đang trực</Text>
        <Text style={styles.summaryStation}>
          {selectedStation?.name ?? "Chưa chọn trạm"}
        </Text>
        {!selectedStation ? (
          <Text style={styles.summaryHint}>
            Check-in ca được phân công bên dưới để bắt đầu quét QR gửi rác.
          </Text>
        ) : !isStationAcceptingWaste(selectedStation) ? (
          <Text style={styles.summaryHint}>
            Trạm đang{" "}
            {getStationStatusLabel(selectedStation.status).toLowerCase()}, sinh
            viên tạm thời chưa tạo được mã QR mới tại đây.
          </Text>
        ) : null}
        <Text style={styles.summaryLabel}>Giao dịch đang chờ xử lý</Text>
        <Text style={styles.summaryValue}>{activeSubmissions.length}</Text>
      </Card>
      <Text style={styles.section}>Ca đã phân công</Text>
      {dutyShifts.length === 0 && (
        <Text style={styles.empty}>Bạn chưa được phân công ca trực.</Text>
      )}
      {dutyShifts.map((shift) => {
        const station = stations.find((item) => item.id === shift.binId);
        const canCheckIn =
          shift.status === "scheduled" &&
          Date.now() >= Date.parse(shift.startsAt) &&
          Date.now() < Date.parse(shift.endsAt);
        return (
          <Card
            key={shift.id}
            style={[
              styles.station,
              shift.status === "checked_in" && styles.stationActive,
            ]}
          >
            <Text style={styles.stationTitle}>
              {shift.binName || station?.name || shift.binId}
            </Text>
            <Text style={styles.stationMeta}>
              {new Date(shift.startsAt).toLocaleString("vi-VN")} –{" "}
              {new Date(shift.endsAt).toLocaleString("vi-VN")}
            </Text>
            <Text style={styles.stationMeta}>
              {station ? getStationStatusLabel(station.status) : ""}
            </Text>
            <Text style={styles.stationHint}>
              {
                {
                  scheduled: "Đã phân công",
                  checked_in: "Đang trực",
                  completed: "Đã kết thúc",
                  cancelled: "Đã hủy",
                }[shift.status]
              }
            </Text>
            {shift.note ? (
              <Text style={styles.stationMeta}>{shift.note}</Text>
            ) : null}
            {shift.status === "scheduled" && (
              <Pressable
                accessibilityRole="button"
                disabled={busy || !canCheckIn}
                onPress={() =>
                  void perform(() => transitionDutyShift(shift.id, "check-in"))
                }
              >
                <Text
                  style={[styles.stationHint, !canCheckIn && { opacity: 0.5 }]}
                >
                  Check-in ca trực
                </Text>
              </Pressable>
            )}
            {shift.status === "checked_in" && (
              <>
                <TextInput
                  accessibilityLabel="Ghi chú kết thúc ca"
                  placeholder="Ghi chú bàn giao ca"
                  placeholderTextColor={colors.muted}
                  value={handoverNote}
                  onChangeText={setHandoverNote}
                  style={styles.noteInput}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() =>
                    void perform(() =>
                      transitionDutyShift(shift.id, "check-out", handoverNote),
                    )
                  }
                >
                  <Text style={styles.stationHint}>Kết thúc ca</Text>
                </Pressable>
              </>
            )}
          </Card>
        );
      })}

      <Text style={styles.section}>Công việc được giao</Text>
      {collectionTasks.length === 0 && (
        <Text style={styles.empty}>Chưa có phiếu công việc.</Text>
      )}
      {collectionTasks.map((task) => (
        <Card key={task.id} style={styles.station}>
          <Text style={styles.stationTitle}>
            {task.taskType === "collection" ? "Thu gom" : "Bảo trì"} —{" "}
            {task.binName}
          </Text>
          <Text style={styles.stationMeta}>
            Hạn xử lý {new Date(task.dueAt).toLocaleString("vi-VN")}
          </Text>
          <Text style={styles.stationMeta}>{task.note}</Text>
          <Text style={styles.stationHint}>
            {
              {
                scheduled: "Được giao",
                in_progress: "Đang thực hiện",
                completed: "Hoàn tất",
                cancelled: "Đã hủy",
              }[task.status]
            }
          </Text>
          {task.status === "scheduled" && (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() =>
                void perform(() => transitionCollectionTask(task.id, "start"))
              }
            >
              <Text style={styles.stationHint}>Bắt đầu công việc</Text>
            </Pressable>
          )}
          {task.status === "in_progress" && (
            <>
              <TextInput
                accessibilityLabel={`Kết quả công việc ${task.id}`}
                placeholder="Kết quả xử lý"
                placeholderTextColor={colors.muted}
                value={taskNotes[task.id] || ""}
                onChangeText={(value) =>
                  setTaskNotes((current) => ({ ...current, [task.id]: value }))
                }
                style={styles.noteInput}
              />
              <Pressable
                accessibilityRole="button"
                disabled={busy || !taskNotes[task.id]?.trim()}
                onPress={() =>
                  void perform(() =>
                    transitionCollectionTask(
                      task.id,
                      "complete",
                      taskNotes[task.id],
                    ),
                  )
                }
              >
                <Text style={styles.stationHint}>Xác nhận hoàn tất</Text>
              </Pressable>
            </>
          )}
        </Card>
      ))}

      <Text style={styles.section}>Log quét QR gần đây</Text>
      {recentQrScanLogs.length ? (
        recentQrScanLogs.map((log) => (
          <Card key={log.id} style={styles.logCard}>
            <View style={styles.logRow}>
              <Text style={styles.logToken}>{log.qrToken}</Text>
              <Text
                style={[
                  styles.logResult,
                  log.result === "SUCCESS"
                    ? styles.logResultOk
                    : styles.logResultWarn,
                ]}
              >
                {qrResultText(log.result)}
              </Text>
            </View>
            <Text style={styles.logMeta}>
              {log.scannedAt.toLocaleString("vi-VN", {
                hour: "2-digit",
                minute: "2-digit",
                day: "2-digit",
                month: "2-digit",
              })}
            </Text>
            {log.note ? <Text style={styles.logMeta}>{log.note}</Text> : null}
          </Card>
        ))
      ) : (
        <Text style={styles.empty}>Chưa có log quét QR tại ca trực này.</Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  noteInput: {
    backgroundColor: colors.white,
    color: colors.ink,
    padding: 12,
    borderRadius: radius.md,
    marginTop: 10,
  },
  kicker: {
    color: colors.green,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  title: {
    color: colors.ink,
    fontSize: 30,
    fontWeight: "900",
    marginBottom: 14,
  },
  summary: { backgroundColor: colors.green, marginBottom: 18 },
  summaryLabel: { color: colors.mint, fontWeight: "800" },
  summaryStation: {
    color: colors.white,
    fontSize: 20,
    fontWeight: "900",
    marginTop: 4,
    marginBottom: 12,
  },
  summaryHint: {
    color: colors.white,
    fontWeight: "700",
    marginTop: -6,
    marginBottom: 12,
  },
  summaryValue: {
    color: colors.white,
    fontSize: 46,
    fontWeight: "900",
    marginTop: 4,
  },
  section: {
    color: colors.ink,
    fontSize: 21,
    fontWeight: "900",
    marginBottom: 10,
  },
  station: { marginBottom: 10 },
  stationActive: {
    borderWidth: 2,
    borderColor: colors.green,
    borderRadius: radius.lg,
  },
  stationTitle: { color: colors.ink, fontSize: 17, fontWeight: "900" },
  stationMeta: { color: colors.muted, marginTop: 4, fontWeight: "700" },
  stationHint: { color: colors.coralDark, marginTop: 8, fontWeight: "900" },
  logCard: { marginBottom: 10 },
  logRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  logToken: { color: colors.ink, flex: 1, fontSize: 16, fontWeight: "900" },
  logResult: {
    borderRadius: radius.sm,
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    fontWeight: "900",
  },
  logResultOk: { backgroundColor: colors.mint, color: colors.green },
  logResultWarn: { backgroundColor: colors.cream, color: colors.coralDark },
  logMeta: { color: colors.muted, marginTop: 5, fontWeight: "700" },
  empty: { color: colors.muted, fontWeight: "700", marginBottom: 12 },
});
