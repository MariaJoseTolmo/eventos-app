// Pure validation helpers. Each returns a user-facing error message (Spanish) or null when valid.

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PASSWORD_MIN_LENGTH = 8;
export const DISPLAY_NAME_MIN_LENGTH = 2;
export const DISPLAY_NAME_MAX_LENGTH = 50;
export const REMINDER_MIN_MINUTES = 1;
export const REMINDER_MAX_MINUTES = 1440;

export function validateEmail(email: string): string | null {
  const value = email.trim();
  if (!value) return 'Ingresa tu correo electrónico.';
  if (!EMAIL_PATTERN.test(value)) return 'Ingresa un correo electrónico válido.';
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) return 'Ingresa tu contraseña.';
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  }
  return null;
}

export function validateDisplayName(name: string): string | null {
  const value = name.trim();
  if (!value) return 'Ingresa tu nombre.';
  if (value.length < DISPLAY_NAME_MIN_LENGTH) {
    return `El nombre debe tener al menos ${DISPLAY_NAME_MIN_LENGTH} caracteres.`;
  }
  if (value.length > DISPLAY_NAME_MAX_LENGTH) {
    return `El nombre no puede superar los ${DISPLAY_NAME_MAX_LENGTH} caracteres.`;
  }
  return null;
}

export function validateReminderMinutes(value: number | string): string | null {
  const text = String(value).trim();
  if (!text) return 'Ingresa los minutos de anticipación.';
  const minutes = Number(text);
  if (!Number.isInteger(minutes)) return 'Los minutos deben ser un número entero.';
  if (minutes < REMINDER_MIN_MINUTES || minutes > REMINDER_MAX_MINUTES) {
    return `Los minutos deben estar entre ${REMINDER_MIN_MINUTES} y ${REMINDER_MAX_MINUTES}.`;
  }
  return null;
}
