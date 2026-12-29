import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fitZoom, stepZoom, ZOOM_MIN } from './controleUtils'

/**
 * Tamanho da tabela do controle. "Caber na tela" ajusta a largura inteira ao monitor e
 * se refaz quando a janela ou as linhas mudam; diminuir ou aumentar à mão desliga o ajuste.
 * A escolha fica guardada neste computador (uma para a aba separada, outra para a normal).
 */
export function useTableZoom(storageKey: string, fitByDefault: boolean, content: unknown) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [saved] = useState(() => localStorage.getItem(storageKey))
  const savedZoom = Number(saved)
  const [zoom, setZoom] = useState(savedZoom >= 0.3 && savedZoom <= 2 ? savedZoom : 1)
  const [isFit, setIsFit] = useState(saved ? saved === 'fit' : fitByDefault)

  const measure = useCallback(() => {
    const box = boxRef.current
    const table = box?.querySelector('table')
    if (!box || !table) return
    // Mede no tamanho normal: reduzida, a tabela estica para encher a tela.
    const current = table.style.getPropertyValue('zoom')
    table.style.setProperty('zoom', '1')
    let next = fitZoom(box.clientWidth, box.scrollWidth)
    table.style.setProperty('zoom', String(next))
    // A letra reduzida não encolhe na proporção exata: tira de 1 em 1% até não sobrar nada.
    while (next > ZOOM_MIN && box.scrollWidth > box.clientWidth) {
      next = Math.round(next * 100 - 1) / 100
      table.style.setProperty('zoom', String(next))
    }
    table.style.setProperty('zoom', current)
    setZoom(next)
  }, [])

  useLayoutEffect(() => {
    if (isFit) measure()
  }, [isFit, measure, content])

  useEffect(() => {
    if (!isFit) return
    window.addEventListener('resize', measure)
    // A letra do site pode chegar depois da tabela e mudar a largura.
    void document.fonts?.ready.then(measure)
    return () => window.removeEventListener('resize', measure)
  }, [isFit, measure])

  const change = (direction: 1 | -1) => {
    const next = stepZoom(zoom, direction)
    setIsFit(false)
    setZoom(next)
    localStorage.setItem(storageKey, String(next))
  }
  const fit = () => {
    setIsFit(true)
    localStorage.setItem(storageKey, 'fit')
  }

  return { boxRef, zoom, isFit, change, fit }
}
