import { useState, useCallback, useRef, useEffect, memo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ViewStyle,
} from 'react-native';
import { Delete } from 'lucide-react-native';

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
  const [attempts, setAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [countdown, setCountdown] = useState(0);

  const pinRef = useRef('');
  const verifyingRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  const errorMessageRef = useRef(errorMessage);
  const enableLockoutRef = useRef(enableLockout);
  const lockedUntilRef = useRef(0);

  onCompleteRef.current = onComplete;
  errorMessageRef.current = errorMessage;
  enableLockoutRef.current = enableLockout;
  lockedUntilRef.current = lockedUntil;

  useEffect(() => {
    if (lockedUntil <= 0) return;
    const tick = () => {
      const remaining = Math.ceil((lockedUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setLockedUntil(0);
        setAttempts(0);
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
      if (lockedUntilRef.current > 0 && Date.now() < lockedUntilRef.current) return;
      setError(null);
      const current = pinRef.current;
      if (current.length >= length) return;
      const next = current + digit;
      pinRef.current = next;
      setPin(next);
      if (next.length === length) {
        pinRef.current = '';
        setPin('');
        if (!verifyingRef.current) {
          verifyingRef.current = true;
          Promise.resolve(onCompleteRef.current(next))
            .then((ok) => {
              verifyingRef.current = false;
              if (!ok) {
                setError(errorMessageRef.current);
                if (enableLockoutRef.current) {
                  setAttempts((a) => {
                    const nextA = a + 1;
                    if (nextA >= 5) {
                      setLockedUntil(Date.now() + 30000);
                    }
                    return nextA;
                  });
                }
              }
            })
            .catch(() => {
              verifyingRef.current = false;
              setError(errorMessageRef.current);
            });
        }
      }
    },
    [length]
  );

  const handleBackspace = useCallback(() => {
    if (lockedUntilRef.current > 0 && Date.now() < lockedUntilRef.current) return;
    setError(null);
    const current = pinRef.current;
    const next = current.slice(0, -1);
    pinRef.current = next;
    setPin(next);
  }, []);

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
        disabled={isLocked}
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
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  error: {
    color: '#DC2626',
    fontSize: 14,
    marginBottom: 12,
    fontFamily: 'Inter-Regular',
    textAlign: 'center',
  },
  lockedText: {
    color: '#DC2626',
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
