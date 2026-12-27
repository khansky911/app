import { useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { formatMeters } from '@/lib/format';
import { theme } from '@/lib/theme';

interface StockAdjustModalProps {
  visible: boolean;
  currentRemaining: number;
  onConfirm: (input: { actualRemaining: number; reason: string }) => void;
  onCancel: () => void;
}

export function StockAdjustModal({
  visible,
  currentRemaining,
  onConfirm,
  onCancel,
}: StockAdjustModalProps) {
  const [meters, setMeters] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setMeters('');
    setReason('');
    setError(null);
  };

  const handleCancel = () => {
    reset();
    onCancel();
  };

  const handleConfirm = () => {
    const value = Number(meters.trim());
    if (meters.trim() === '' || !Number.isFinite(value) || value < 0) {
      setError('Enter the actual meters on the shelf (0 or more).');
      return;
    }
    if (reason.trim() === '') {
      setError('Enter a reason for the adjustment.');
      return;
    }
    onConfirm({ actualRemaining: value, reason: reason.trim() });
    reset();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Adjust stock</Text>
          <Text style={styles.subtitle}>
            System shows {formatMeters(currentRemaining)} remaining. Enter what is actually on the shelf.
          </Text>

          <Text style={styles.label}>Actual meters</Text>
          <TextInput
            style={styles.input}
            value={meters}
            onChangeText={(t) => {
              setMeters(t);
              setError(null);
            }}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor="#94A3B8"
          />

          <Text style={styles.label}>Reason</Text>
          <TextInput
            style={[styles.input, styles.inputMultiline]}
            value={reason}
            onChangeText={(t) => {
              setReason(t);
              setError(null);
            }}
            placeholder="e.g. Counted shelf, damaged piece"
            placeholderTextColor="#94A3B8"
            multiline
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.actions}>
            <TouchableOpacity style={styles.cancelBtn} onPress={handleCancel} activeOpacity={0.7}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirm} activeOpacity={0.7}>
              <Text style={styles.confirmText}>Save adjustment</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  subtitle: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 4,
    marginBottom: 16,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
    fontFamily: 'Inter-SemiBold',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#0F172A',
    fontFamily: 'Inter-Regular',
    marginBottom: 14,
  },
  inputMultiline: {
    minHeight: 64,
    textAlignVertical: 'top',
  },
  error: {
    fontSize: 13,
    color: theme.loss,
    fontFamily: 'Inter-Regular',
    marginBottom: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#334155',
    fontFamily: 'Inter-SemiBold',
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: theme.primary,
    alignItems: 'center',
  },
  confirmText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Inter-Bold',
  },
});
