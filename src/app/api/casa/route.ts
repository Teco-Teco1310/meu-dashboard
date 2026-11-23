// Dados da casa: uma única chave compartilhada entre os dois usuários.
// O POST faz merge por item (last-write-wins), então edições simultâneas
// em aparelhos diferentes não se sobrescrevem.
import { Redis } from '@upstash/redis'
import { NextResponse } from 'next/server'
import { authenticate } from '@/lib/server-auth'
import { CasaData, isCasaData, mergeCasa } from '@/lib/casa'

const KEY = 'casa:shared'

function getRedis(): Redis | null {
  const url = process.env.KV_REST_API_URL
  const token = process.env.KV_REST_API_TOKEN
  return url && token ? new Redis({ url, token }) : null
}

export async function GET(req: Request) {
  if (!authenticate(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const redis = getRedis()
  if (!redis) return NextResponse.json({ error: 'Sync not configured' }, { status: 503 })
  try {
    const data = await redis.get<CasaData>(KEY)
    return NextResponse.json(isCasaData(data) ? data : null, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Storage unavailable' }, { status: 503 })
  }
}

export async function POST(req: Request) {
  if (!authenticate(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const redis = getRedis()
  if (!redis) return NextResponse.json({ error: 'Sync not configured' }, { status: 503 })

  let data: unknown
  try {
    data = (await req.json())?.data
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }
  if (!isCasaData(data)) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }

  try {
    const atual = await redis.get<CasaData>(KEY)
    const merged = isCasaData(atual) ? mergeCasa(atual, data) : data
    await redis.set(KEY, merged)
    return NextResponse.json(merged)
  } catch {
    return NextResponse.json({ error: 'Storage unavailable' }, { status: 503 })
  }
}
