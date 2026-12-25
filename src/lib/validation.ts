// Input rules shared by every form. They mirror the server's (backend dto/Rules.java), which checks them again.
// Two kinds of helpers: `allow*` decide whether a keystroke or paste is accepted (so bad characters never appear in a
// box), and `check*` give the message to show for a value that is incomplete or wrong.

import type { TFunction } from 'i18next'

// ---------------------------------------------------------------- characters allowed in each kind of field

/** A person's name: letters (any script), spaces and . ' ( ) - */
export const PERSON_CHARS = /^[\p{L}\p{M} .'()-]*$/u
/** Names and labels (unit, organization, variety, process, list items): letters, digits, spaces and . , ( ) / & + ' # - */
export const LABEL_CHARS = /^[\p{L}\p{M}\p{N} .,()/&+'#-]*$/u
/** Line codes such as RM-1. */
export const CODE_CHARS = /^[A-Za-z0-9/-]*$/
/** Batch, dryer and silo numbers. */
export const NUMBERING_CHARS = /^[\p{L}\p{N} ,/&+-]*$/u
/** Free text (remarks): anything but < > and control characters. */
// eslint-disable-next-line no-control-regex
export const FREE_TEXT_CHARS = /^[^<>\x00-\x08\x0B\x0C\x0E-\x1F\x7F]*$/
/** Truck numbers while typing: letters, digits, spaces and dashes (shown in capitals). */
export const TRUCK_CHARS = /^[A-Za-z0-9 -]*$/

/**
 * An Indian registration number, compared without spaces and dashes: state code, RTO number (1–2 digits), series
 * (0–3 letters), number (1–4 digits, not all zeros) — AP 39 TA 1234, DL 3C AB 1234 — or the BH series, 22 BH 1234 AA.
 * State codes include the older OR, UA and CT. Same rule as the server (Rules.TRUCK_PLATE).
 */
export const TRUCK_PLATE = /^(?:(?:AN|AP|AR|AS|BR|CG|CH|CT|DD|DL|DN|GA|GJ|HP|HR|JH|JK|KA|KL|LA|LD|MH|ML|MN|MP|MZ|NL|OD|OR|PB|PY|RJ|SK|TG|TN|TR|TS|UA|UK|UP|WB)\d{1,2}[A-Z]{0,3}(?!0+$)\d{1,4}|\d{2}BH(?!0{4})\d{4}[A-Z]{1,2})$/

/** A whole truck number in one of the registration formats above. */
export function checkTruck(value: string, t: TFunction): string | null {
  const v = value.trim()
  if (!v) return t('validation.required')
  const key = v.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  if (!TRUCK_CHARS.test(v) || !/^[A-Za-z0-9]/.test(v) || !TRUCK_PLATE.test(key)) return t('validation.truck')
  return null
}

/** Usernames: lower-case letters, digits, dot, dash, underscore. */
export const USERNAME_CHARS = /^[a-z0-9._-]*$/
/** Longest user ID and full name of a user (the server has the same limits). */
export const USERNAME_MAX = 20
export const PERSON_MAX = 50

const STARTS_WITH_LETTER = /^[\p{L}\p{M}]/u
const STARTS_WITH_LETTER_OR_DIGIT = /^[\p{L}\p{M}\p{N}]/u

/** Whether a reading box may hold this text: up to 999.99 (or 99.9 with one decimal), no signs, letters or symbols. */
export function allowReading(raw: string, decimals = 2): boolean {
  if (raw === '' || raw === '-') return true
  const re = decimals === 1 ? /^\d{0,3}([.,]\d?)?$/ : /^\d{0,3}([.,]\d{0,2})?$/
  return re.test(raw)
}

/** Whether a time box may hold this text while it is being typed (hh:mm, or hhmm). */
export function allowTime(raw: string): boolean {
  return /^\d{0,2}(:\d{0,2})?$/.test(raw) || /^\d{3,4}$/.test(raw)
}

/** Whether a whole-number box may hold this text (0 to max). */
export function allowWholeNumber(raw: string, max = 999): boolean {
  return raw === '' || (/^\d{1,4}$/.test(raw) && Number(raw) <= max)
}

/** Keeps the old value when the new one has a character the field does not take. */
export function accept(next: string, previous: string, allowed: RegExp | ((s: string) => boolean)): string {
  const ok = typeof allowed === 'function' ? allowed(next) : allowed.test(next)
  return ok ? next : previous
}

// ---------------------------------------------------------------- messages for whole values

type Check = string | null

/** "Field: problem", or null when the check passed (forms that show one message at a time). */
export function fieldError(label: string, problem: Check): Check {
  return problem ? `${label}: ${problem}` : null
}

export function checkRequired(value: string, t: TFunction): Check {
  return value.trim() ? null : t('validation.required')
}

export function checkPerson(value: string, t: TFunction, required = true): Check {
  const v = value.trim()
  if (!v) return required ? t('validation.required') : null
  if (v.length < 2 || v.length > PERSON_MAX) return t('validation.length', { min: 2, max: PERSON_MAX })
  if (!PERSON_CHARS.test(v) || !STARTS_WITH_LETTER.test(v)) return t('validation.person')
  return null
}

export function checkLabel(value: string, t: TFunction, max: number, required = true): Check {
  const v = value.trim()
  if (!v) return required ? t('validation.required') : null
  if (v.length > max) return t('validation.max', { max })
  if (!LABEL_CHARS.test(v) || !STARTS_WITH_LETTER_OR_DIGIT.test(v)) return t('validation.label')
  return null
}

/** A variety name: a report keeps at most 30 characters for it, and it has to fit the entry screens. */
export const VARIETY_MAX = 30

/** Line codes are short (RM-1, PB-12): they sit in buttons, chips and table headers. */
export const LINE_CODE_MAX = 8

export function checkCode(value: string, t: TFunction): Check {
  const v = value.trim()
  if (!v) return t('validation.required')
  if (v.length > LINE_CODE_MAX) return t('validation.max', { max: LINE_CODE_MAX })
  if (!/^[A-Za-z0-9][A-Za-z0-9/-]*$/.test(v)) return t('validation.code')
  return null
}

export function checkUsername(value: string, t: TFunction): Check {
  const v = value.trim()
  if (!v) return t('validation.required')
  if (v.length < 3 || v.length > USERNAME_MAX || !USERNAME_CHARS.test(v)) return t('validation.username')
  return null
}

/** A limit (min or max): blank, or 0 to 999.99 with at most 2 decimals. */
export function checkLimit(value: string, t: TFunction): Check {
  const v = value.trim()
  if (!v) return null
  if (!/^\d{1,3}([.,]\d{1,2})?$/.test(v)) return t('validation.reading')
  return null
}

/** The rules for a new password (same as the server). */
export function validateNewPassword(next: string, current: string, t: TFunction): Check {
  if (next.length < 8 || next.length > 72) return t('validation.passwordLength')
  if (!/[A-Za-z]/.test(next) || !/\d/.test(next)) return t('validation.passwordMix')
  if (current && next === current) return t('validation.passwordSame')
  return null
}
