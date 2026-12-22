import {
  validateDisplayName,
  validateEmail,
  validateEventEnd,
  validateEventStart,
  validateEventTitle,
  validatePassword,
  validateReminderMinutes,
} from './validators';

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

describe('event validators', () => {
  it('requires a title', () => {
    expect(validateEventTitle('')).toBe('Ingresa el título del evento.');
    expect(validateEventTitle('   ')).toBe('Ingresa el título del evento.');
  });

  it('accepts a title of exactly 120 characters and rejects 121', () => {
    expect(validateEventTitle('a'.repeat(120))).toBeNull();
    expect(validateEventTitle('a'.repeat(121))).toBe('El título no puede superar los 120 caracteres.');
  });

  it('counts the trimmed title', () => {
    expect(validateEventTitle(`  ${'a'.repeat(120)}  `)).toBeNull();
  });

  it('requires a valid start date', () => {
    expect(validateEventStart('')).toBe('Selecciona la fecha de inicio.');
    expect(validateEventStart('not a date')).toBe('Selecciona la fecha de inicio.');
    expect(validateEventStart('2030-01-01T10:00:00')).toBeNull();
  });

  it('rejects an end before the start, accepts equal or later', () => {
    const start = '2030-01-01T10:00:00';
    expect(validateEventEnd(start, '2030-01-01T09:59:00')).toBe('La fecha de término no puede ser anterior al inicio.');
    expect(validateEventEnd(start, start)).toBeNull();
    expect(validateEventEnd(start, '2030-01-01T11:00:00')).toBeNull();
  });

  it('requires an end date', () => {
    expect(validateEventEnd('2030-01-01T10:00:00', '')).toBe('Selecciona la fecha de término.');
  });
});
