import { formatBytes } from '../../utils/formatBytes'

export function ByteValue({ bytes, missing = 'No usage data' }: {
  bytes: number | string | null | undefined
  missing?: string
}) {
  const formatted = formatBytes(typeof bytes === 'string' ? bytes.trim() : bytes)
  return formatted === '—' ? <small>{missing}</small> : formatted
}
