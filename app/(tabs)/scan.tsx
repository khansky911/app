import { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';
import { useRouter } from 'expo-router';
import {
  CameraView,
  CameraType,
  useCameraPermissions,
} from 'expo-camera';
import {
  X,
  ScanLine,
  Search,
  Zap,
  ZapOff,
  Camera as CameraIcon,
} from 'lucide-react-native';
import { getThaan } from '@/lib/database';

const SCREEN_WIDTH = Dimensions.get('window').width;

export default function ScanScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [torch, setTorch] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanned, setScanned] = useState(false);
  const cameraRef = useRef<CameraView>(null);

  const handleScan = async (data: { data: string }) => {
    if (scanned) return;
    setScanned(true);
    const code = data.data.trim();
    const thaan = await getThaan(code);
    if (thaan) {
      if (thaan.archived) {
        setError('This thaan is archived and cannot be used.');
        setTimeout(() => setScanned(false), 1800);
        return;
      }
      router.replace(`/thaan/${thaan.id}`);
    } else {
      setError(`No thaan found for code: ${code}`);
      setTimeout(() => setScanned(false), 1800);
    }
  };

  if (!permission) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.centerWrap}>
          <Text style={styles.centerText}>Requesting camera permission...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)/index');
            }}
            style={styles.closeBtn}
          >
            <X size={22} color="#64748B" strokeWidth={2} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Scan Thaan</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.permissionWrap}>
          <View style={styles.permissionIcon}>
            <CameraIcon size={40} color="#94A3B8" strokeWidth={1.5} />
          </View>
          <Text style={styles.permissionTitle}>Camera Access Needed</Text>
          <Text style={styles.permissionText}>
            Allow camera access so you can scan the QR code printed on each
            thaan to open its details.
          </Text>
          <TouchableOpacity
            style={styles.permissionBtn}
            onPress={requestPermission}
          >
            <Text style={styles.permissionBtnText}>Allow Camera</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.safe}>
      <SafeAreaView style={styles.safeTop} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)/index');
            }}
            style={styles.closeBtn}
          >
            <X size={22} color="#FFFFFF" strokeWidth={2} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Scan Thaan</Text>
          <View style={{ width: 40 }} />
        </View>
      </SafeAreaView>

      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing={facing}
        enableTorch={torch}
        onBarcodeScanned={scanned ? undefined : handleScan}
      >
        <View style={styles.scanOverlay}>
          <View style={styles.scanFrame}>
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
            <ScanLine size={28} color="#FFFFFF" strokeWidth={2} />
          </View>
          <Text style={styles.scanHint}>
            Point the camera at the QR code on the thaan
          </Text>
          {error ? (
            <View style={styles.errorPill}>
              <Text style={styles.errorPillText}>{error}</Text>
            </View>
          ) : null}
        </View>
      </CameraView>

      <SafeAreaView style={styles.controlsSafe} edges={['bottom']}>
        <View style={styles.controlsRow}>
          <TouchableOpacity
            style={styles.controlBtn}
            onPress={() => setTorch((t) => !t)}
          >
            {torch ? (
              <Zap size={22} color="#FFFFFF" strokeWidth={2} />
            ) : (
              <ZapOff size={22} color="#FFFFFF" strokeWidth={2} />
            )}
            <Text style={styles.controlText}>
              {torch ? 'Torch On' : 'Torch Off'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.controlBtn}
            onPress={() =>
              setFacing((f) => (f === 'back' ? 'front' : 'back'))
            }
          >
            <CameraIcon size={22} color="#FFFFFF" strokeWidth={2} />
            <Text style={styles.controlText}>Flip</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.controlBtn}
            onPress={() => router.push('/(tabs)/thaans')}
          >
            <Search size={22} color="#FFFFFF" strokeWidth={2} />
            <Text style={styles.controlText}>List</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
}

const SCAN_SIZE = SCREEN_WIDTH * 0.65;

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#000000' },
  safeTop: { backgroundColor: 'rgba(0,0,0,0.85)' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Inter-Bold',
  },
  scanOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanFrame: {
    width: SCAN_SIZE,
    height: SCAN_SIZE,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: '#FFFFFF',
  },
  cornerTL: {
    top: -2,
    left: -2,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 8,
  },
  cornerTR: {
    top: -2,
    right: -2,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 8,
  },
  cornerBL: {
    bottom: -2,
    left: -2,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 8,
  },
  cornerBR: {
    bottom: -2,
    right: -2,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 8,
  },
  scanHint: {
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    textAlign: 'center',
    marginTop: 20,
    paddingHorizontal: 30,
  },
  errorPill: {
    marginTop: 16,
    backgroundColor: 'rgba(220,38,38,0.9)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
  },
  errorPillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: 'Inter-SemiBold',
  },
  controlsSafe: { backgroundColor: 'rgba(0,0,0,0.85)' },
  controlsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
    paddingVertical: 18,
  },
  controlBtn: { alignItems: 'center', gap: 4 },
  controlText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontFamily: 'Inter-Regular',
  },
  centerWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centerText: { color: '#64748B', fontFamily: 'Inter-Regular' },
  permissionWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  permissionIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  permissionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    marginBottom: 8,
  },
  permissionText: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    fontFamily: 'Inter-Regular',
    marginBottom: 24,
  },
  permissionBtn: {
    backgroundColor: theme.primary,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 14,
  },
  permissionBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
});
