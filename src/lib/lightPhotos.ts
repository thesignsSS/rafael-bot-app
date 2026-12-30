import { isTouchDevice } from './device'

/** Abaixo disso a foto já é leve (as do WhatsApp, por exemplo): vai como está. */
const LIGHT_BYTES = 1024 * 1024
/** Lado maior: uma folha A4 inteira fica com cerca de 220 pontos por polegada, letra miúda legível. */
const MAX_SIDE = 2560
const JPEG_QUALITY = 0.85

/** Só foto da câmera (JPG) pesada. PDF, PNG e o resto nunca são mexidos. */
export function isHeavyPhoto(file: { type: string; size: number }): boolean {
  return file.type === 'image/jpeg' && file.size > LIGHT_BYTES
}

/** Tamanho final, na mesma proporção; nunca aumenta. */
export function fitPhoto(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** No celular, diminui a foto antes de enviar. Se algo der errado, vai a original. */
export async function lightPhoto(file: File): Promise<File> {
  if (!isTouchDevice() || !isHeavyPhoto(file)) return file
  let bitmap: ImageBitmap | null = null
  try {
    // "from-image": a foto tirada com o celular deitado continua em pé.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const canvas = document.createElement('canvas')
    Object.assign(canvas, fitPhoto(bitmap.width, bitmap.height))
    const context = canvas.getContext('2d')
    if (!context) return file
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name, { type: 'image/jpeg', lastModified: file.lastModified })
  } catch (error) {
    console.error('Não foi possível diminuir a foto; vai a original:', error)
    return file
  } finally {
    bitmap?.close()
  }
}
