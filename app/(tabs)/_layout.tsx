import { Tabs } from 'expo-router';
import {
  Home,
  ScanLine,
  History,
  Store,
  Plus,
  Users,
  Truck,
} from 'lucide-react-native';
import { useApp } from '@/context/AppContext';
import { View, StyleSheet, ViewStyle, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';

export default function TabLayout() {
  const { activeRegister, user } = useApp();
  const insets = useSafeAreaInsets();
  const registerOpen = !!activeRegister;
  const isOwner = user?.role === 'owner';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: '#94A3B8',
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: '#E2E8F0',
          borderTopWidth: 1,
          // Android gesture-nav bars overlap a fixed-height bar; pad the bar
          // with the real inset so tab buttons never sit under it.
          paddingBottom: Math.max(4, insets.bottom),
          paddingTop: 6,
          height: 64 + Math.max(0, insets.bottom - 4),
        },
        tabBarLabelStyle: {
          fontFamily: 'Inter-Medium',
          fontSize: 10,
        },
        tabBarAllowFontScaling: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Register',
          tabBarIcon: ({ color, size }) => (
            <Store color={color} size={size} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="thaans"
        options={{
          title: 'Thaans',
          tabBarIcon: ({ color, size }) => (
            <Home color={color} size={size} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="sell"
        options={{
          title: 'Sell',
          tabBarIcon: ({ color, size }) => (
            <TabSellIcon color={color} size={size} active={registerOpen} />
          ),
        }}
      />
      <Tabs.Screen
        name="scan"
        options={{
          title: 'Scan',
          tabBarIcon: ({ color, size }) => (
            <ScanLine color={color} size={size} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="khata"
        options={{
          title: 'Khata',
          tabBarIcon: ({ color, size }) => (
            <Users color={color} size={size} strokeWidth={2} />
          ),
        }}
      />
      {isOwner ? (
        <Tabs.Screen
          name="expenses"
          options={{
            title: 'Expenses',
            tabBarIcon: ({ color, size }) => (
              <Truck color={color} size={size} strokeWidth={2} />
            ),
          }}
        />
      ) : (
        <Tabs.Screen
          name="expenses"
          options={{ href: null, headerShown: false }}
        />
      )}
      <Tabs.Screen
        name="history"
        options={{
          title: 'History',
          tabBarIcon: ({ color, size }) => (
            <History color={color} size={size} strokeWidth={2} />
          ),
        }}
      />
      {isOwner ? (
        <Tabs.Screen
          name="workers"
          options={{
            title: 'Workers',
            tabBarIcon: ({ color, size }) => (
              <Users color={color} size={size} strokeWidth={2} />
            ),
          }}
        />
      ) : (
        <Tabs.Screen
          name="workers"
          options={{ href: null, headerShown: false }}
        />
      )}
    </Tabs>
  );
}

function TabSellIcon({
  color,
  size,
  active,
}: {
  color: ColorValue;
  size: number;
  active: boolean;
}) {
  return (
    <View style={styles.sellIconWrap}>
      <View
        style={[
          styles.sellIconCircle,
          { backgroundColor: active ? theme.primary : '#CBD5E1' } as ViewStyle,
        ]}
      >
        <Plus color="#FFFFFF" size={size} strokeWidth={2.5} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sellIconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -4,
  },
});
