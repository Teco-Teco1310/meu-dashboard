// Dados da casa: uma única chave compartilhada entre os dois usuários.
// O POST faz merge por item (last-write-wins), então edições simultâneas
// em aparelhos diferentes não se sobrescrevem.
import { NextRequest, NextResponse } from 'next/server'
import { getRedis, isValidUser } from '@/lib/serverAuth'
import { CasaData, isCasaData, mergeCasa } from '@/lib/casa'

const KEY = 'casa:shared'

export async function GET(req: NextRequest) {
  const u = req.nextUrl.searchParams.get('u') ?? ''
  const token = req.nextUrl.searchParams.get('token') ?? ''
  if (!isValidUser(u, token)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const data = await getRedis().get<CasaData>(KEY)
    return NextResponse.json(isCasaData(data) ? data : null)
  } catch {
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const { username, token, data } = await req.json()
    if (!isValidUser(username, token)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!isCasaData(data)) {
      return NextResponse.json({ error: 'Bad request' }, { status: 400 })
    }
    const redis = getRedis()
    const atual = await redis.get<CasaData>(KEY)
    const merged = isCasaData(atual) ? mergeCasa(atual, data) : data
    await redis.set(KEY, merged)
    return NextResponse.json(merged)
  } catch {
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
