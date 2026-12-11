// Per-tab session state stored in sessionStorage so four tabs of the same
// browser act as four distinct players, while a tab reload keeps the same seat.

const TOKEN_KEY = "loup-garou:token";
const ROOM_CODE_KEY = "loup-garou:room-code";
const PLAYER_NAME_KEY = "loup-garou:player-name";

export interface SavedRoom {
  code: string;
  name: string;
}

export function getToken(storage: Storage = sessionStorage): string {
  const existing = storage.getItem(TOKEN_KEY);
  if (existing) {
    return existing;
  }

  const token = crypto.randomUUID();
  storage.setItem(TOKEN_KEY, token);
  return token;
}

export function saveRoom(
  code: string,
  name: string,
  storage: Storage = sessionStorage,
): void {
  const normalizedCode = code.trim().toUpperCase();
  const normalizedName = name.trim();
  if (!normalizedCode || !normalizedName) {
    return;
  }

  storage.setItem(ROOM_CODE_KEY, normalizedCode);
  storage.setItem(PLAYER_NAME_KEY, normalizedName);
}

export function getSavedRoom(storage: Storage = sessionStorage): SavedRoom | null {
  const code = storage.getItem(ROOM_CODE_KEY);
  const name = storage.getItem(PLAYER_NAME_KEY);
  if (!code || !name) {
    return null;
  }

  return { code, name };
}

export function clearSavedRoom(storage: Storage = sessionStorage): void {
  storage.removeItem(ROOM_CODE_KEY);
  storage.removeItem(PLAYER_NAME_KEY);
}
