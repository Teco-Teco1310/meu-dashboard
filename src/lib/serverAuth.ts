import { Redis } from '@upstash/redis'

function getUsers(): Record<string, string> {
  return {
    jaozincosta: process.env.USER_HASH_JAOZINCOSTA ?? '',
    mandyy:      process.env.USER_HASH_MANDYY ?? '',
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export function isValidUser(username: unknown, token: unknown): boolean {
  if (typeof username !== 'string' || typeof token !== 'string') return false
  const expected = getUsers()[username]
  return !!expected && timingSafeEqual(token, expected)
}

export function getRedis() {
  return new Redis({
    url: process.env.KV_REST_API_URL!,
    token: process.env.KV_REST_API_TOKEN!,
  })
}
