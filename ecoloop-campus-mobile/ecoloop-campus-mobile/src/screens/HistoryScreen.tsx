import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '../components/Card';
import { Screen } from '../components/Screen';
import { AppButton } from '../components/AppButton';
import { useAppContext } from '../context/AppContext';
import { aiClassDisplayName } from '../services/predictionService';
import { getPredictionStatusText, getPredictionStatusTone, getPredictionSubtitle } from '../services/predictionPresentation';
import { getSubmissionStatusLabel, getSubmissionStatusTone, getWasteTypeDisplayName } from '../services/submissionPresentation';
import type { ProofImage, RewardRedemption } from '../types';
import { colors } from '../theme/colors';

function pointStatusText(status: 'pending' | 'confirmed' | 'rejected') {
  switch (status) {
    case 'confirmed':
      return 'Đã cộng';
    case 'rejected':
      return 'Bị từ chối';
    case 'pending':
    default:
      return 'Chờ xử lý';
  }
}

function redemptionStatusText(status: RewardRedemption['status']) {
  switch (status) {
    case 'pending':
      return 'Chờ quét mã';
    case 'fulfilled':
      return 'Đã nhận quà';
    case 'cancelled':
      return 'Đã hoàn tác';
    case 'expired':
      return 'Mã đã hết hạn';
    case 'rejected':
      return 'Bị từ chối';
    case 'requested':
    default:
      return 'Chờ duyệt';
  }
}

