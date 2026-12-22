import { validateDisplayName, validateEmail, validatePassword, validateReminderMinutes } from './validators';

describe('validateEmail', () => {
  it.each(['', '   '])('rejects empty value %p', (value) => {
    expect(validateEmail(value)).toBe('Ingresa tu correo electrónico.');
  });
  it.each(['plain', 'a@b', 'a b@c.cl', '@c.cl'])('rejects malformed %p', (value) => {
    expect(validateEmail(value)).toBe('Ingresa un correo electrónico válido.');
  });
  it('accepts a valid email, ignoring surrounding spaces', () => {
    expect(validateEmail(' ana@ipss.cl ')).toBeNull();
  });
});

describe('validatePassword', () => {
  it('requires a value', () => {
    expect(validatePassword('')).toBe('Ingresa tu contraseña.');
  });
  it('requires at least 8 characters', () => {
    expect(validatePassword('1234567')).toBe('La contraseña debe tener al menos 8 caracteres.');
  });
  it('accepts exactly 8 characters', () => {
    expect(validatePassword('12345678')).toBeNull();
  });
});

describe('validateDisplayName', () => {
  it('requires a name', () => {
    expect(validateDisplayName('  ')).toBe('Ingresa tu nombre.');
  });
  it('rejects names that are too short or too long', () => {
    expect(validateDisplayName('A')).toMatch(/al menos 2/);
    expect(validateDisplayName('x'.repeat(51))).toMatch(/50/);
  });
  it('accepts a normal name', () => {
    expect(validateDisplayName('Ana')).toBeNull();
  });
});

describe('validateReminderMinutes', () => {
  it('requires a value', () => {
    expect(validateReminderMinutes('')).toBe('Ingresa los minutos de anticipación.');
  });
  it('rejects non-integers', () => {
    expect(validateReminderMinutes('1.5')).toBe('Los minutos deben ser un número entero.');
    expect(validateReminderMinutes('abc')).toBe('Los minutos deben ser un número entero.');
  });
  it.each([0, -5, 1441])('rejects out-of-range %p', (value) => {
    expect(validateReminderMinutes(value)).toBe('Los minutos deben estar entre 1 y 1440.');
  });
  it.each([1, 30, '60', 1440])('accepts %p', (value) => {
    expect(validateReminderMinutes(value)).toBeNull();
  });
});
