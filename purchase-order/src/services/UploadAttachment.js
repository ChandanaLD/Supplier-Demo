/**
 * Attachment Upload Service
 */
const SA_ODATA_BASE = '/sap/opu/odata/sap/ZSB_PURCAHSE'

async function fetchCsrfToken() {
  try {
    const res = await fetch(`${SA_ODATA_BASE}/`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-CSRF-Token': 'Fetch',
      },
      credentials: 'include',
    })
    const token = res.headers.get('x-csrf-token') || ''
    return token
  } catch {
    return ''
  }
}

export async function uploadAttachmentToSap({ asnNum, fisYear, file, csrfToken, kind = 'general' }) {
  try {
    const url = `${SA_ODATA_BASE}/AsnAttachementSet`
    const buffer = await file.arrayBuffer()
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'Accept': 'application/json',
        'X-CSRF-Token': csrfToken,
        'slug': `${asnNum}/${fisYear}/${file.name}`,
        'AsnNum': asnNum,
        'FisYear': fisYear,
      },
      body: buffer,
      credentials: 'include',
    })

    if (!res.ok) {
      throw new Error(`Attachment upload returned HTTP ${res.status}`)
    }

    return res
  } catch (err) {
    console.error('[uploadAttachmentToSap] Upload failed:', err.message)
    throw err
  }
}

export async function uploadAllAttachments({ asnNum, fisYear, generalAttachments, pdirAttachments }) {
  const allAttachments = [
    ...generalAttachments.map(a => ({ ...a, kind: 'general' })),
    ...pdirAttachments.map(a => ({ ...a, kind: 'pdir' })),
  ]

  if (allAttachments.length === 0) return { uploaded: 0, failed: [] }

  const csrfToken = await fetchCsrfToken()
  let uploaded = 0
  const failed = []

  for (const att of allAttachments) {
    if (!att._file) {
      console.warn(`[UploadAttachment] Skipping "${att.name}" — no _file reference stored`)
      continue
    }
    try {
      await uploadAttachmentToSap({ asnNum, fisYear, file: att._file, csrfToken, kind: att.kind })
      uploaded++
    } catch (err) {
      failed.push({ name: att.name, error: err.message })
    }
  }

  return { uploaded, failed }
}
