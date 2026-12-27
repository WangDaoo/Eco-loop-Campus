import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BinGroupMark } from '../components/BinGroupMark';
import { SectionHeader } from '../components/Card';
import { ListGroup, ListRow } from '../components/List';
import { Screen } from '../components/Screen';
import { Text } from '../components/AppText';
import { colors } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { BIN_GROUPS } from '../services/binGroupPresentation';
import { RootStackParamList } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'About'>;

const appVersion = Constants.expoConfig?.version;

export default function AboutScreen(_: Props) {
  return (
    <Screen scroll title="Về Eco-loop Campus">
      <Text style={typeScale.body}>
        Eco-loop Campus giúp sinh viên gửi rác đúng trạm thu gom trong khuôn viên trường.
        Lượt gửi được tình nguyện viên xác nhận, sau đó điểm Ecopoint được cộng vào tài khoản.
      </Text>

      <View style={styles.section}>
        <SectionHeader title="Cách nhận điểm" />
        <ListGroup>
          <ListRow
            title="1. Tạo lượt gửi rác"
            subtitle="Chọn loại rác và trạm thu gom, nhận mã QR."
            icon="qr-code-outline"
          />
          <ListRow
            title="2. Xuất trình mã QR"
            subtitle="Cho tình nguyện viên tại trạm quét mã để xác nhận."
            icon="scan-outline"
          />
          <ListRow
            title="3. Nhận điểm"
            subtitle="Điểm Ecopoint được cộng sau khi tình nguyện viên xác nhận."
            icon="checkmark-circle-outline"
          />
        </ListGroup>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Nhóm thùng rác" />
        <ListGroup>
          {BIN_GROUPS.map(group => (
            <ListRow
              key={group.id}
              title={group.label}
              subtitle={group.examples}
              leading={<BinGroupMark group={group.id} size={36} />}
            />
          ))}
        </ListGroup>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Hỗ trợ" />
        <ListGroup>
          <ListRow
            title="Liên hệ nhà trường"
            subtitle="ecoloopcampus@hyute.edu.vn"
            icon="mail-outline"
            onPress={() => { void Linking.openURL('mailto:ecoloopcampus@hyute.edu.vn'); }}
          />
          {appVersion ? (
            <ListRow
              title="Phiên bản ứng dụng"
              trailing={<Text style={styles.version}>{appVersion}</Text>}
            />
          ) : null}
        </ListGroup>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  version: { ...typeScale.caption, color: colors.ink3 },
});
