import { expect, it, vi } from 'vitest'
import { logEvent } from '@/shared/logging/logger.server'

it('drops fields outside the logging allowlist', () => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
  try {
    logEvent({
      event: 'request_failed',
      httpStatus: 500,
      errorCode: 'UNEXPECTED',
      message: 'invented sensitive text',
      url: 'https://app.example.test/private',
      error: new TypeError('invented sensitive error'),
    })
    expect(info).toHaveBeenCalledExactlyOnceWith(
      '{"event":"request_failed","httpStatus":500,"errorCode":"UNEXPECTED"}',
    )
  } finally {
    info.mockRestore()
  }
})