export default function HistoryScreen({ navigation }: any) {
  const { aiPredictions, currentUser, pointTransactions, rewardRedemptions, submissions, stations, wasteTypes } = useAppContext();
  const [proofPreviewRecord, setProofPreviewRecord] = useState<ProofImage | null>(null);
  const userSubmissions =
    currentUser.role === 'student'
      ? submissions.filter(item => item.userId === currentUser.id)
      : submissions.filter(
          item =>
            item.verifiedBy === currentUser.id ||
            ['QR_SCANNED', 'CREATED', 'PENDING_REVIEW', 'POINT_PENDING'].includes(item.status)
        );
  const userTransactions =
    currentUser.role === 'student'
      ? pointTransactions.filter(item => item.userId === currentUser.id)
      : pointTransactions.filter(item => userSubmissions.some(submission => submission.id === item.submissionId));
  const userRewardRedemptions = rewardRedemptions.filter(item => item.userId === currentUser.id);
  const userAiPredictions =
    currentUser.role === 'student' ? aiPredictions.filter(item => item.userId === currentUser.id) : aiPredictions;

  return (
    <Screen scroll>
      <Text style={styles.title}>{currentUser.role === 'student' ? 'Lịch sử của bạn' : 'Lịch sử xác minh'}</Text>
      <Text style={styles.section}>Giao dịch tái chế</Text>
      {userSubmissions.map(item => {
        const station = stations.find(stationItem => stationItem.id === item.binId);
        const wasteName = getWasteTypeDisplayName(wasteTypes, item.wasteTypeId);
        const tone = getSubmissionStatusTone(item.status);
        return (
          <Card key={item.id} style={styles.item}>
            <View style={styles.row}>
              <Text style={styles.action}>{wasteName}</Text>
              <Text style={[styles.statusBadge, styles[tone]]}>{getSubmissionStatusLabel(item.status)}</Text>
            </View>
            <Text style={styles.time}>{item.quantity} {item.unit} tại {station?.name ?? item.binId}</Text>
            <Text style={styles.time}>QR: {item.qrToken}</Text>
            {item.actualQuantity ? <Text style={styles.time}>Thực tế: {item.actualQuantity} {item.unit}</Text> : null}
            {item.volunteerNote ? <Text style={styles.time}>Ghi chú: {item.volunteerNote}</Text> : null}
            {item.pointsPerUnitSnapshot != null ? <Text style={styles.time}>Mức điểm áp dụng: {item.pointsPerUnitSnapshot} điểm/{item.unit}</Text> : null}
            {item.riskReasons?.length ? <Text style={styles.time}>Giao dịch đã được chuyển kiểm tra bổ sung.</Text> : null}
            {item.proofImage ? (
              <Pressable style={styles.proofPreviewCard} onPress={() => setProofPreviewRecord(item.proofImage ?? null)}>
                <Image source={{ uri: item.proofImage.imageUrl }} style={styles.proofThumbnail} />
                <View style={styles.proofCopy}>
                  <Text style={styles.proofTitle}>Ảnh minh chứng</Text>
                  <Text style={styles.proofText}>Chạm để xem ảnh xác minh</Text>
                </View>
              </Pressable>
            ) : null}
            {item.userId===currentUser.id && ['REJECTED','POINT_CONFIRMED'].includes(item.status) && <AppButton title="Gửi khiếu nại" variant="light" onPress={()=>navigation.navigate('DailyTools',{submissionId:item.id})}/>}
          </Card>
        );
      })}

      <Text style={styles.section}>Lịch sử AI</Text>
      {userAiPredictions.length ? (
        userAiPredictions.map(item => {
          const station = stations.find(stationItem => stationItem.id === item.binId);
          const tone = getPredictionStatusTone(item.status);
          return (
            <Card key={item.id} style={styles.item}>
              <View style={styles.row}>
                <Text style={styles.action}>Nhận diện: {aiClassDisplayName(item.className)}</Text>
                <Text style={[styles.statusBadge, styles[tone]]}>{getPredictionStatusText(item.status)}</Text>
              </View>
              <Text style={styles.time}>{getPredictionSubtitle(item, station?.name)}</Text>
              <Text style={styles.time}>{item.timestamp.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</Text>
              {item.imageName ? <Text style={styles.time}>Ảnh: {item.imageName}</Text> : null}
            </Card>
          );
        })
      ) : (
        <View style={styles.emptyContainer}>
          <Image source={require('../assets/mascot_2.png')} style={styles.mascot} />
          <Text style={styles.empty}>Chưa có lượt AI nào được lưu.</Text>
        </View>
      )}

      <Text style={styles.section}>Lịch sử Ecopoint</Text>
      {userTransactions.map(item => (
        <Card key={item.id} style={styles.item}>
          <Text style={styles.action}>{item.description}</Text>
          <Text style={[styles.amount, item.type === 'earn' ? styles.earn : styles.spend]}>{item.type === 'earn' ? '+' : '-'}{item.points} Ecopoint</Text>
          <Text style={styles.time}>{item.createdAt.toLocaleDateString('vi-VN')} - {pointStatusText(item.status)}</Text>
        </Card>
      ))}

      <Text style={styles.section}>Yêu cầu đổi thưởng</Text>
      {userRewardRedemptions.length ? (
        userRewardRedemptions.map(item => (
          <Card key={item.id} style={styles.item}>
            <View style={styles.row}>
              <Text style={styles.action}>{item.rewardLabel}</Text>
              <Text style={styles.status}>{redemptionStatusText(item.status)}</Text>
            </View>
            <Text style={styles.amount}>-{item.costPoints} Ecopoint</Text>
            <Text style={styles.time}>{item.requestedAt.toLocaleDateString('vi-VN')}</Text>
            {item.adminNote ? <Text style={styles.time}>Ghi chú admin: {item.adminNote}</Text> : null}
          </Card>
        ))
      ) : (
        <Card style={styles.rewardEmptyCard}>
          <View style={styles.rewardEmptyIconWrap}>
            <Ionicons name="gift-outline" size={32} color={colors.ecoDarkBlue} />
          </View>
          <Text style={styles.rewardEmptyTitle}>Chưa có yêu cầu đổi thưởng</Text>
          <Text style={styles.rewardEmptyText}>Khi bạn đổi quà, yêu cầu sẽ xuất hiện tại đây để theo dõi trạng thái.</Text>
        </Card>
      )}
      <Modal visible={Boolean(proofPreviewRecord)} transparent animationType="fade" onRequestClose={() => setProofPreviewRecord(null)}>
        <Pressable style={styles.previewOverlay} onPress={() => setProofPreviewRecord(null)}>
          <View style={styles.previewPanel}>
            <Text style={styles.previewTitle}>Ảnh minh chứng</Text>
            {proofPreviewRecord ? <Image source={{ uri: proofPreviewRecord.imageUrl }} style={styles.previewImage} /> : null}
            <Text style={styles.previewClose}>Chạm để đóng</Text>
          </View>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.ink, fontSize: 30, fontWeight: '900', marginBottom: 14 },
  section: { color: colors.green, fontSize: 19, fontWeight: '900', marginTop: 8, marginBottom: 10 },
  item: { marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  action: { color: colors.ink, fontSize: 17, fontWeight: '900', flex: 1 },
  status: { color: colors.coralDark, fontWeight: '900' },
  statusBadge: { borderRadius: 12, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 6, fontSize: 12, fontWeight: '900' },
  success: { backgroundColor: colors.mint, color: colors.green },
  warning: { backgroundColor: colors.gold, color: colors.ink },
  danger: { backgroundColor: colors.coral, color: colors.white },
  info: { backgroundColor: colors.ecoPill, color: colors.ecoDarkBlue },
  muted: { backgroundColor: colors.cream, color: colors.muted },
  amount: { color: colors.coralDark, fontSize: 18, fontWeight: '900', marginTop: 5 },
  earn: { color: colors.green },
  spend: { color: colors.coralDark },
  time: { color: colors.muted, marginTop: 4 },
  proofPreviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.cream,
    borderRadius: 16,
    marginTop: 10,
    padding: 8,
  },
  proofThumbnail: { width: 64, height: 64, borderRadius: 12, backgroundColor: colors.ecoPill },
  proofCopy: { flex: 1 },
  proofTitle: { color: colors.ink, fontWeight: '900' },
  proofText: { color: colors.muted, fontWeight: '700', marginTop: 2 },
  previewOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16, 29, 38, 0.72)',
    padding: 20,
  },
  previewPanel: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 14,
  },
  previewTitle: { color: colors.ink, fontSize: 18, fontWeight: '900', marginBottom: 10 },
  previewImage: { width: '100%', height: 360, borderRadius: 18, backgroundColor: colors.ecoPill, resizeMode: 'contain' },
  previewClose: { color: colors.muted, fontWeight: '800', marginTop: 10, textAlign: 'center' },
  emptyContainer: { alignItems: 'center', marginVertical: 20 },
  mascot: { width: 120, height: 120, resizeMode: 'contain', marginBottom: 12 },
  empty: { color: colors.muted, fontWeight: '700', textAlign: 'center' },
  rewardEmptyCard: {
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ecoPill,
    alignItems: 'center',
    marginBottom: 10,
    paddingVertical: 24,
  },
  rewardEmptyIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: colors.ecoBlue,
    borderBottomWidth: 4,
    borderBottomColor: colors.ecoCardShadow,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  rewardEmptyTitle: {
    color: colors.ecoDarkBlue,
    fontSize: 17,
    fontWeight: '900',
    textAlign: 'center',
  },
  rewardEmptyText: {
    color: '#659bad',
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 20,
    marginTop: 6,
    maxWidth: 280,
    textAlign: 'center',
  }
});
