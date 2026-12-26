import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import * as Linking from 'expo-linking';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import {
  isOwnerPinSet,
  verifyOwnerPin,
  verifyWorkerPin,
} from '@/lib/crypto';
import {
  listWorkers,
  listActiveWorkers,
  resetDbForRetry,
  getActiveRegister,
  openRegister,
  closeRegister,
} from '@/lib/database';
import type { RegisterSession, Worker } from '@/lib/types';

export type AppState =
  | 'loading'
  | 'onboarding'
  | 'locked'
  | 'ready'
  | 'migration_error';

export type UserRole = 'owner' | 'worker';

export interface CurrentUser {
  role: UserRole;
  id: string;
  name: string;
}

interface AppContextValue {
  state: AppState;
  user: CurrentUser | null;
  activeRegister: RegisterSession | null;
  workers: Worker[];
  biometricsAvailable: boolean;
  migrationError: string | null;
  retryStartup: () => Promise<void>;
  loginWithPin: (pin: string) => Promise<boolean>;
  loginWithBiometrics: () => Promise<boolean>;
  completeOnboarding: () => Promise<void>;
  refreshWorkers: () => Promise<void>;
  refreshRegister: () => Promise<void>;
  startRegister: () => Promise<void>;
  endRegister: () => Promise<void>;
  verifyOwner: (pin: string) => Promise<boolean>;
  logout: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>('loading');
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [activeRegister, setActiveRegister] = useState<RegisterSession | null>(
    null
  );
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const refreshWorkers = useCallback(async () => {
    const list = await listWorkers();
    setWorkers(list);
  }, []);

  const refreshRegister = useCallback(async () => {
    const reg = await getActiveRegister();
    setActiveRegister(reg);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const hasOwner = await isOwnerPinSet();
        if (!hasOwner) {
          setState('onboarding');
        } else {
          setState('locked');
        }
        await refreshWorkers();
        await refreshRegister();
      } catch (e) {
        // Migration failures land here with the error preserved for the
        // startup screen; the version was not bumped so a retry is safe.
        console.warn('Startup failed:', e);
        setDbError(
          e instanceof Error ? e.message : 'The database could not be opened.'
        );
        setState('migration_error');
        return;
      }

      if (Platform.OS !== 'web') {
        try {
          const compat = await LocalAuthentication.hasHardwareAsync();
          const enrolled = await LocalAuthentication.isEnrolledAsync();
          setBiometricsAvailable(compat && enrolled);
        } catch {
          setBiometricsAvailable(false);
        }
      }
    })();
  }, [refreshWorkers, refreshRegister]);

  const completeOnboarding = useCallback(async () => {
    setState('ready');
  }, []);

  const loginWithPin = useCallback(
    async (pin: string): Promise<boolean> => {
      const ownerOk = await verifyOwnerPin(pin);
      if (ownerOk) {
        setUser({ role: 'owner', id: 'owner', name: 'Owner' });
        setState('ready');
        return true;
      }
      const worker = await verifyWorkerPin(pin);
      if (worker) {
        setUser({ role: 'worker', id: worker.id, name: worker.name });
        setState('ready');
        return true;
      }
      return false;
    },
    []
  );

  const loginWithBiometrics = useCallback(async (): Promise<boolean> => {
    if (Platform.OS === 'web') return false;
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Thaan Store',
        fallbackLabel: 'Use PIN',
      });
      if (result.success) {
        const list = await listActiveWorkers();
        if (list.length > 0) {
          const first = list[0];
          setUser({ role: 'worker', id: first.id, name: first.name });
          setState('ready');
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  }, []);

  const startRegister = useCallback(async () => {
    if (!user) return;
    const id = Crypto.randomUUID();
    await openRegister(id, Date.now(), user.name);
    await refreshRegister();
  }, [user, refreshRegister]);

  const endRegister = useCallback(async () => {
    if (!activeRegister || !user) return;
    await closeRegister(activeRegister.id, Date.now(), user.name);
    await refreshRegister();
  }, [activeRegister, user, refreshRegister]);

  const verifyOwner = useCallback(async (pin: string): Promise<boolean> => {
    return await verifyOwnerPin(pin);
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setState('locked');
  }, []);

  const retryStartup = useCallback(async () => {
    resetDbForRetry();
    setState('loading');
    try {
      const hasOwner = await isOwnerPinSet();
      setState(hasOwner ? 'locked' : 'onboarding');
      await refreshWorkers();
      await refreshRegister();
    } catch (e) {
      console.warn('Startup retry failed:', e);
      setDbError(
        e instanceof Error ? e.message : 'The database could not be opened.'
      );
      setState('migration_error');
    }
  }, [refreshWorkers, refreshRegister]);

  const value: AppContextValue = {
    state,
    user,
    activeRegister,
    workers,
    biometricsAvailable,
    migrationError: dbError,
    retryStartup,
    loginWithPin,
    loginWithBiometrics,
    completeOnboarding,
    refreshWorkers,
    refreshRegister,
    startRegister,
    endRegister,
    verifyOwner,
    logout,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

export function openWhatsApp(url: string) {
  Linking.openURL(url);
}
