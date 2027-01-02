import { StatusMessage } from '@/shared/components/StatusMessage/StatusMessage'

type Props = {
  message?: string
  error: string
}

export function StatusMessages({ message, error }: Props) {
  return (
    <>
      {message && <StatusMessage kind="success">{message}</StatusMessage>}
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
    </>
  )
}
