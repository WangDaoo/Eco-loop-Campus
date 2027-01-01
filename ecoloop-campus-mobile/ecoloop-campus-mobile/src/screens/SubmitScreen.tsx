import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import QRCode from 'react-native-qrcode-svg';
import { AppButton } from '../components/AppButton';
import { Strong, Text, TextInput } from '../components/AppText';
import { Badge } from '../components/Badge';
import { BinGroupMark } from '../components/BinGroupMark';
import { Notice } from '../components/Notice';
import { ListGroup, ListRow } from '../components/List';
import { Screen } from '../components/Screen';
import { SelectField, SelectOption } from '../components/SelectField';
import { SegmentedControl } from '../components/SegmentedControl';
import { TextField } from '../components/TextField';
import { useAppContext } from '../context/AppContext';
import { RecyclingSubmission } from '../types';
import { colors, radius, raised, TOUCH_TARGET } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { predictionService, suggestWasteTypeFromClass } from '../services/predictionService';
import { showPermissionAlert } from '../services/permissionAlert';
import { quantityMax, submissionShortCode } from '../services/scannerFlow';
import { getSubmissionExpiryInfo } from '../services/submissionExpiry';
import { getSubmissionStatusLabel, getWasteTypeDisplayName, getWasteUnitDisplayLabel, isSubmissionQrActive } from '../services/submissionPresentation';
import {
  buildSubmitAiSuggestion,
  ensureSubmissionPhotoUrl,
  estimateSubmissionPoints,
  findRestorableSubmission,
  MISSING_SUBMISSION_PHOTO_MESSAGE,
  SubmissionPhoto,
  SubmitAiSuggestion,
  toSubmissionPhoto
} from './submitAiFlow';
import { getStationStatusLabel, isStationAcceptingWaste } from '../services/stationPresentation';
import { buildSubmissionQrPayload, extractStationQrCandidates } from '../services/qrPayload';
import { resolveBinGroupId } from '../services/binGroupPresentation';
import { launchImageLibraryWithFallback } from '../services/imagePickerFallback';

const feedbackTypes = [
  { id: 'bin_full', label: 'Thùng đầy' },
  { id: 'qr_error', label: 'Lỗi QR' },
  { id: 'wrong_sorting', label: 'Phân loại sai' },
  { id: 'damage', label: 'Hư hỏng' },
  { id: 'other', label: 'Khác' }
] as const;

const SCREEN_SEGMENTS = [
  { id: 'submit', label: 'Gửi rác' },
  { id: 'feedback', label: 'Phản hồi' },
] as const;

type Segment = 'submit' | 'feedback';
type AiSuggestion = SubmitAiSuggestion;

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function isMissingCameraActivity(error: unknown) {
  return messageOf(error).includes('Failed to resolve activity');
}

/** Sinh viên cần biết kết quả đã được giữ lại hay chưa, không cần mã bản ghi hay nơi AI chạy. */
function aiSavedLabel(suggestion: AiSuggestion) {
  const place = suggestion.runtime === 'local' ? 'Chạy trên thiết bị' : '';
  const saved = suggestion.predictionId ? 'Đã lưu kết quả nhận diện' : '';
  return [saved, place].filter(Boolean).join(' · ');
}

