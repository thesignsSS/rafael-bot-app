import { describe, expect, it } from 'vitest'
import { fitPhoto, isHeavyPhoto } from '../src/lib/lightPhotos'

const MB = 1024 * 1024

describe('fotos leves no celular', () => {
  it('só mexe em foto JPG pesada', () => {
    expect(isHeavyPhoto({ type: 'image/jpeg', size: 5 * MB })).toBe(true)
    expect(isHeavyPhoto({ type: 'image/jpeg', size: 300 * 1024 })).toBe(false)
    expect(isHeavyPhoto({ type: 'image/png', size: 5 * MB })).toBe(false)
    expect(isHeavyPhoto({ type: 'application/pdf', size: 20 * MB })).toBe(false)
  })

  it('mantém a proporção e nunca aumenta', () => {
    expect(fitPhoto(4000, 3000)).toEqual({ width: 2560, height: 1920 })
    expect(fitPhoto(3000, 4000)).toEqual({ width: 1920, height: 2560 })
    expect(fitPhoto(1200, 900)).toEqual({ width: 1200, height: 900 })
  })
})
