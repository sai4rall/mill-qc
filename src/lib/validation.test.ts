import { describe, expect, it } from 'vitest'
import type { TFunction } from 'i18next'
import { allowReading, allowTime, checkCode, checkTruck, TRUCK_CHARS, checkLabel, checkPerson, checkUsername, FREE_TEXT_CHARS, LABEL_CHARS, NUMBERING_CHARS, PERSON_CHARS, validateNewPassword } from './validation'

const t = ((key: string) => key) as unknown as TFunction

describe('reading boxes', () => {
  it('take numbers up to 999.99 while typing', () => {
    for (const ok of ['', '-', '1', '12', '123', '12.', '12.3', '12.34', '0.5', '7,25']) expect(allowReading(ok)).toBe(true)
  })
  it('refuse letters, signs, symbols, a 4th digit or a 3rd decimal', () => {
    for (const bad of ['a', '1a', '-1', '+1', '1e3', '12.345', '1234', '12..3', '12%', ' 1', '١٢']) expect(allowReading(bad)).toBe(false)
  })
  it('one-decimal boxes stop at one decimal', () => {
    expect(allowReading('12.3', 1)).toBe(true)
    expect(allowReading('12.34', 1)).toBe(false)
  })
})

describe('time boxes', () => {
  it('take hh:mm or hhmm', () => {
    for (const ok of ['', '0', '09', '09:', '09:3', '09:30', '0930']) expect(allowTime(ok)).toBe(true)
    for (const bad of ['9a', '09:300', 'ab', '09-30', '12345']) expect(allowTime(bad)).toBe(false)
  })
})

describe('text fields', () => {
  it('names: letters of any script, no digits or symbols', () => {
    expect(PERSON_CHARS.test('Ravi Kumar')).toBe(true)
    expect(PERSON_CHARS.test('రవి కుమార్')).toBe(true)
    expect(PERSON_CHARS.test("D'Souza (QC)")).toBe(true)
    expect(PERSON_CHARS.test('Ravi1')).toBe(false)
    expect(PERSON_CHARS.test('<script>')).toBe(false)
    expect(checkPerson('R', t)).toBe('validation.length')
    expect(checkPerson('-Ravi', t)).toBe('validation.person')
    expect(checkPerson('Ravi', t)).toBeNull()
  })
  it('labels, codes, numbering and remarks', () => {
    expect(LABEL_CHARS.test('BPT 5204 (Sona)')).toBe(true)
    expect(LABEL_CHARS.test('x;drop')).toBe(false)
    expect(checkLabel('', t, 30, false)).toBeNull()
    expect(checkLabel('', t, 30)).toBe('validation.required')
    expect(checkCode('RM-1', t)).toBeNull()
    expect(checkCode('RM 1', t)).toBe('validation.code')
    expect(checkCode('DRY-10AB', t)).toBeNull() // 8 characters
    expect(checkCode('MMMMMM33M', t)).toBe('validation.max') // 9: too long for the buttons and headers
    expect(NUMBERING_CHARS.test('3, 4 & 5')).toBe(true)
    expect(NUMBERING_CHARS.test('3;4')).toBe(false)
    expect(FREE_TEXT_CHARS.test('Moisture high; re-dried.')).toBe(true)
    expect(FREE_TEXT_CHARS.test('<b>x</b>')).toBe(false)
  })
  it('usernames and passwords', () => {
    expect(checkUsername('lab.ravi', t)).toBeNull()
    expect(checkUsername('Lab Ravi', t)).toBe('validation.username')
    expect(checkUsername('a'.repeat(20), t)).toBeNull() // 3 to 20 characters
    expect(checkUsername('a'.repeat(21), t)).toBe('validation.username')
    expect(checkUsername('ab', t)).toBe('validation.username')
    expect(checkPerson('A'.repeat(50), t)).toBeNull() // full name: at most 50
    expect(checkPerson('A'.repeat(51), t)).toBe('validation.length')
    expect(validateNewPassword('short1', '', t)).toBe('validation.passwordLength')
    expect(validateNewPassword('longpassword', '', t)).toBe('validation.passwordMix')
    expect(validateNewPassword('Same@1234', 'Same@1234', t)).toBe('validation.passwordSame')
    expect(validateNewPassword('New@12345', 'Old@12345', t)).toBeNull()
  })
})

describe('truck numbers', () => {
  it('take plate-style numbers, with or without spaces and dashes', () => {
    for (const ok of ['AP 39 TA 1234', 'AP39TA1234', 'ts-07-ub-4321', '22 BH 1234 AA', 'DL 3C AB 1234', 'TG 09 A 7', 'RJ 14 5678', 'KA 01 AB 0012'])
      expect(checkTruck(ok, t)).toBeNull()
  })
  it('refuse numbers that are no registration number', () => {
    for (const bad of ['1234', 'ABC1', 'AAAA1', 'XX 39 TA 1234', 'AP TA 1234', 'AP 39 TAXY 1234', 'AP 39 TA 12345', 'AP 39 TA 0000', 'AP 123 TA 1234', '22 BH 1234', '22 BH 0000 AA', 'AP39TA1234X'])
      expect(checkTruck(bad, t), bad).toBe('validation.truck')
  })
  it('refuse symbols, too short or long, or no digits', () => {
    expect(TRUCK_CHARS.test('AP@39')).toBe(false)
    expect(checkTruck('', t)).toBe('validation.required')
    expect(checkTruck('AP1', t)).toBe('validation.truck')
    expect(checkTruck('ABCDEF', t)).toBe('validation.truck')
    expect(checkTruck('AP 39 TA 1234 5678 99', t)).toBe('validation.truck')
    expect(checkTruck('-AP39', t)).toBe('validation.truck')
  })
})
