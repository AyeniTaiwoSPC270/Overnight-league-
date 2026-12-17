// Shrinks a phone screenshot to a small JPEG before it is sent anywhere. Screenshots are 2-5 MB; the reader and the
// storage bucket both want well under 1 MB. Browser-only (canvas), so it lives apart from the pure helpers.

/** Returns { blob, base64 } for a JPEG no wider than `maxW`, lowering quality until it is under `maxBytes`. */
export async function shrinkImage(file, maxW = 1600, maxBytes = 900_000) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxW / bmp.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
  let q = 0.85, blob
  do {
    blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', q))
    q -= 0.1
  } while (blob.size > maxBytes && q > 0.3)
  const base64 = await new Promise((resolve) => { const fr = new FileReader(); fr.onload = () => resolve(String(fr.result).split(',')[1]); fr.readAsDataURL(blob) })
  return { blob, base64 }
}
