import { compare, hash } from 'bcryptjs';

export const BCRYPT_COST = 12;

export const hashPassword = (plain: string) => hash(plain, BCRYPT_COST);

/** Never throws on a malformed stored hash: that simply does not match. */
export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  try {
    return await compare(plain, stored);
  } catch {
    return false;
  }
}

let dummy: Promise<string> | undefined;
/** A real hash of a random value, checked when the username does not exist so both paths take the same time. */
export function verifyAgainstDummy(plain: string): Promise<boolean> {
  dummy ??= hash(crypto.randomUUID(), BCRYPT_COST);
  return dummy.then((h) => verifyPassword(plain, h)).then(() => false);
}