export default function SubmitScreen({ route, navigation }: any) {
  const { currentUser, stations, wasteTypes, submissions, createSubmission, uploadSubmissionPhoto, saveAiPrediction, submitFeedback, saveDraft } = useAppContext();
  const scrollRef = useRef<ScrollView>(null);
  const [stationCameraPermission, requestStationCameraPermission] = useCameraPermissions();
  const isFocused = useIsFocused();
  const { width: windowWidth } = useWindowDimensions();

  // Phân đoạn màn hình: gửi rác hoặc phản hồi
  const [segment, setSegment] = useState<Segment>(() => route?.params?.focusFeedback ? 'feedback' : 'submit');

  // Trạm thu gom
  const [stationId, setStationId] = useState(() => (stations.find(isStationAcceptingWaste) ?? stations[0])?.id ?? '');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [stationScannerPaused, setStationScannerPaused] = useState(false);
  const [stationScanMessage, setStationScanMessage] = useState('');
  const [stationCameraError, setStationCameraError] = useState<string | null>(null);

  // Loại rác và số lượng
  const [wasteTypeId, setWasteTypeId] = useState(wasteTypes[0]?.id ?? '');
  const [quantity, setQuantity] = useState('1');

  // Ảnh minh chứng và AI
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<AiSuggestion | null>(null);
  const [photo, setPhoto] = useState<SubmissionPhoto | null>(null);
  const photoRequestRef = useRef(0);

  // Tạo lượt gửi
  const [latestSubmission, setLatestSubmission] = useState<RecyclingSubmission | null>(null);
  // Đang soạn lượt mới dù lượt trước vẫn còn mã QR hiệu lực.
  const [composingAnother, setComposingAnother] = useState(false);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const [draftBusy, setDraftBusy] = useState(false);

  // Phản hồi / báo sự cố
  const [feedbackType, setFeedbackType] = useState<(typeof feedbackTypes)[number]['id']>('bin_full');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const sendingFeedbackRef = useRef(false);

  // Đồng hồ đếm ngược QR
  const [clockNow, setClockNow] = useState(new Date());

  const selectedStation = useMemo(() => stations.find(item => item.id === stationId), [stationId, stations]);
  const selectedStationAccepting = isStationAcceptingWaste(selectedStation);
  const activeWasteTypes = useMemo(() => wasteTypes.filter(item => item.status === 'active'), [wasteTypes]);
  const selectedWaste = useMemo(
    () => activeWasteTypes.find(item => item.id === wasteTypeId) ?? activeWasteTypes[0],
    [activeWasteTypes, wasteTypeId]
  );
  const quantityNumber = Number(quantity.replace(',', '.'));
  const estimatedPoints = estimateSubmissionPoints(quantityNumber, selectedWaste?.pointPerUnit);
  const displayedSubmission = useMemo(
    () => latestSubmission ? submissions.find(item => item.id === latestSubmission.id) ?? latestSubmission : null,
    [latestSubmission, submissions]
  );
  const restorableSubmission = useMemo(() => findRestorableSubmission(submissions, currentUser.id), [currentUser.id, submissions]);
  const qrExpiryInfo = displayedSubmission ? getSubmissionExpiryInfo(displayedSubmission.expiredAt, clockNow) : null;
  const stationScannerSize = Math.max(220, Math.min(300, windowWidth - 96));
  const stationScanFrameSize = Math.min(210, stationScannerSize - 48);

  // Tùy chọn trạm cho SelectField: tất cả trạm đều hiển thị, kể cả chưa nhận rác
  const stationOptions = useMemo<SelectOption[]>(() => stations.map(station => {
    const accepting = isStationAcceptingWaste(station);
    return {
      id: station.id,
      label: station.name,
      description: accepting ? station.location : `${station.location} · ${getStationStatusLabel(station.status)} – chưa nhận rác`,
      leading: <BinGroupMark group={station.binGroup} />,
      trailing: !accepting ? <Badge label={getStationStatusLabel(station.status)} tone="warning" /> : undefined,
    };
  }), [stations]);

  // Danh mục có thể dài gần hai chục mục nên mở trong Sheet có ô tìm, không trải hết ra form.
  const wasteTypeOptions = useMemo<SelectOption[]>(() => activeWasteTypes.map(waste => ({
    id: waste.id,
    label: getWasteTypeDisplayName(activeWasteTypes, waste.id),
    description: waste.pointPerUnit > 0
      ? `${waste.pointPerUnit} Ecopoint/${getWasteUnitDisplayLabel(waste.unit)}`
      : 'Không tính Ecopoint',
    leading: <BinGroupMark group={waste.name} />,
  })), [activeWasteTypes]);

  useEffect(() => {
    if (!stations.length) return;
    // Mặc định chọn trạm đang nhận rác; giữ nguyên lựa chọn của sinh viên nếu trạm vẫn còn.
    if (!stations.some(station => station.id === stationId)) {
      setStationId((stations.find(isStationAcceptingWaste) ?? stations[0]).id);
    }
  }, [stationId, stations]);

  useEffect(() => {
    // Mở lại app vẫn thấy mã QR còn hiệu lực thay vì phải tạo mã mới.
    if (!latestSubmission && restorableSubmission) setLatestSubmission(restorableSubmission);
  }, [latestSubmission, restorableSubmission]);

  useEffect(() => {
    if (!activeWasteTypes.length) {
      if (wasteTypeId) setWasteTypeId('');
      return;
    }
    if (!activeWasteTypes.some(waste => waste.id === wasteTypeId)) {
      setWasteTypeId(activeWasteTypes[0].id);
    }
  }, [activeWasteTypes, wasteTypeId]);

  useEffect(() => {
    // Quyền camera chỉ được hỏi khi sinh viên bấm quét, không hỏi lúc vừa mở màn hình.
    if (!isFocused) setScannerOpen(false);
  }, [isFocused]);

  useEffect(() => {
    if (!latestSubmission) return;
    setClockNow(new Date());
    const timer = setInterval(() => setClockNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, [latestSubmission?.id]);

  useEffect(() => {
    const { focusFeedback, stationId: requestedStationId } = route?.params ?? {};
    if (!isFocused || (!focusFeedback && !requestedStationId)) return;
    if (requestedStationId && stations.some(station => station.id === requestedStationId)) {
      setStationId(requestedStationId);
      setStationScanMessage('');
    }
    if (focusFeedback) {
      setSegment('feedback');
    } else {
      setSegment('submit');
      setComposingAnother(true);
    }
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    // Dùng xong thì bỏ tham số, để lần sau bấm tab Gửi rác không bị đưa về Phản hồi.
    navigation.setParams({ focusFeedback: undefined, stationId: undefined });
  }, [isFocused, navigation, route?.params, stations]);

  const startAnotherSubmission = () => {
    photoRequestRef.current += 1;
    setPhoto(null);
    setAiSuggestion(null);
    setAiLoading(false);
    setQuantity('1');
    setComposingAnother(true);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const openStationScanner = async () => {
    if (!stationCameraPermission?.granted) {
      const permission = await requestStationCameraPermission();
      if (!permission.granted) {
        showPermissionAlert('camera', 'quét QR trạm', permission.canAskAgain);
        return;
      }
    }
    setScannerOpen(true);
  };

  const findStationFromQr = (payload: string) => {
    const candidates = extractStationQrCandidates(payload);
    return stations.find(station =>
      [station.qrCode, station.id, station.name]
        .filter(Boolean)
        .some(value => candidates.includes(String(value).trim().toUpperCase()))
    );
  };

  const handleStationQrScanned = (payload: string) => {
    if (stationScannerPaused) return;
    setStationScannerPaused(true);
    const station = findStationFromQr(payload);
    if (station) {
      setStationId(station.id);
      setScannerOpen(false);
      setStationScanMessage(
        isStationAcceptingWaste(station)
          ? `Đã chọn ${station.name}`
          : `${station.name} đang ở trạng thái "${getStationStatusLabel(station.status)}", chưa nhận rác. Bạn vẫn có thể báo cáo sự cố cho trạm này.`
      );
    } else {
      setStationScanMessage('QR này chưa khớp trạm Eco-loop trong dữ liệu app.');
    }
    setTimeout(() => setStationScannerPaused(false), 1600);
  };

  const handleCreate = async () => {
    if (creatingRef.current) return;
    if (!selectedStation || !wasteTypeId || !selectedWaste) {
      Alert.alert('Thiếu dữ liệu', 'Hãy chọn trạm và loại rác.');
      return;
    }
    if (!selectedStationAccepting) {
      Alert.alert('Trạm chưa nhận rác', `${selectedStation.name} đang ở trạng thái "${getStationStatusLabel(selectedStation.status)}". Hãy chọn trạm khác đang hoạt động.`);
      return;
    }
    if (!Number.isFinite(quantityNumber) || quantityNumber <= 0) {
      Alert.alert('Số lượng chưa đúng', 'Nhập số lượng lớn hơn 0.');
      return;
    }
    if (!photo) {
      Alert.alert('Chưa có ảnh rác', MISSING_SUBMISSION_PHOTO_MESSAGE);
      return;
    }

    creatingRef.current = true;
    setCreating(true);
    try {
      const proofImageUrl = await ensureSubmissionPhotoUrl(photo, uploadSubmissionPhoto);
      setPhoto(current => (current?.localUri === photo.localUri ? { ...current, uploadedUrl: proofImageUrl } : current));
      const submission = await createSubmission({
        binId: selectedStation.id,
        wasteTypeId,
        quantity: quantityNumber,
        proofImageUrl,
        predictionId: aiSuggestion?.predictionId,
      });
      setLatestSubmission(submission);
      setComposingAnother(false);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    } catch (error) {
      Alert.alert('Không tạo được QR', messageOf(error));
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const runAiPrediction = async (asset: ImagePicker.ImagePickerAsset, source: 'camera' | 'upload') => {
    // Ảnh vừa chọn luôn là minh chứng, kể cả khi AI không chạy được.
    const requestId = ++photoRequestRef.current;
    setPhoto(toSubmissionPhoto(asset));
    setAiSuggestion(null);
    setAiLoading(true);
    try {
      const suggestion = await buildSubmitAiSuggestion({
        asset,
        source,
        stationId,
        wasteTypes: activeWasteTypes,
        predictImage: input => predictionService.predictImage(input),
        saveAiPrediction,
        suggestWasteTypeFromClass,
        messageOf
      });
      if (requestId !== photoRequestRef.current) return;
      setAiSuggestion(suggestion);
      if (suggestion.sourceUri) {
        setPhoto(current => (current?.localUri === asset.uri ? { ...current, uploadedUrl: suggestion.sourceUri } : current));
      }
      if (suggestion.saveWarning) {
        Alert.alert('AI đã nhận diện', `${suggestion.saveWarning}\nẢnh rác sẽ được tải lên lại khi bạn tạo mã QR.`);
      }
    } catch (error) {
      if (requestId !== photoRequestRef.current) return;
      Alert.alert('AI chưa xử lý được ảnh', `${messageOf(error)}\nẢnh vẫn được dùng làm minh chứng. Hãy chọn loại rác thủ công rồi tạo mã QR.`);
    } finally {
      if (requestId === photoRequestRef.current) setAiLoading(false);
    }
  };

  const handleAiCapture = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      showPermissionAlert('camera', 'chụp ảnh rác', permission.canAskAgain);
      return;
    }
    try {
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.75 });
      if (!result.canceled && result.assets[0]) await runAiPrediction(result.assets[0], 'camera');
    } catch (error) {
      if (isMissingCameraActivity(error)) {
        Alert.alert('Không mở được camera', 'Thiết bị chưa mở được camera. Bạn có thể chọn ảnh từ thư viện để tiếp tục.');
        await handleAiPick();
        return;
      }
      Alert.alert('Không mở được camera', messageOf(error));
    }
  };

  const handleAiPick = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showPermissionAlert('library', 'chọn ảnh rác', permission.canAskAgain);
      return;
    }
    try {
      const result = await launchImageLibraryWithFallback({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.75 });
      if (!result.canceled && result.assets[0]) await runAiPrediction(result.assets[0], 'upload');
    } catch (error) {
      Alert.alert('Không mở được thư viện ảnh', messageOf(error));
    }
  };

  const handleUseSuggestion = () => {
    if (!aiSuggestion?.wasteType) {
      Alert.alert('Chưa dùng được gợi ý', `AI nhận diện là ${aiSuggestion?.predictedClass ?? 'loại rác này'}, nhưng danh mục hiện chưa có loại rác tương ứng. Hãy chọn thủ công.`);
      return;
    }
    setWasteTypeId(aiSuggestion.wasteType.id);
  };

  const handleFeedback = async () => {
    if (sendingFeedbackRef.current) return;
    if (!feedbackMessage.trim()) {
      Alert.alert('Chưa có nội dung', 'Nhập nội dung phản hồi trước khi gửi.');
      return;
    }
    if (!selectedStation) {
      Alert.alert('Chưa chọn trạm', 'Hãy quét QR hoặc chọn trạm cần báo cáo sự cố.');
      return;
    }
    sendingFeedbackRef.current = true;
    setSendingFeedback(true);
    try {
      const feedback = await submitFeedback({ stationId: selectedStation.id, type: feedbackType, message: feedbackMessage });
      if (!feedback) {
        Alert.alert('Chưa có nội dung', 'Nhập nội dung phản hồi trước khi gửi.');
        return;
      }
      setFeedbackMessage('');
      Alert.alert('Đã gửi phản hồi', 'Tình nguyện viên sẽ xử lý trong ca trực.');
    } catch (error) {
      Alert.alert('Không gửi được phản hồi', messageOf(error));
    } finally {
      sendingFeedbackRef.current = false;
      setSendingFeedback(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!stationId || !wasteTypeId || !Number.isFinite(quantityNumber) || quantityNumber <= 0 || !photo) {
      Alert.alert('Chưa đủ thông tin', 'Hãy chọn trạm, loại rác, số lượng hợp lệ và chụp hoặc chọn ảnh.');
      return;
    }
    setDraftBusy(true);
    try {
      await saveDraft('submission', { binId: stationId, wasteTypeId, quantity: quantityNumber, proofImageUrl: photo.uploadedUrl ?? photo.localUri, predictionId: aiSuggestion?.predictionId });
      // Đặt lại form để không lưu trùng bản nháp vừa lưu (M14).
      photoRequestRef.current += 1;
      setPhoto(null);
      setAiSuggestion(null);
      setAiLoading(false);
      setQuantity('1');
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      Alert.alert('Đã lưu bản nháp', 'Bản nháp nằm trong Hộp thư và bản nháp ở trang Cá nhân.', [
        { text: 'Đóng', style: 'cancel' },
        { text: 'Mở bản nháp', onPress: () => navigation.navigate('DailyTools', { segment: 'drafts' }) },
      ]);
    } catch (e) {
      Alert.alert('Chưa lưu được', messageOf(e));
    } finally {
      setDraftBusy(false);
    }
  };

  const handleSaveFeedbackDraft = async () => {
    if (!feedbackMessage.trim()) {
      Alert.alert('Thiếu nội dung', 'Nhập phản hồi trước khi lưu.');
      return;
    }
    setDraftBusy(true);
    try {
      await saveDraft('feedback', { stationId, type: feedbackType, message: feedbackMessage });
      setFeedbackMessage('');
      Alert.alert('Đã lưu phản hồi', 'Ứng dụng sẽ gửi khi có mạng.');
    } catch (e) {
      Alert.alert('Chưa lưu được', messageOf(e));
    } finally {
      setDraftBusy(false);
    }
  };

  // Thông tin bước còn thiếu để hiển thị trong footer thay vì chỉ làm xám nút.
  const createMissingStep = !selectedStation
    ? 'Chọn trạm thu gom.'
    : !selectedStationAccepting
      ? `${selectedStation.name} chưa nhận rác.`
      : !photo
        ? 'Chụp hoặc chọn ảnh rác (bắt buộc).'
        : !Number.isFinite(quantityNumber) || quantityNumber <= 0
          ? 'Nhập số lượng lớn hơn 0.'
          : !selectedWaste
            ? 'Chọn loại rác.'
            : undefined;

  // M16: cảnh báo nhẹ khi loại rác và nhóm thùng không khớp.
  const binGroupMismatch = useMemo(() => {
    if (!selectedWaste || !selectedStation?.binGroup) return false;
    const stationGroup = resolveBinGroupId(selectedStation.binGroup);
    const wasteGroup = resolveBinGroupId(selectedWaste.name);
    if (!stationGroup || !wasteGroup) return false;
    return stationGroup !== wasteGroup;
  }, [selectedWaste, selectedStation]);

  const showsQr = Boolean(displayedSubmission && qrExpiryInfo) && !composingAnother;
  const hasWaitingQr = Boolean(displayedSubmission && qrExpiryInfo && !qrExpiryInfo.expired && isSubmissionQrActive(displayedSubmission.status));

  // Nút tạo mã luôn ghim dưới màn hình, nên phải nói rõ sẽ gửi loại rác nào dù phần chọn loại rác đang bị cuộn khuất.
  const footerSummary = selectedWaste && Number.isFinite(quantityNumber) && quantityNumber > 0
    ? `${getWasteTypeDisplayName(activeWasteTypes, selectedWaste.id)} · ${quantityNumber.toLocaleString('vi-VN')} ${getWasteUnitDisplayLabel(selectedWaste.unit)}`
    : 'Chưa đủ thông tin';
  const footer = segment === 'submit' && !showsQr ? (
    <View style={styles.footerInner}>
      <View style={styles.footerLeft}>
        <Text style={styles.footerLabel} numberOfLines={2}>{footerSummary}</Text>
        <View style={styles.footerPointsRow}>
          <Text style={styles.footerPoints}>{estimatedPoints.toLocaleString('vi-VN')}</Text>
          <Text style={styles.footerUnit}> điểm dự kiến</Text>
        </View>
      </View>
      <View style={styles.footerRight}>
        {createMissingStep ? <Text style={styles.footerHint}>{createMissingStep}</Text> : null}
        <AppButton
          title={creating ? 'Đang tạo...' : 'Tạo mã QR'}
          disabled={creating || aiLoading}
          loading={creating}
          onPress={handleCreate}
        />
      </View>
    </View>
  ) : undefined;

  return (
    <Screen title="Gửi rác" scroll scrollRef={scrollRef} footer={footer}>

      {/* Chuyển giữa gửi rác và phản hồi */}
      <SegmentedControl
        options={SCREEN_SEGMENTS}
        value={segment}
        onChange={setSegment}
        label="Chọn phần"
      />

      {segment === 'submit' ? (
        showsQr && displayedSubmission && qrExpiryInfo ? (
          // ── Trạng thái QR ────────────────────────────────────────────────
          <View style={styles.qrCard}>
            <Text style={styles.qrCardTitle}>Mã QR của bạn</Text>
            <Text style={styles.qrCardSubtitle}>
              {getWasteTypeDisplayName(wasteTypes, displayedSubmission.wasteTypeId)} · {displayedSubmission.quantity.toLocaleString('vi-VN')} {getWasteUnitDisplayLabel(displayedSubmission.unit)}
              {'\n'}{stations.find(item => item.id === displayedSubmission.binId)?.name ?? 'Trạm thu gom'} · Mã dùng một lần
            </Text>

            {!isSubmissionQrActive(displayedSubmission.status) ? (
              <View style={styles.qrStatusBox}>
                <Text style={styles.qrStatusTitle}>{getSubmissionStatusLabel(displayedSubmission.status)}</Text>
                <Text style={styles.qrStatusText}>Giao dịch đã được cập nhật trên hệ thống.</Text>
              </View>
            ) : qrExpiryInfo.expired ? (
              <View style={styles.qrStatusBox}>
                <Text style={styles.qrStatusTitle}>Mã QR đã hết hạn</Text>
                <Text style={styles.qrStatusText}>Tạo mã QR mới trước khi đưa cho tình nguyện viên xác nhận.</Text>
                <AppButton
                  title={creating ? 'Đang tạo...' : 'Tạo mã QR mới'}
                  variant="light"
                  disabled={creating || aiLoading}
                  onPress={photo ? handleCreate : startAnotherSubmission}
                  style={styles.qrNewButton}
                />
              </View>
            ) : (
              <View style={styles.qrCodeWrap}>
                <QRCode value={buildSubmissionQrPayload(displayedSubmission)} size={200} backgroundColor="#ffffff" color="#111827" />
                <Text style={styles.qrShortCode} accessibilityLabel={`Mã đối chiếu ${submissionShortCode(displayedSubmission.qrToken).split('').join(' ')}`}>
                  Mã đối chiếu <Strong style={styles.qrShortCodeValue}>{submissionShortCode(displayedSubmission.qrToken)}</Strong>
                </Text>
              </View>
            )}

            <Text style={styles.qrInstruction}>
              Đưa mã này cho tình nguyện viên tại trạm để xác nhận số lượng thực tế và cộng điểm.
            </Text>
            <Text style={styles.qrMeta}>Điểm được cộng sau khi lượt gửi rác được xác nhận.</Text>
            <Text style={[
              styles.qrExpiry,
              (qrExpiryInfo.expired || !isSubmissionQrActive(displayedSubmission.status)) && styles.qrExpiryExpired
            ]}>
              {qrExpiryInfo.label}
            </Text>
            {qrExpiryInfo.detail ? <Text style={styles.qrExpiryDetail}>{qrExpiryInfo.detail}</Text> : null}

            <AppButton
              title="Gửi lượt khác"
              variant="light"
              onPress={startAnotherSubmission}
              style={styles.qrOtherButton}
            />
          </View>
        ) : (
          // ── Form gửi rác ─────────────────────────────────────────────────
          <View style={styles.form}>
            {hasWaitingQr ? (
              <Notice
                tone="info"
                icon="qr-code-outline"
                title="Lượt trước vẫn còn mã QR chờ xác nhận"
                actionLabel="Xem mã QR"
                onAction={() => setComposingAnother(false)}
              />
            ) : null}

            {/* Bước 1: Trạm thu gom */}
            <View style={styles.fieldSection}>
              <Text style={styles.sectionTitle}>Trạm thu gom</Text>

              {scannerOpen ? (
                <>
                  <View style={[styles.stationScannerBox, { width: stationScannerSize, height: stationScannerSize }]}>
                    {stationCameraError ? (
                      <View style={styles.stationCameraErrorBox}>
                        <Text style={styles.stationCameraErrorText}>{stationCameraError}</Text>
                        <Text style={[styles.stationCameraErrorText, { fontSize: 13 }]}>
                          Hãy chọn trạm từ danh sách bên dưới.
                        </Text>
                      </View>
                    ) : (
                      <CameraView
                        style={StyleSheet.absoluteFillObject}
                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                        onMountError={() => setStationCameraError('Camera không khởi động được trên thiết bị này.')}
                        onBarcodeScanned={({ data }) => handleStationQrScanned(data)}
                      >
                        <View style={styles.stationScanOverlay}>
                          <View style={styles.stationMask} />
                          <View style={[styles.stationScanMiddleRow, { height: stationScanFrameSize }]}>
                            <View style={styles.stationMask} />
                            <View style={[styles.studentScanFrame, { width: stationScanFrameSize, height: stationScanFrameSize }]}>
                              <View style={[styles.scanCorner, styles.scanTopLeft]} />
                              <View style={[styles.scanCorner, styles.scanTopRight]} />
                              <View style={[styles.scanCorner, styles.scanBottomLeft]} />
                              <View style={[styles.scanCorner, styles.scanBottomRight]} />
                            </View>
                            <View style={styles.stationMask} />
                          </View>
                          <View style={styles.stationMask} />
                        </View>
                      </CameraView>
                    )}
                  </View>
                  <AppButton title="Đóng máy quét" variant="light" onPress={() => { setScannerOpen(false); setStationCameraError(null); }} />
                </>
              ) : (
                <AppButton title="Quét mã trên thùng" variant="light" icon="qr-code" onPress={openStationScanner} />
              )}

              {stationScanMessage ? <Text style={styles.scanMessage}>{stationScanMessage}</Text> : null}

              <SelectField
                label="Hoặc chọn từ danh sách"
                options={stationOptions}
                value={stationId}
                onChange={id => { setStationId(id); setStationScanMessage(''); }}
                placeholder="Chọn trạm thu gom"
                sheetTitle="Chọn trạm thu gom"
              />

              {selectedStation && !selectedStationAccepting ? (
                <Notice
                  tone="warning"
                  title={`${selectedStation.name} chưa nhận rác`}
                  message={`Trạng thái: ${getStationStatusLabel(selectedStation.status)}. Hãy chọn trạm khác để tạo mã QR; bạn vẫn có thể gửi phản hồi cho trạm này.`}
                />
              ) : null}
            </View>

            {/* Bước 2: Ảnh rác và Phân loại AI */}
            <View style={styles.fieldSection}>
              <Text style={styles.sectionTitle}>Ảnh rác & Phân loại AI</Text>
              <View style={styles.photoButtonRow}>
                <AppButton
                  title={aiLoading ? 'Đang xem...' : photo ? 'Chụp lại' : 'Chụp ảnh rác'}
                  onPress={handleAiCapture}
                  disabled={aiLoading || creating}
                  style={styles.photoButton}
                />
                <AppButton
                  title="Thư viện"
                  accessibilityLabel="Chọn ảnh từ thư viện"
                  variant="light"
                  onPress={handleAiPick}
                  disabled={aiLoading || creating}
                  style={styles.photoButton}
                />
              </View>

              {photo ? (
                <View style={styles.photoPreview}>
                  <Image source={{ uri: photo.localUri }} style={styles.photoImage} onError={() => {}} />
                  <Text style={styles.photoLabel}>Ảnh minh chứng đã sẵn sàng</Text>
                </View>
              ) : null}

              {aiLoading ? (
                <View style={styles.aiLoading}>
                  <ActivityIndicator size="small" color={colors.brand} />
                  <Text style={styles.aiLoadingText}>Đang gửi ảnh cho AI phân loại...</Text>
                </View>
              ) : aiSuggestion ? (
                <View style={styles.aiResult}>
                  <Text style={styles.aiResultLabel}>
                    Nhận diện: {aiSuggestion.predictedClass} ({aiSuggestion.confidencePercent}%)
                  </Text>
                  {aiSavedLabel(aiSuggestion) ? <Text style={styles.aiSaved}>{aiSavedLabel(aiSuggestion)}</Text> : null}
                  {aiSuggestion.note ? <Text style={styles.aiNote}>{aiSuggestion.note}</Text> : null}
                  {aiSuggestion.wasteType && aiSuggestion.wasteType.id === wasteTypeId ? (
                    <Text style={styles.aiApplied}>Đang dùng gợi ý này cho lượt gửi</Text>
                  ) : aiSuggestion.wasteType ? (
                    <AppButton
                      title={`Dùng gợi ý: ${getWasteTypeDisplayName(activeWasteTypes, aiSuggestion.wasteType.id)}`}
                      variant="light"
                      size="sm"
                      onPress={handleUseSuggestion}
                    />
                  ) : null}
                </View>
              ) : photo ? (
                <Text style={styles.aiHint}>AI chưa có gợi ý. Hãy chọn loại rác thủ công bên dưới.</Text>
              ) : (
                <Text style={styles.aiHint}>
                  Chụp hoặc chọn ảnh rác để làm minh chứng. AI sẽ gợi ý loại rác, bạn vẫn có thể chọn thủ công.
                </Text>
              )}
            </View>

            {/* Bước 3: Loại rác và số lượng */}
            <View style={styles.fieldSection}>
              <Text style={styles.sectionTitle}>Loại rác và số lượng</Text>

              {activeWasteTypes.length === 0 ? (
                <Notice
                  tone="warning"
                  title="Chưa có danh mục loại rác hoạt động"
                  message="Admin cần mở loại rác trước khi tạo mã QR."
                />
              ) : (
                <SelectField
                  label="Loại rác"
                  options={wasteTypeOptions}
                  value={wasteTypeId}
                  onChange={setWasteTypeId}
                  placeholder="Chọn loại rác thủ công"
                  sheetTitle="Chọn loại rác"
                />
              )}

              {binGroupMismatch ? (
                <Notice
                  tone="warning"
                  title="Loại rác có thể không khớp thùng"
                  message="Loại rác bạn chọn thường bỏ vào thùng khác với thùng tại trạm này. Tình nguyện viên sẽ kiểm tra khi xác nhận."
                />
              ) : null}

              <View style={styles.quantityRow}>
                <Pressable
                  style={styles.stepperButton}
                  onPress={() => setQuantity(q => String(Math.max(0, (Number(q.replace(',', '.')) || 0) - 1)))}
                  accessibilityRole="button"
                  accessibilityLabel="Giảm số lượng"
                >
                  <Text style={styles.stepperIcon}>−</Text>
                </Pressable>
                <TextInput
                  value={quantity}
                  onChangeText={text => {
                    const max = quantityMax(selectedWaste?.unit);
                    const num = Number(text.replace(',', '.'));
                    if (Number.isFinite(num) && num > max) {
                      setQuantity(String(max));
                    } else {
                      setQuantity(text);
                    }
                  }}
                  keyboardType="decimal-pad"
                  style={styles.quantityInput}
                  accessibilityLabel="Số lượng"
                />
                <Text style={styles.quantityUnit}>
                  {selectedWaste ? getWasteUnitDisplayLabel(selectedWaste.unit) : 'kg'}
                </Text>
                <Pressable
                  style={styles.stepperButton}
                  onPress={() => {
                    const max = quantityMax(selectedWaste?.unit);
                    setQuantity(q => String(Math.min(max, (Number(q.replace(',', '.')) || 0) + 1)));
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Tăng số lượng"
                >
                  <Text style={styles.stepperIcon}>+</Text>
                </Pressable>
              </View>
              <Text style={styles.quantityHint}>
                {`Tối đa ${quantityMax(selectedWaste?.unit).toLocaleString('vi-VN')} ${getWasteUnitDisplayLabel(selectedWaste?.unit ?? '')} mỗi lượt.`}
              </Text>
            </View>

            {/* Lưu bản nháp – hành động phụ, không chiếm diện tích */}
            <AppButton
              title="Lưu bản nháp đóng góp"
              variant="ghost"
              disabled={draftBusy || aiLoading}
              onPress={handleSaveDraft}
            />
          </View>
        )
      ) : (
        // ── Phân đoạn Phản hồi ───────────────────────────────────────────
        <View style={styles.form}>
          <Text style={styles.sectionTitle}>Báo sự cố / Phản hồi</Text>
          <SelectField
            label="Trạm cần báo"
            options={stationOptions}
            value={stationId}
            onChange={id => { setStationId(id); setStationScanMessage(''); }}
            placeholder="Chọn trạm"
            sheetTitle="Chọn trạm cần báo"
          />

          <ListGroup>
            {feedbackTypes.map(type => (
              <ListRow
                key={type.id}
                title={type.label}
                selected={feedbackType === type.id}
                onPress={() => setFeedbackType(type.id)}
              />
            ))}
          </ListGroup>

          <TextField
            label="Mô tả sự cố"
            value={feedbackMessage}
            onChangeText={setFeedbackMessage}
            multiline
            placeholder="Mô tả thêm về sự cố..."
          />

          <AppButton
            title={sendingFeedback ? 'Đang gửi...' : 'Gửi báo cáo'}
            disabled={sendingFeedback}
            onPress={handleFeedback}
          />
          <AppButton
            title="Lưu phản hồi để gửi sau"
            variant="ghost"
            disabled={draftBusy}
            onPress={handleSaveFeedbackDraft}
          />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Form gửi rác
  form: {
    gap: 16,
  },
  fieldSection: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    ...raised,
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    ...typeScale.bodyStrong,
    fontWeight: '700',
    color: colors.brand,
  },

  quantityHint: {
    ...typeScale.caption,
    color: colors.ink3,
    textAlign: 'center',
  },

  // Lỗi camera trạm
  stationCameraErrorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 12,
    backgroundColor: colors.ink,
  },
  stationCameraErrorText: {
    color: colors.surface,
    textAlign: 'center',
    fontSize: 14,
  },

  // Máy quét QR trạm
  stationScannerBox: {
    alignSelf: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.ink,
    overflow: 'hidden',
  },
  stationScanOverlay: {
    flex: 1,
  },
  stationMask: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
  },
  stationScanMiddleRow: {
    flexDirection: 'row',
  },
  studentScanFrame: {
    position: 'relative',
    backgroundColor: 'transparent',
  },
  scanCorner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: colors.sky,
    borderWidth: 4,
  },
  scanTopLeft: { top: 0, left: 0, borderBottomWidth: 0, borderRightWidth: 0, borderTopLeftRadius: 10 },
  scanTopRight: { top: 0, right: 0, borderBottomWidth: 0, borderLeftWidth: 0, borderTopRightRadius: 10 },
  scanBottomLeft: { bottom: 0, left: 0, borderTopWidth: 0, borderRightWidth: 0, borderBottomLeftRadius: 10 },
  scanBottomRight: { bottom: 0, right: 0, borderTopWidth: 0, borderLeftWidth: 0, borderBottomRightRadius: 10 },
  scanMessage: {
    ...typeScale.caption,
    color: colors.ink2,
    textAlign: 'center',
  },

  // Ảnh rác và AI
  photoButtonRow: {
    flexDirection: 'row',
    gap: 8,
  },
  photoButton: {
    flex: 1,
  },
  photoPreview: {
    alignItems: 'center',
    gap: 6,
  },
  photoImage: {
    width: 120,
    height: 120,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
  },
  photoLabel: {
    ...typeScale.caption,
    color: colors.ok,
  },
  aiLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  aiLoadingText: {
    ...typeScale.caption,
    color: colors.ink2,
  },
  aiResult: {
    backgroundColor: colors.infoSoft,
    borderWidth: 1,
    borderColor: colors.infoLine,
    borderRadius: radius.sm,
    padding: 12,
    gap: 4,
  },
  aiResultLabel: {
    ...typeScale.label,
    color: colors.ink,
  },
  aiSaved: {
    ...typeScale.caption,
    color: colors.ok,
  },
  aiApplied: {
    ...typeScale.label,
    color: colors.ok,
    marginTop: 4,
  },
  aiNote: {
    ...typeScale.caption,
    color: colors.ink2,
  },
  aiHint: {
    ...typeScale.caption,
    color: colors.ink3,
  },

  // Số lượng
  quantityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    paddingHorizontal: 4,
  },
  stepperButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperIcon: {
    fontSize: 22,
    color: colors.brand,
    fontWeight: '700',
  },
  quantityInput: {
    flex: 1,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '600',
    color: colors.ink,
    paddingVertical: 10,
  },
  quantityUnit: {
    ...typeScale.label,
    color: colors.ink3,
    paddingRight: 8,
  },

  // QR card
  qrCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    ...raised,
    padding: 20,
    gap: 12,
    alignItems: 'center',
  },
  qrCardTitle: {
    ...typeScale.heading,
    color: colors.brand,
  },
  qrCardSubtitle: {
    ...typeScale.caption,
    color: colors.ink3,
    textAlign: 'center',
  },
  qrCodeWrap: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 3,
    borderColor: colors.sky,
    padding: 16,
    alignItems: 'center',
  },
  qrShortCode: { ...typeScale.caption, color: colors.ink2, marginTop: 12 },
  qrShortCodeValue: { ...typeScale.bodyStrong, color: colors.ink, letterSpacing: 2 },
  qrStatusBox: {
    backgroundColor: colors.warnSoft,
    borderWidth: 1,
    borderColor: colors.warnLine,
    borderRadius: radius.md,
    padding: 16,
    alignItems: 'center',
    gap: 8,
    width: '100%',
  },
  qrStatusTitle: {
    ...typeScale.bodyStrong,
    color: colors.warn,
    textAlign: 'center',
  },
  qrStatusText: {
    ...typeScale.caption,
    color: colors.ink2,
    textAlign: 'center',
  },
  qrNewButton: {
    marginTop: 4,
  },
  qrInstruction: {
    ...typeScale.body,
    color: colors.ink2,
    textAlign: 'center',
  },
  qrMeta: {
    ...typeScale.caption,
    color: colors.ink3,
    textAlign: 'center',
  },
  qrExpiry: {
    ...typeScale.bodyStrong,
    color: colors.ok,
    textAlign: 'center',
  },
  qrExpiryExpired: {
    color: colors.warn,
  },
  qrExpiryDetail: {
    ...typeScale.caption,
    color: colors.ink3,
    textAlign: 'center',
  },
  qrOtherButton: {
    marginTop: 4,
    alignSelf: 'stretch',
  },

  // Sticky footer
  footerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  footerLeft: {
    flex: 1,
    minWidth: 0,
  },
  footerLabel: {
    ...typeScale.caption,
    color: colors.ink3,
  },
  footerPointsRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  footerPoints: {
    fontSize: 22,
    lineHeight: 30,
    fontWeight: '700',
    color: colors.actionText,
  },
  footerUnit: {
    ...typeScale.label,
    color: colors.ink3,
  },
  footerRight: {
    gap: 4,
    alignItems: 'flex-end',
    flexShrink: 1,
    minWidth: 0,
  },
  footerHint: {
    ...typeScale.caption,
    color: colors.warn,
    textAlign: 'right',
    maxWidth: 200,
  },
});
