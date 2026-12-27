import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { WifiOff, RefreshCw } from 'lucide-react-native';
import { theme } from '@/lib/theme';

export function OfflineBanner() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        const res = await fetch('https://wa.me/', { method: 'HEAD' });
        if (mounted) setOnline(res.ok);
      } catch {
        if (mounted) setOnline(false);
      }
    };
    check();
    const interval = setInterval(check, 30000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  if (online) return null;

  return (
    <View style={styles.banner}>
      <WifiOff size={14} color="#FFFFFF" strokeWidth={2} />
      <Text style={styles.text}>Offline — sales are saved on device</Text>
      <TouchableOpacity
        style={styles.retryBtn}
        onPress={() => {
          setOnline(true);
          fetch('https://wa.me/', { method: 'HEAD' })
            .then(() => setOnline(true))
            .catch(() => setOnline(false));
        }}
      >
        <RefreshCw size={12} color="#FFFFFF" strokeWidth={2} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.warning,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  text: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: 'Inter-SemiBold',
  },
  retryBtn: { padding: 4 },
});
