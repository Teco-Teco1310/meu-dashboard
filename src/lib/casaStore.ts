'use client'
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getToken, getUsername } from './auth'
import {
  CasaData, CasaTarefa, DIARISTA, RegistroFeito, Responsavel, baseParaSemana, contem,
  dataAdiada, escalaKey, hojeISO, isCasaData, mergeCasa, responsavelDaSemana, tarefasPadrao,
} from './casa'

// ─── Store ───────────────────────────────────────────────────────────────────

interface CasaState extends CasaData {
  rev: number   // incrementa a cada mudança local → dispara push

  addTarefa: (t: Pick<CasaTarefa, 'nome' | 'emoji' | 'frequenciaDias' | 'lembrete' | 'revezar'>, responsavel: Responsavel, semana: string) => void
  updateTarefa: (id: string, t: Partial<Omit<CasaTarefa, 'id' | 't'>>) => void
  removeTarefa: (id: string) => void
  marcarFeita: (id: string, data?: string) => void
  desfazerUltima: (id: string) => void
  adiar: (id: string, dias: number) => void
  cancelarAdiamento: (id: string) => void
  registrarDiarista: (ids: string[], data: string) => void
  setResponsavel: (semana: string, tarefaId: string, r: Responsavel | null) => void
  setEscalaSemana: (semana: string, mapa: Record<string, Responsavel | null>) => void
  setRevezar: (id: string, revezar: boolean, semana: string) => void
  seedPadrao: () => void
  aplicarRemoto: (d: CasaData) => void
}

const uid = () => Math.random().toString(36).slice(2, 9)
const MAX_HISTORICO = 20

const comRegistro = (historico: RegistroFeito[], data: string, por: string) =>
  [{ data, por }, ...historico].sort((a, b) => (a.data < b.data ? 1 : -1)).slice(0, MAX_HISTORICO)

export const useCasa = create<CasaState>()(
  persist(
    (set) => {
      const editTarefa = (id: string, fn: (t: CasaTarefa) => Partial<CasaTarefa>) =>
        set((s) => ({
          rev: s.rev + 1,
          tarefas: s.tarefas.map((t) => (t.id === id ? { ...t, ...fn(t), t: Date.now() } : t)),
        }))

      return {
        tarefas: [],
        escala: {},
        rev: 0,

        addTarefa: (t, responsavel, semana) => set((s) => ({
          rev: s.rev + 1,
          tarefas: [...s.tarefas, {
            ...t, id: uid(), historico: [], t: Date.now(),
            responsavelBase: baseParaSemana(responsavel, t.revezar, semana),
          }],
        })),

        updateTarefa: (id, patch) => editTarefa(id, () => patch),

        // Tombstone (em vez de apagar) para o merge não ressuscitar a tarefa
        removeTarefa: (id) => editTarefa(id, () => ({ removida: true })),

        marcarFeita: (id, data = hojeISO()) => editTarefa(id, (t) => ({
          historico: comRegistro(t.historico, data, getUsername()),
          adiadoAte: undefined,
        })),

        desfazerUltima: (id) => editTarefa(id, (t) => ({ historico: t.historico.slice(1) })),

        adiar: (id, dias) => editTarefa(id, (t) => ({ adiadoAte: dataAdiada(t, dias, hojeISO()) })),

        cancelarAdiamento: (id) => editTarefa(id, () => ({ adiadoAte: undefined })),

        // Registra as tarefas selecionadas como feitas pela diarista e lembra a seleção
        registrarDiarista: (ids, data) => set((s) => {
          const agora = Date.now()
          return {
            rev: s.rev + 1,
            tarefas: s.tarefas.map((t) => {
              const inclui = ids.includes(t.id)
              if (t.removida || (!inclui && !t.diarista)) return t
              return inclui
                ? { ...t, diarista: true, historico: comRegistro(t.historico, data, DIARISTA), adiadoAte: undefined, t: agora }
                : { ...t, diarista: false, t: agora }
            }),
          }
        }),

        setResponsavel: (semana, tarefaId, r) => set((s) => ({
          rev: s.rev + 1,
          escala: { ...s.escala, [escalaKey(semana, tarefaId)]: { r, t: Date.now() } },
        })),

        setEscalaSemana: (semana, mapa) => set((s) => {
          const t = Date.now()
          const escala = { ...s.escala }
          for (const [id, r] of Object.entries(mapa)) escala[escalaKey(semana, id)] = { r, t }
          return { rev: s.rev + 1, escala }
        }),

        // Liga/desliga o rodízio mantendo quem está na semana exibida
        setRevezar: (id, revezar, semana) => set((s) => {
          const tarefa = s.tarefas.find((t) => t.id === id)
          if (!tarefa) return s
          const { r } = responsavelDaSemana(tarefa, semana, s.escala)
          return {
            rev: s.rev + 1,
            tarefas: s.tarefas.map((t) => t.id === id
              ? { ...t, revezar, responsavelBase: baseParaSemana(r, revezar, semana), t: Date.now() }
              : t),
          }
        }),

        seedPadrao: () => set((s) => (s.tarefas.length ? s : { rev: s.rev + 1, tarefas: tarefasPadrao() })),

        aplicarRemoto: (d) => set((s) => mergeCasa({ tarefas: s.tarefas, escala: s.escala }, d)),
      }
    },
    { name: 'casa-shared-v1' }
  )
)

