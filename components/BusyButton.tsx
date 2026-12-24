import { useState, type ReactNode } from 'react';
import {
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Text,
  ViewStyle,
} from 'react-native';

interface BusyButtonProps {
  onPress: () => Promise<void> | void;
  disabled?: boolean;
  busyLabel?: string;
  style?: ViewStyle;
  children: ReactNode;
}

export function BusyButton({
  onPress,
  disabled,
  busyLabel,
  style,
  children,
}: BusyButtonProps) {
  const [busy, setBusy] = useState(false);

  const handlePress = async () => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await onPress();
    } finally {
      setBusy(false);
    }
  };

  return (
    <TouchableOpacity
      style={[styles.btn, style, (busy || disabled) && styles.disabled]}
      onPress={handlePress}
      activeOpacity={0.7}
      disabled={busy || disabled}
    >
      {busy ? (
        <ActivityIndicator size="small" color="#FFFFFF" />
      ) : (
        children
      )}
      {busy && busyLabel ? (
        <Text style={styles.busyText}>{busyLabel}</Text>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  disabled: { opacity: 0.6 },
  busyText: {
    color: '#FFFFFF',
    fontFamily: 'Inter-SemiBold',
    fontSize: 15,
  },
});
