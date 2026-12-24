import { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import QRCodeLib from 'qrcode';

interface QRCodeProps {
  value: string;
  size?: number;
  color?: string;
  backgroundColor?: string;
}

export function QRCode({
  value,
  size = 220,
  color = '#0F172A',
  backgroundColor = '#FFFFFF',
}: QRCodeProps) {
  const matrix = useMemo(() => {
    const qr = QRCodeLib.create(value, { errorCorrectionLevel: 'M' });
    return qr.modules;
  }, [value]);

  const n = matrix.size;
  const cellSize = size / n;

  return (
    <View
      style={[
        styles.container,
        { width: size, height: size, backgroundColor },
      ]}
    >
      {Array.from({ length: n }).map((_, row) => (
        <View key={row} style={styles.row}>
          {Array.from({ length: n }).map((_, col) => {
            const filled = matrix.data[row * n + col] === 1;
            if (!filled) {
              return (
                <View key={col} style={{ width: cellSize, height: cellSize }} />
              );
            }
            return (
              <View
                key={col}
                style={{
                  width: cellSize,
                  height: cellSize,
                  backgroundColor: color,
                }}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 0,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
  },
});
