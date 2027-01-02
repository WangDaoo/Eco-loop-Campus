import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Modal, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton, IconButton } from '../components/AppButton';
import { Text } from '../components/AppText';
import { Badge } from '../components/Badge';
import { Card, SectionHeader } from '../components/Card';
import { DataEmptyState } from '../components/DataEmptyState';
import { ListGroup, ListRow } from '../components/List';
import { MascotImage, Notice } from '../components/Notice';
import { RemoteImage } from '../components/RemoteImage';
import { Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { TextField } from '../components/TextField';
import { useToast } from '../components/Toast';
import { UserAvatar } from '../components/UserAvatar';
import { useAppContext } from '../context/AppContext';
import { launchImageLibraryWithFallback } from '../services/imagePickerFallback';
import { showPermissionAlert } from '../services/permissionAlert';
import { extractRewardRedemptionQrToken, extractSubmissionQrToken } from '../services/qrPayload';
import { canVolunteerActOnSubmission, findPendingByShortCode, getPendingDutySubmissions, quantityMax, rewardHandoverMessage, submissionShortCode } from '../services/scannerFlow';
import { formatShortDateTime } from '../services/dateLabels';
import {
  getRiskReasonText,
  getVolunteerSubmissionStatusLabel,
  getSubmissionStatusTone,
  getWasteTypeDisplayName,
  getWasteUnitDisplayLabel,
} from '../services/submissionPresentation';
import { colors, EDGE, radius } from '../theme/colors';
import { typeScale } from '../theme/typography';
import type { MainTabParamList, RecyclingSubmission, RootStackParamList } from '../types';

type Nav = NativeStackNavigationProp<RootStackParamList & MainTabParamList>;

type BusyAction = '' | 'accept' | 'reject' | 'review';

const BUSY_LABELS: Record<Exclude<BusyAction, ''>, string> = {
  accept: 'Đang xác nhận và cộng điểm...',
  reject: 'Đang từ chối giao dịch...',
  review: 'Đang gửi yêu cầu kiểm tra lại...'
};

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function isMissingCameraActivity(error: unknown) {
  return messageOf(error).includes('Failed to resolve activity');
}

export default function ScannerScreen() {
  const navigation = useNavigation<Nav>();
  const requestedSubmissionId = useRoute<RouteProp<MainTabParamList, 'Scanner'>>().params?.submissionId;
  const { showToast } = useToast();
  const [permission, requestPermission] = useCameraPermissions();
  const { width: windowWidth } = useWindowDimensions();
  const {
    avatarOptions,
    confirmSubmission,
    currentUser,
    dutyStationId,
    hasLoadedData,
    markSubmissionScanned,
    rejectSubmission,
    requestReview,
    attachProofImage,
    scanRewardRedemption,
    stations,
    submissions,
    users,
    wasteTypes
  } = useAppContext();
  const [enabled, setEnabled] = useState(false);
  const [manualQrToken, setManualQrToken] = useState('');
  const [manualSheetVisible, setManualSheetVisible] = useState(false);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(null);
  const [actualQuantity, setActualQuantity] = useState('');
  const [volunteerNote, setVolunteerNote] = useState('');
  const [proofImageUri, setProofImageUri] = useState('');
  const [loadingQr, setLoadingQr] = useState(false);
  const [busyAction, setBusyAction] = useState<BusyAction>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scanLockRef = useRef(false);
  const busyRef = useRef(false);
  /** Mã vừa nhập tay, đợi tấm nhập mã đóng hẳn rồi mới tải để phiếu kiểm tra mở được trên iPhone. */
  const typedCodeRef = useRef('');
  const isBusy = busyAction !== '';
  const selectedSubmission = submissions.find(item => item.id === selectedSubmissionId);
  const canConfirmSubmission = selectedSubmission?.status === 'QR_SCANNED' && canVolunteerActOnSubmission(selectedSubmission, currentUser);
  const dutyStation = stations.find(item => item.id === dutyStationId);
  const selectedWasteName = selectedSubmission ? getWasteTypeDisplayName(wasteTypes, selectedSubmission.wasteTypeId) : '';
  const selectedStudent = selectedSubmission ? users.find(item => item.id === selectedSubmission.userId) : undefined;
  const selectedStudentLabel = selectedStudent
    ? [selectedStudent.name, selectedStudent.studentCode].filter(Boolean).join(' - ')
    : selectedSubmission?.userId ?? '';
  const typedQuantity = Number(actualQuantity.replace(',', '.'));
  // Cùng cách làm tròn với máy chủ, tính theo số lượng thực tế đang nhập.
  const estimatedPoints = Math.ceil(
    (typedQuantity > 0 ? typedQuantity : selectedSubmission?.quantity ?? 0) * (selectedSubmission?.pointsPerUnitSnapshot ?? 0)
  );
  const scannerSize = Math.max(220, Math.min(300, windowWidth - 96));
  const scanFrameSize = Math.min(210, scannerSize - 48);
  const pendingAtDuty = getPendingDutySubmissions(submissions, dutyStationId);

  // Camera phải nghỉ khi đang xem một lượt gửi, nếu không mã QR lọt vào khung hình sẽ thay mất phiếu đang mở.
  const cameraActive = enabled && !selectedSubmissionId && !manualSheetVisible;

  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (isFocused && permission?.granted) {
      setEnabled(true);
    } else {
      setEnabled(false);
    }
  }, [isFocused, permission?.granted]);

  const startScan = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        showPermissionAlert('camera', 'quét QR', res.canAskAgain);
        return;
      }
    }
    setEnabled(true);
  };

  const captureProofImage = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (permission.status !== 'granted') {
      showPermissionAlert('camera', 'chụp ảnh minh chứng', permission.canAskAgain);
      return;
    }
    try {
      const result = await ImagePicker.launchCameraAsync({ quality: 0.72, allowsEditing: false });
      if (!result.canceled && result.assets[0]?.uri) setProofImageUri(result.assets[0].uri);
    } catch (error) {
      if (isMissingCameraActivity(error)) {
        Alert.alert('Không mở được camera', 'Thiết bị chưa mở được camera. Bạn có thể chọn ảnh minh chứng từ thư viện để tiếp tục.');
        await pickProofImage();
        return;
      }
      Alert.alert('Không mở được camera', messageOf(error));
    }
  };

  const pickProofImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permission.status !== 'granted') {
      showPermissionAlert('library', 'chọn ảnh minh chứng', permission.canAskAgain);
      return;
    }
    try {
      const result = await launchImageLibraryWithFallback({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.72 });
      if (!result.canceled && result.assets[0]?.uri) setProofImageUri(result.assets[0].uri);
    } catch (error) {
      Alert.alert('Không mở được thư viện ảnh', messageOf(error));
    }
  };

  const openSubmissionForReview = (submission: RecyclingSubmission) => {
    setSelectedSubmissionId(submission.id);
    setActualQuantity(String(submission.actualQuantity ?? submission.quantity));
    setManualQrToken('');
    setVolunteerNote('');
    setProofImageUri('');
  };

  const clearSubmissionReview = () => {
    setSelectedSubmissionId(null);
    setActualQuantity('');
    setVolunteerNote('');
    setProofImageUri('');
  };

  const closeSubmissionReview = () => {
    if (busyRef.current) return;
    clearSubmissionReview();
  };

  const openPendingSubmission = async (submission: RecyclingSubmission) => {
    if (submission.status === 'QR_SCANNED') {
      if (!canVolunteerActOnSubmission(submission, currentUser)) {
        Alert.alert('QR đang được xử lý', 'Giao dịch này đã được một tình nguyện viên khác quét và đang chờ họ xác nhận.');
        return;
      }
      openSubmissionForReview(submission);
      return;
    }
    await runQrLoad(submission.qrToken);
  };

  // Màn Ca trực chuyển sang đây kèm lượt gửi vừa chọn: mở thẳng phiếu đó, rồi xóa tham số để lần sau vào tab không mở lại.
  // Chưa thấy phiếu mà dữ liệu còn đang tải thì giữ tham số để thử lại khi tải xong.
  useEffect(() => {
    if (!isFocused || !requestedSubmissionId) return;
    const requested = submissions.find(item => item.id === requestedSubmissionId);
    if (!requested && !hasLoadedData) return;
    navigation.setParams({ submissionId: undefined } as never);
    if (requested) void openPendingSubmission(requested);
    else Alert.alert('Không tìm thấy lượt gửi', 'Lượt gửi này không còn trong danh sách của trạm. Kéo xuống ở tab Ca trực để tải lại.');
  }, [isFocused, requestedSubmissionId, submissions, hasLoadedData]);

  /** Serialises QR loads so a camera that fires several barcode events only scans once. */
  const runQrLoad = async (rawValue: string) => {
    if (scanLockRef.current) return;
    scanLockRef.current = true;
    setLoadingQr(true);
    try {
      await loadQr(rawValue);
    } finally {
      scanLockRef.current = false;
      setLoadingQr(false);
    }
  };

  const loadTypedCode = () => {
    const code = typedCodeRef.current;
    typedCodeRef.current = '';
    if (code) void runQrLoad(code);
  };

  const loadQr = async (qrToken: string) => {
    clearSubmissionReview();
    const rewardToken = extractRewardRedemptionQrToken(qrToken);
    if (rewardToken) {
      try {
        const result = await scanRewardRedemption(rewardToken);
        Alert.alert('Đổi thưởng thành công', rewardHandoverMessage(result));
      } catch (error) {
        Alert.alert('Không thể đổi thưởng', messageOf(error));
      }
      return;
    }
    let token = extractSubmissionQrToken(qrToken);
    if (!token) {
      Alert.alert('Chưa có QR', 'Nhập hoặc quét QR giao dịch.');
      return;
    }
    if (!dutyStationId) {
      Alert.alert('Chưa check-in ca trực', 'Vào tab Ca trực và check-in ca được phân công trước khi quét QR gửi rác.');
      return;
    }
    if (/^[A-Z0-9]{6}$/.test(token)) {
      const match = findPendingByShortCode(submissions, dutyStationId, token);
      if (!match) {
        Alert.alert(
          'Không có lượt chờ với mã này',
          `So lại mã ${token} với 6 ký tự dưới mã QR trên máy sinh viên. Nếu đã đúng, lượt gửi có thể đã hết hạn, thuộc trạm khác hoặc đang được tình nguyện viên khác xử lý.`
        );
        return;
      }
      token = match.qrToken.trim().toUpperCase();
    }
    const scannedPending = submissions.find(item => item.qrToken.trim().toUpperCase() === token && item.status === 'QR_SCANNED');
    if (scannedPending && canVolunteerActOnSubmission(scannedPending, currentUser)) {
      openSubmissionForReview(scannedPending);
      return;
    }
    let outcome;
    try {
      outcome = await markSubmissionScanned(token);
    } catch (error) {
      Alert.alert('Không xử lý được QR', messageOf(error));
      return;
    }
    const submission = outcome.submission;
    if (!submission) {
      clearSubmissionReview();
      Alert.alert('Không tìm thấy QR', outcome.note || 'QR không khớp giao dịch trong hệ thống.');
      return;
    }
    if (outcome.result === 'EXPIRED' || submission.status === 'EXPIRED') {
      Alert.alert('QR đã hết hạn', 'Giao dịch này quá hạn, không thể xác nhận Ecopoint.');
    } else if (outcome.result === 'WRONG_STATION') {
      Alert.alert('QR sai trạm', 'Giao dịch này thuộc trạm khác. Không thể xác nhận tại ca trực hiện tại.');
    } else if (outcome.result === 'ALREADY_USED') {
      if (submission.status === 'QR_SCANNED' && canVolunteerActOnSubmission(submission, currentUser)) {
        // Re-scanning a QR this volunteer already scanned resumes the unfinished review.
        openSubmissionForReview(submission);
      } else if (submission.status === 'QR_SCANNED') {
        Alert.alert('QR đã được sử dụng', 'Giao dịch này đang được một tình nguyện viên khác xử lý.');
      } else {
        Alert.alert('QR đã được sử dụng', 'Giao dịch này đã được xử lý trước đó.');
      }
    } else if (outcome.result === 'INVALID_TOKEN') {
      Alert.alert('QR không hợp lệ', outcome.note);
    } else if (outcome.result !== 'SUCCESS' || submission.status !== 'QR_SCANNED') {
      Alert.alert('QR không thể xác nhận', 'QR không còn ở trạng thái chờ xác nhận.');
    } else {
      openSubmissionForReview(submission);
    }
  };

  const ensureProofImage = async () => {
    if (!selectedSubmission) return false;
    if (!proofImageUri) {
      Alert.alert('Chưa có ảnh minh chứng', 'Hãy chụp ảnh rác trước khi xác nhận.');
      return false;
    }
    const updated = await attachProofImage(selectedSubmission.id, {
      imageUri: proofImageUri,
      fileName: `proof-${selectedSubmission.id}.jpg`,
      mimeType: 'image/jpeg',
      note: volunteerNote || 'Ảnh minh chứng tình nguyện viên chụp tại trạm'
    });
    return Boolean(updated?.proofImage);
  };

  const ensureProofImageSafely = async () => {
    try {
      return await ensureProofImage();
    } catch (error) {
      Alert.alert('Không lưu được ảnh minh chứng', messageOf(error));
      return false;
    }
  };

  /** Runs one review action at a time so double taps cannot send duplicate requests. */
  const runBusyAction = async (action: Exclude<BusyAction, ''>, task: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyAction(action);
    try {
      await task();
    } finally {
      busyRef.current = false;
      setBusyAction('');
    }
  };

  const handleAccept = () =>
    runBusyAction('accept', async () => {
      if (!selectedSubmission) return;
      const parsedQuantity = Number(actualQuantity.replace(',', '.'));
      if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
        Alert.alert('Số lượng chưa đúng', 'Nhập số lượng thực tế lớn hơn 0.');
        return;
      }
      const maxQty = quantityMax(selectedSubmission.unit);
      if (parsedQuantity > maxQty) {
        Alert.alert('Số lượng quá lớn', `Tối đa ${maxQty.toLocaleString('vi-VN')} ${getWasteUnitDisplayLabel(selectedSubmission.unit)} mỗi lượt.`);
        return;
      }
      if (!(await ensureProofImageSafely())) return;
      try {
        await confirmSubmission(selectedSubmission.id, parsedQuantity, volunteerNote);
        clearSubmissionReview();
        showToast('Đã xác nhận, Ecopoint đã cộng cho sinh viên.', 'success');
      } catch (error) {
        Alert.alert('Không xác nhận được', messageOf(error));
      }
    });

  const rejectSelectedSubmission = () =>
    runBusyAction('reject', async () => {
      if (!selectedSubmission) return;
      try {
        await rejectSubmission(selectedSubmission.id, volunteerNote.trim() || 'Không đạt điều kiện tiếp nhận');
        clearSubmissionReview();
        showToast('Đã từ chối lượt gửi rác này.', 'success');
      } catch (error) {
        Alert.alert('Không từ chối được', messageOf(error));
      }
    });

  const handleReject = () => {
    if (!selectedSubmission || busyRef.current) return;
    Alert.alert('Từ chối giao dịch?', 'Sinh viên sẽ không được cộng Ecopoint cho lượt gửi rác này.', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Từ chối', style: 'destructive', onPress: () => void rejectSelectedSubmission() }
    ]);
  };

  const handleRequestReview = () =>
    runBusyAction('review', async () => {
      if (!selectedSubmission) return;
      if (!(await ensureProofImageSafely())) return;
      try {
        await requestReview(selectedSubmission.id, volunteerNote.trim() || 'Yêu cầu kiểm tra vì nghi ngờ sai loại hoặc số lượng');
        clearSubmissionReview();
        showToast('Đã chuyển cho quản trị viên kiểm tra.', 'success');
      } catch (error) {
        Alert.alert('Không gửi được yêu cầu kiểm tra', messageOf(error));
      }
    });

  return (
    <Screen scroll title="Quét mã">
      {!dutyStationId && !hasLoadedData ? (
        /* Chưa có dữ liệu ca trực thì chưa kết luận được là chưa check-in */
        <DataEmptyState icon="calendar-outline" title="Chưa có ca trực" />
      ) : !dutyStationId ? (
        /* Trạng thái chưa check-in: không hiện camera */
        <View style={styles.blockedContainer}>
          <Notice
            tone="warning"
            title="Chưa check-in ca trực"
            message="Vào tab Ca trực và check-in ca được phân công trước khi quét QR gửi rác."
          />
          <AppButton
            title="Đến tab Ca trực"
            icon="calendar-outline"
            variant="light"
            onPress={() => navigation.navigate('Duty')}
          />
        </View>
      ) : (
        <>
          {/* Thông tin trạm đang trực */}
          {dutyStation ? (
            <Card>
              <View style={styles.stationRow}>
                <Text style={[typeScale.bodyStrong, styles.flex1]} numberOfLines={2}>
                  {dutyStation.name}
                </Text>
                <Badge label="Đang trực" tone="success" />
              </View>
              {pendingAtDuty.length > 0 ? (
                <Text style={[typeScale.caption, { color: colors.ink2 }]}>
                  {pendingAtDuty.length} giao dịch đang chờ xác nhận
                </Text>
              ) : null}
            </Card>
          ) : null}

          {/* Camera quét QR */}
          {cameraActive ? (
            <View style={[styles.scannerBox, { width: scannerSize, height: scannerSize }]}>
              {cameraError ? (
                <View style={styles.cameraErrorBox}>
                  <Text style={styles.cameraErrorText}>{cameraError}</Text>
                  <Text style={[typeScale.caption, { color: colors.ink3, textAlign: 'center' }]}>
                    Nhập mã thủ công hoặc chọn giao dịch từ danh sách.
                  </Text>
                  <AppButton
                    title="Thử lại"
                    variant="light"
                    onPress={() => { setCameraError(null); setEnabled(false); void startScan(); }}
                  />
                </View>
              ) : (
                <CameraView
                  style={StyleSheet.absoluteFillObject}
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onMountError={() => setCameraError('Camera không khởi động được trên thiết bị này.')}
                  onBarcodeScanned={({ data }) => {
                    if (scanLockRef.current) return;
                    setEnabled(false);
                    void runQrLoad(data);
                  }}
                >
                  <View style={styles.overlay}>
                    <View style={styles.topMask} />
                    <View style={[styles.middleRow, { height: scanFrameSize }]}>
                      <View style={styles.sideMask} />
                      <View style={[styles.targetFrame, { width: scanFrameSize, height: scanFrameSize }]}>
                        <View style={[styles.corner, styles.topLeft]} />
                        <View style={[styles.corner, styles.topRight]} />
                        <View style={[styles.corner, styles.bottomLeft]} />
                        <View style={[styles.corner, styles.bottomRight]} />
                      </View>
                      <View style={styles.sideMask} />
                    </View>
                    <View style={styles.bottomMask} />
                  </View>
                </CameraView>
              )}
            </View>
          ) : (
            <View style={styles.scannerIdle}>
              <MascotImage name="recycle" size={168} />
              <AppButton
                title={loadingQr ? 'Đang tải giao dịch...' : 'Bắt đầu quét QR'}
                disabled={loadingQr}
                onPress={startScan}
                style={styles.scannerIdleButton}
              />
            </View>
          )}

          <Text style={styles.scanInstruction}>
            Hướng camera vào mã QR của sinh viên để quét tự động.
          </Text>

          {/* Nhập mã thủ công - mở Sheet */}
          <AppButton
            title="Nhập mã thủ công"
            variant="ghost"
            disabled={loadingQr}
            onPress={() => setManualSheetVisible(true)}
          />

          {/* Danh sách đang chờ tại trạm */}
          {pendingAtDuty.length > 0 ? (
            <View style={styles.pendingSection}>
              <SectionHeader title="Đang chờ tại trạm" />
              <ListGroup>
                {pendingAtDuty.map(item => {
                  const scannedByOther = item.status === 'QR_SCANNED' && !canVolunteerActOnSubmission(item, currentUser);
                  return (
                    <ListRow
                      key={item.id}
                      title={`${getWasteTypeDisplayName(wasteTypes, item.wasteTypeId)} · ${item.quantity.toLocaleString('vi-VN')} ${getWasteUnitDisplayLabel(item.unit)}`}
                      subtitle={
                        scannedByOther
                          ? 'Tình nguyện viên khác đang xử lý'
                          : `Mã ${submissionShortCode(item.qrToken)} · gửi lúc ${formatShortDateTime(item.createdAt)}`
                      }
                      trailing={
                        <Badge
                          label={getVolunteerSubmissionStatusLabel(item.status)}
                          tone={getSubmissionStatusTone(item.status)}
                        />
                      }
                      disabled={loadingQr || scannedByOther}
                      onPress={() => void openPendingSubmission(item)}
                    />
                  );
                })}
              </ListGroup>
            </View>
          ) : null}
        </>
      )}

      {/* Sheet nhập mã thủ công */}
      <Sheet
        visible={manualSheetVisible}
        onClose={() => setManualSheetVisible(false)}
        onClosed={loadTypedCode}
        title="Nhập mã thủ công"
        footer={
          <AppButton
            title={loadingQr ? 'Đang tải...' : 'Tải giao dịch'}
            variant="primary"
            disabled={loadingQr || !manualQrToken.trim()}
            onPress={() => { typedCodeRef.current = manualQrToken; setManualSheetVisible(false); }}
          />
        }
      >
        <TextField
          label="Mã đối chiếu"
          value={manualQrToken}
          onChangeText={setManualQrToken}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="Ví dụ 334475"
          helper="6 số nằm dưới mã QR trên máy sinh viên."
        />
      </Sheet>

      {/* Modal xem xét giao dịch */}
      <Modal visible={!!selectedSubmission} animationType="slide" transparent onRequestClose={closeSubmissionReview}>
        <View style={styles.modalOverlay}>
          {selectedSubmission && (
            <View style={styles.modalCard}>
              {/* Tiêu đề modal */}
              <View style={styles.modalHeader}>
                <Text style={[typeScale.heading, styles.flex1]} numberOfLines={2}>
                  Kiểm tra giao dịch
                </Text>
                <IconButton
                  icon="close"
                  label="Đóng"
                  disabled={isBusy}
                  onPress={closeSubmissionReview}
                />
              </View>

              {/* Nội dung cuộn */}
              <ScrollView
                contentContainerStyle={styles.modalScrollContent}
                showsVerticalScrollIndicator={false}
                automaticallyAdjustKeyboardInsets
                keyboardDismissMode={Platform.OS === 'ios' ? 'on-drag' : 'none'}
              >
                {/* Thông tin sinh viên */}
                <View style={styles.studentRow}>
                  <UserAvatar
                    avatarKey={selectedStudent?.avatarKey}
                    avatarUrl={selectedStudent?.avatarUrl}
                    avatarOptions={avatarOptions}
                    size={44}
                  />
                  <View style={styles.studentInfo}>
                    <Text style={typeScale.bodyStrong} numberOfLines={2}>
                      {selectedStudent?.name ?? selectedSubmission.userId}
                    </Text>
                    {selectedStudent?.studentCode ? (
                      <Text style={[typeScale.caption, { color: colors.ink2 }]}>
                        {selectedStudent.studentCode}
                      </Text>
                    ) : null}
                  </View>
                  <Badge
                    label={getVolunteerSubmissionStatusLabel(selectedSubmission.status)}
                    tone={getSubmissionStatusTone(selectedSubmission.status)}
                  />
                </View>

                {/* Rác khai báo */}
                <View style={styles.wasteRow}>
                  <View style={styles.flex1}>
                    <Text style={[typeScale.label, { color: colors.ink2 }]}>Loại rác khai báo</Text>
                    <Text style={typeScale.bodyStrong}>{selectedWasteName}</Text>
                  </View>
                  <View style={styles.wasteQty}>
                    <Text style={[typeScale.label, { color: colors.ink2 }]}>Số lượng</Text>
                    <Text style={typeScale.bodyStrong}>
                      {selectedSubmission.quantity.toLocaleString('vi-VN')} {getWasteUnitDisplayLabel(selectedSubmission.unit)}
                    </Text>
                  </View>
                </View>

                {/* Ước tính điểm */}
                {selectedSubmission.pointsPerUnitSnapshot ? (
                  <Text style={[typeScale.caption, { color: colors.ink2 }]}>
                    Dự kiến cộng {estimatedPoints.toLocaleString('vi-VN')} điểm ({selectedSubmission.pointsPerUnitSnapshot} điểm/{getWasteUnitDisplayLabel(selectedSubmission.unit)})
                  </Text>
                ) : null}

                {/* Cảnh báo nếu không thể xác nhận */}
                {!canConfirmSubmission ? (
                  <Notice
                    tone="warning"
                    title="Giao dịch không còn chờ bạn xác nhận"
                    message="Đóng cửa sổ này và quét lại nếu cần."
                  />
                ) : null}

                {/* Ảnh mới nhất của lượt gửi: của sinh viên, hoặc minh chứng đã lưu từ lần xác nhận dở dang */}
                {selectedSubmission.proofImage?.imageUrl ? (
                  <View>
                    <Text style={[typeScale.label, { color: colors.ink2 }]}>
                      {selectedSubmission.proofImage.uploadedBy === currentUser.id ? 'Ảnh minh chứng đã lưu' : 'Ảnh sinh viên'}
                    </Text>
                    <RemoteImage uri={selectedSubmission.proofImage.imageUrl} style={styles.submissionPhoto} />
                  </View>
                ) : null}

                {/* Kết quả AI nếu có */}
                {selectedSubmission.riskReasons?.length ? (
                  <Notice
                    tone="warning"
                    title="Cần xem kỹ lượt gửi này"
                    message={getRiskReasonText(selectedSubmission.riskReasons)}
                  />
                ) : null}

                {/* Số lượng thực tế */}
                <TextField
                  label={`Số lượng thực tế (${getWasteUnitDisplayLabel(selectedSubmission.unit)})`}
                  value={actualQuantity}
                  onChangeText={setActualQuantity}
                  keyboardType="decimal-pad"
                  editable={canConfirmSubmission && !isBusy}
                />

                {/* Ghi chú */}
                <TextField
                  label="Ghi chú"
                  value={volunteerNote}
                  onChangeText={setVolunteerNote}
                  multiline
                  placeholder="Bất thường, sai loại..."
                  editable={!isBusy}
                />

                {/* Ảnh minh chứng tình nguyện viên - bắt buộc */}
                <View style={styles.proofSection}>
                  <Text style={typeScale.bodyStrong}>Ảnh minh chứng</Text>
                  <Text style={[typeScale.caption, { color: colors.ink3 }]}>
                    Bắt buộc trước khi xác nhận
                  </Text>
                  <AppButton
                    title={proofImageUri ? 'Chụp lại minh chứng' : 'Chụp ảnh minh chứng'}
                    variant={proofImageUri ? 'light' : 'primary'}
                    icon="camera-outline"
                    disabled={isBusy}
                    onPress={() => void captureProofImage()}
                  />
                  {proofImageUri ? (
                    <Image
                      source={{ uri: proofImageUri }}
                      style={styles.proofPreview}
                      resizeMode="cover"
                      onError={() => {
                        setProofImageUri('');
                        Alert.alert('Không đọc được ảnh', 'Ảnh vừa chọn không mở được. Hãy chụp lại ảnh minh chứng.');
                      }}
                    />
                  ) : null}
                </View>
              </ScrollView>

              {/* Footer cố định: nút hành động */}
              <View style={[styles.modalFooter, { paddingBottom: Math.max(20, insets.bottom + 12) }]}>
                <AppButton
                  title={canConfirmSubmission ? 'Xác nhận và cộng điểm' : 'Chưa thể xác nhận'}
                  disabled={!canConfirmSubmission || isBusy}
                  onPress={() => void handleAccept()}
                />
                <View style={styles.modalSecondRow}>
                  <AppButton
                    title="Yêu cầu kiểm tra"
                    variant="light"
                    disabled={!canConfirmSubmission || isBusy}
                    onPress={() => void handleRequestReview()}
                    style={styles.grow}
                  />
                  <AppButton
                    title="Từ chối"
                    variant="danger"
                    disabled={!canConfirmSubmission || isBusy}
                    onPress={handleReject}
                    style={styles.grow}
                  />
                </View>
                {busyAction ? (
                  <Text style={[typeScale.caption, styles.busyText]}>
                    {BUSY_LABELS[busyAction]}
                  </Text>
                ) : null}
              </View>
            </View>
          )}
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  grow: { flex: 1 },
  // Trạng thái chưa check-in
  blockedContainer: { gap: 16 },
  // Trạm đang trực
  stationRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  // Camera
  scannerBox: {
    alignSelf: 'center',
    borderRadius: radius.xl,
    backgroundColor: colors.ink,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraErrorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 16,
    backgroundColor: colors.ink,
  },
  cameraErrorText: {
    ...typeScale.body,
    color: colors.surface,
    textAlign: 'center',
  },
  scannerIdle: {
    alignItems: 'center',
    gap: 16,
    padding: 20,
    borderRadius: radius.xl,
    borderWidth: 2,
    borderColor: colors.panelLine,
    borderBottomWidth: EDGE,
    backgroundColor: colors.panel,
  },
  scannerIdleButton: { alignSelf: 'stretch' },
  scanInstruction: { ...typeScale.caption, color: colors.ink2, textAlign: 'center' },
  // Pending list
  pendingSection: { gap: 10 },
  // Overlay camera
  overlay: { flex: 1 },
  topMask: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  bottomMask: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  middleRow: { flexDirection: 'row' },
  sideMask: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  targetFrame: { backgroundColor: 'transparent', position: 'relative' },
  corner: { position: 'absolute', width: 34, height: 34, borderColor: colors.sky, borderWidth: 5 },
  topLeft: { top: 0, left: 0, borderBottomWidth: 0, borderRightWidth: 0, borderTopLeftRadius: 12 },
  topRight: { top: 0, right: 0, borderBottomWidth: 0, borderLeftWidth: 0, borderTopRightRadius: 12 },
  bottomLeft: { bottom: 0, left: 0, borderTopWidth: 0, borderRightWidth: 0, borderBottomLeftRadius: 12 },
  bottomRight: { bottom: 0, right: 0, borderTopWidth: 0, borderLeftWidth: 0, borderBottomRightRadius: 12 },
  // Modal xem xét giao dịch
  modalOverlay: { flex: 1, backgroundColor: 'rgba(28,52,60,0.6)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: '94%',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  modalScrollContent: { padding: 16, gap: 14, paddingBottom: 8 },
  modalFooter: {
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
  },
  modalSecondRow: { flexDirection: 'row', gap: 10 },
  busyText: { color: colors.ink2, textAlign: 'center' },
  // Nội dung modal
  studentRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  studentInfo: { flex: 1, minWidth: 0, gap: 2 },
  wasteRow: { flexDirection: 'row', gap: 16 },
  wasteQty: { alignItems: 'flex-end', gap: 2 },
  submissionPhoto: {
    width: '100%',
    height: 160,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSunken,
    marginTop: 6,
  },
  proofSection: { gap: 10 },
  proofPreview: {
    width: '100%',
    height: 160,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSunken,
  },
});
