import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import { ShieldCheck, X } from 'lucide-react-native';
import { theme } from '@/lib/theme';
import { PinPad } from './PinPad';
import { useApp } from '@/context/AppContext';

interface OwnerPinModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onVerified: () => void;
  onCancel: () => void;
}

export function OwnerPinModal({
  visible,
  title,
  subtitle,
  onVerified,
  onCancel,
}: OwnerPinModalProps) {
  const { verifyOwner } = useApp();

  const handleComplete = async (pin: string) => {
    const ok = await verifyOwner(pin);
    if (ok) {
      onVerified();
    }
    return ok;
  };

  const handleCancel = () => {
    onCancel();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleCancel}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.iconWrap}>
              <ShieldCheck size={24} color={theme.primary} strokeWidth={2} />
            </View>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          <PinPad
            length={4}
            onComplete={handleComplete}
            title="Owner PIN"
            errorMessage="Wrong owner PIN"
            enableLockout
          />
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
  header: { alignItems: 'center', marginBottom: 8 },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.soft,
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
    fontFamily: 'Inter-Regular',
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
