import { useCallback, type ClipboardEvent } from 'react'

export function useImagePaste(
  addFile: (file: File) => Promise<void>,
): (e: ClipboardEvent) => void {
  return useCallback(
    (e: ClipboardEvent) => {
      const items = e.clipboardData.items
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        if (item.type.startsWith('image/')) {
          e.preventDefault()
          const file = item.getAsFile()
          if (file) addFile(file)
        }
      }
    },
    [addFile],
  )
}