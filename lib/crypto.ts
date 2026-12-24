import * as Crypto from 'expo-crypto';
import {
  getSetting,
  setSetting,
  hasOwnerPin,
  listActiveWorkers,
} from './database';

export async function hashPin(
  pin: string,
  saltHex?: string
): Promise<{ hash: string; salt: string }> {
  let salt: string;
  if (saltHex) {
    salt = saltHex;
  } else {
    const bytes = Crypto.getRandomBytes(16);
    salt = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const hash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${salt}:${pin}`
  );
  return { hash, salt };
}

// ---------- Owner PIN ----------

export async function saveOwnerPin(pin: string): Promise<void> {
  const { hash, salt } = await hashPin(pin);
  await setSetting('owner_pin_hash', hash);
  await setSetting('owner_pin_salt', salt);
}

export async function verifyOwnerPin(pin: string): Promise<boolean> {
  const storedHash = await getSetting('owner_pin_hash');
  const storedSalt = await getSetting('owner_pin_salt');
  if (!storedHash || !storedSalt) return false;
  const { hash } = await hashPin(pin, storedSalt);
  return hash === storedHash;
}

export async function isOwnerPinSet(): Promise<boolean> {
  return await hasOwnerPin();
}

// ---------- Worker PIN ----------

export async function verifyWorkerPin(
  pin: string
): Promise<{ id: string; name: string } | null> {
  const workers = await listActiveWorkers();
  for (const w of workers) {
    const { hash } = await hashPin(pin, w.pinSalt);
    if (hash === w.pinHash) {
      return { id: w.id, name: w.name };
    }
  }
  return null;
}

export async function isPinUnique(pin: string, ignoreWorkerId?: string): Promise<boolean> {
  if (await verifyOwnerPin(pin)) return false;
  const workers = await listActiveWorkers();
  for (const w of workers) {
    if (ignoreWorkerId && w.id === ignoreWorkerId) continue;
    if (!w.pinHash || !w.pinSalt) continue;
    const { hash } = await hashPin(pin, w.pinSalt);
    if (hash === w.pinHash) return false;
  }
  return true;
}

