import { View, Text, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlertTriangle, RefreshCw } from 'lucide-react-native';
import { BusyButton } from '@/components/BusyButton';
import { theme } from '@/lib/theme';

interface Props {
  message: string | null;
  onRetry: () => void;
}

export function StartupErrorScreen({ message, onRetry }: Props) {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.inner}>
        <View style={styles.iconWrap}>
          <AlertTriangle size={36} color={theme.loss} />
        </View>
        <Text style={styles.title}>The app could not finish starting up</Text>
        <Text style={styles.body}>
          Your data is safe on this device. The last update did not complete, so
          nothing was changed. You can try again.
        </Text>
        {message ? (
          <View style={styles.detailBox}>
            <Text style={styles.detailText} numberOfLines={6}>
              {message}
            </Text>
          </View>
        ) : null}
        <BusyButton onPress={onRetry} style={styles.retryButton}>
          <RefreshCw size={18} color="#FFFFFF" />
          <Text style={styles.retryText}>Try again</Text>
        </BusyButton>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  inner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 24,
  },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    fontFamily: 'Inter-Bold',
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    color: '#475569',
    textAlign: 'center',
    fontFamily: 'Inter-Regular',
  },
  detailBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    padding: 12,
    alignSelf: 'stretch',
  },
  detailText: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
  },
  retryButton: {
    backgroundColor: theme.primary,
    borderRadius: 10,
    paddingVertical: 14,
    alignSelf: 'stretch',
    marginTop: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontFamily: 'Inter-SemiBold',
  },
});