export const tarefasAtivas = (tarefas: CasaTarefa[]) => tarefas.filter((t) => !t.removida)

// ─── Sync ────────────────────────────────────────────────────────────────────

const POLL_MS = 20_000

function authHeader(): string | null {
  const u = getUsername()
  const token = getToken()
  return u && token ? `Bearer ${u}:${token}` : null
}

async function fetchCasa(): Promise<{ ok: boolean; data: CasaData | null }> {
  const auth = authHeader()
  if (!auth) return { ok: false, data: null }
  try {
    const res = await fetch('/api/casa', { headers: { Authorization: auth }, cache: 'no-store' })
    if (!res.ok) return { ok: false, data: null }
    const json = await res.json()
    return { ok: true, data: isCasaData(json) ? json : null }
  } catch {
    return { ok: false, data: null }
  }
}

async function pushCasa(data: CasaData): Promise<CasaData | null> {
  const auth = authHeader()
  if (!auth) return null
  try {
    const res = await fetch('/api/casa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: auth },
      body: JSON.stringify({ data }),
    })
    if (!res.ok) return null
    const json = await res.json()
    return isCasaData(json) ? json : null
  } catch {
    return null
  }
}

const snapshot = (): CasaData => {
  const { tarefas, escala } = useCasa.getState()
  return { tarefas, escala }
}

/**
 * Mantém os dados da casa sincronizados entre os dois usuários:
 * busca ao abrir, a cada 20s e ao voltar pro app; envia (com debounce) após cada mudança local.
 */
export function useCasaSync(enabled: boolean) {
  const rev = useCasa((s) => s.rev)
  const [syncing, setSyncing] = useState(false)
  const ready = useRef(false)
  const pushTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // Busca inicial + polling
  useEffect(() => {
    if (!enabled) return
    let cancelled = false

    async function pull(initial = false) {
      if (initial) setSyncing(true)
      const { ok, data } = await fetchCasa()
      if (cancelled) return
      if (initial) useCasa.getState().seedPadrao()
      if (ok && data) useCasa.getState().aplicarRemoto(data)
      // Servidor vazio ou desatualizado em relação ao local → envia
      if (ok && (!data || !contem(data, snapshot()))) await pushCasa(snapshot()).then((m) => m && useCasa.getState().aplicarRemoto(m))
      if (initial) { ready.current = true; setSyncing(false) }
    }

    pull(true)
    const interval = setInterval(() => { if (document.visibilityState === 'visible') pull() }, POLL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') pull() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      cancelled = true
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [enabled])

  // Push com debounce após mudanças locais
  useEffect(() => {
    if (!enabled || !ready.current || rev === 0) return
    clearTimeout(pushTimer.current)
    pushTimer.current = setTimeout(async () => {
      const merged = await pushCasa(snapshot())
      if (merged) useCasa.getState().aplicarRemoto(merged)
    }, 800)
    return () => clearTimeout(pushTimer.current)
  }, [enabled, rev])

  return syncing
}
