import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export function LoadingScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.inner}>
        <ActivityIndicator size="large" color="#2563EB" />
        <Text style={styles.text}>Loading store...</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  inner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  text: {
    fontSize: 16,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
  },
});
