import { useState, useCallback, useEffect, memo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ViewStyle,
} from 'react-native';
import { Delete } from 'lucide-react-native';
import {
  getPinLockState,
  savePinFailure,
  clearPinFailures,
} from '@/lib/database';
import { theme } from '@/lib/theme';

interface PinPadProps {
  length?: number;
  onComplete: (pin: string) => Promise<boolean> | boolean;
  title?: string;
  subtitle?: string;
  errorMessage?: string;
  enableLockout?: boolean;
}

export const PinPad = memo(function PinPad({
  length = 4,
  onComplete,
  title = 'Enter PIN',
  subtitle,
  errorMessage = 'Wrong PIN',
  enableLockout = true,
}: PinPadProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [ready, setReady] = useState(!enableLockout);

  useEffect(() => {
    if (!enableLockout) return;
    let active = true;
    getPinLockState().then((s) => {
      if (!active) return;
      setLockedUntil(s.lockedUntil);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, [enableLockout]);

  useEffect(() => {
    if (lockedUntil <= 0) return;
    const tick = () => {
      const remaining = Math.ceil((lockedUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setLockedUntil(0);
        setCountdown(0);
        setError(null);
      } else {
        setCountdown(remaining);
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [lockedUntil]);

  const isLocked = lockedUntil > 0 && Date.now() < lockedUntil;

  const handlePress = useCallback(
    (digit: string) => {
      if (lockedUntil > 0 && Date.now() < lockedUntil) return;
      setError(null);
      if (pin.length >= length) return;
      const next = pin + digit;
      setPin(next);
      if (next.length === length) {
        setPin('');
        Promise.resolve(onComplete(next))
          .then(async (ok) => {
            if (ok) {
              if (enableLockout) await clearPinFailures();
              return;
            }
            setError(errorMessage);
            if (enableLockout) {
              await savePinFailure();
              const s = await getPinLockState();
              setLockedUntil(s.lockedUntil);
            }
          })
          .catch(() => {
            setError(errorMessage);
          });
      }
    },
    [length, pin, onComplete, errorMessage, enableLockout, lockedUntil]
  );

  const handleBackspace = useCallback(() => {
    if (lockedUntil > 0 && Date.now() < lockedUntil) return;
    setError(null);
    setPin((p) => p.slice(0, -1));
  }, [lockedUntil]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}

      <View style={styles.dotsRow}>
        {Array.from({ length }).map((_, i) => (
          <View
            key={i}
            style={[styles.dot, i < pin.length && styles.dotFilled]}
          />
        ))}
      </View>

      {isLocked ? (
        <Text style={styles.lockedText}>
          Too many attempts. Try again in {countdown}s
        </Text>
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : null}

      <PinKeyGrid
        onDigit={handlePress}
        onBackspace={handleBackspace}
        disabled={isLocked || !ready}
      />
    </View>
  );
});

const PinKeyGrid = memo(function PinKeyGrid({
  onDigit,
  onBackspace,
  disabled,
}: {
  onDigit: (d: string) => void;
  onBackspace: () => void;
  disabled: boolean;
}) {
  return (
    <View style={styles.grid}>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <PinKey key={d} digit={d} onPress={onDigit} disabled={disabled} />
      ))}
      <View style={styles.keyPlaceholder} />
      <PinKey digit="0" onPress={onDigit} disabled={disabled} />
      <TouchableOpacity
        style={styles.keyAction}
        onPress={onBackspace}
        disabled={disabled}
        activeOpacity={0.6}
      >
        <Delete size={26} color={disabled ? '#CBD5E1' : '#0F172A'} strokeWidth={2} />
      </TouchableOpacity>
    </View>
  );
});

const PinKey = memo(function PinKey({
  digit,
  onPress,
  disabled,
}: {
  digit: string;
  onPress: (d: string) => void;
  disabled: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.key, disabled && styles.keyDisabled]}
      onPress={() => onPress(digit)}
      disabled={disabled}
      activeOpacity={0.55}
    >
      <Text style={styles.keyText}>{digit}</Text>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 6,
    textAlign: 'center',
    fontFamily: 'Inter-Regular',
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 16,
    marginVertical: 28,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#CBD5E1',
  },
  dotFilled: {
    backgroundColor: theme.primary,
    borderColor: theme.primary,
  },
  error: {
    color: theme.loss,
    fontSize: 14,
    marginBottom: 12,
    fontFamily: 'Inter-Regular',
    textAlign: 'center',
  },
  lockedText: {
    color: theme.loss,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
    fontFamily: 'Inter-SemiBold',
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 14,
  },
  key: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  keyDisabled: {
    opacity: 0.4,
  },
  keyText: {
    fontSize: 28,
    fontWeight: '600',
    color: '#0F172A',
    fontFamily: 'Inter-SemiBold',
  },
  keyAction: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPlaceholder: {
    width: 72,
    height: 72,
  },
});
