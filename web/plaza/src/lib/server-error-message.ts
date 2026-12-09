export function requireServerSuccess<T>(payload: T): T {
  if (
    payload &&
    typeof payload === 'object' &&
    'success' in payload &&
    (payload as { success?: boolean }).success === false
  ) {
    throw new Error(
      (payload as { message?: string }).message || '请求失败'
    )
  }
  return payload
}
