import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, TextInput } from 'react-native';
import { ClipboardCheck, X } from 'lucide-react-native';
import { theme } from '@/lib/theme';

interface MarkCheckedModalProps {
  visible: boolean;
  receiptNo: string;
  onConfirm: (note: string | null) => void;
  onCancel: () => void;
}

export function MarkCheckedModal({ visible, receiptNo, onConfirm, onCancel }: MarkCheckedModalProps) {
  const [note, setNote] = useState('');

  const handleCancel = () => {
    setNote('');
    onCancel();
  };

  const handleConfirm = () => {
    const trimmed = note.trim();
    setNote('');
    onConfirm(trimmed || null);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleCancel}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.iconWrap}>
              <ClipboardCheck size={24} color={theme.profit} strokeWidth={2} />
            </View>
            <Text style={styles.title}>Mark as checked</Text>
            <Text style={styles.subtitle}>
              Receipt {receiptNo} will leave the Needs Attention list and stay in History marked Checked by Owner.
            </Text>
          </View>

          <Text style={styles.label}>Note (optional)</Text>
          <TextInput
            style={styles.input}
            value={note}
            onChangeText={setNote}
            placeholder="e.g. Customer confirmed the extra meters"
            placeholderTextColor="#94A3B8"
            multiline
          />

          <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirm} activeOpacity={0.7}>
            <Text style={styles.confirmText}>Mark as checked</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancelBtn} onPress={handleCancel}>
            <X size={18} color="#64748B" strokeWidth={2} />
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.6)',
    justifyContent: 'center',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    margin: 24,
    borderRadius: 24,
    padding: 24,
  },
  header: { alignItems: 'center', marginBottom: 16 },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
    fontFamily: 'Inter-Regular',
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
    fontFamily: 'Inter-SemiBold',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#0F172A',
    fontFamily: 'Inter-Regular',
    minHeight: 72,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  confirmBtn: {
    backgroundColor: theme.profit,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  confirmText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
  },
  cancelText: {
    fontSize: 15,
    color: '#64748B',
    fontFamily: 'Inter-SemiBold',
  },
});
