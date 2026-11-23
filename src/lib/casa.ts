// Módulo Casa — tipos, regras e merge. Sem dependências de browser:
// usado tanto no client (store) quanto no server (/api/casa).
import { addDays, differenceInCalendarDays, differenceInCalendarWeeks, format, parseISO, startOfWeek } from 'date-fns'

// ─── Pessoas ─────────────────────────────────────────────────────────────────

export type PessoaId = 'mandyy' | 'jaozincosta'
export type Responsavel = PessoaId | 'ambos'

export const PESSOAS: Record<PessoaId, { nome: string; inicial: string; cor: string; corAtiva: string; barra: string }> = {
  mandyy:      { nome: 'Amanda', inicial: 'A', cor: 'text-pink-300', corAtiva: 'bg-pink-500/25 text-pink-200 border-pink-500/50', barra: 'bg-pink-400' },
  jaozincosta: { nome: 'João',   inicial: 'J', cor: 'text-sky-300',  corAtiva: 'bg-sky-500/25 text-sky-200 border-sky-500/50',   barra: 'bg-sky-400' },
}
export const PESSOA_IDS = Object.keys(PESSOAS) as PessoaId[]

export function isPessoa(u: string): u is PessoaId {
  return u in PESSOAS
}

export function outraPessoa(p: Responsavel): Responsavel {
  if (p === 'ambos') return 'ambos'
  return p === 'mandyy' ? 'jaozincosta' : 'mandyy'
}

export function nomeResponsavel(r: Responsavel): string {
  return r === 'ambos' ? 'Ambos' : PESSOAS[r].nome
}

/** Valor de `RegistroFeito.por` quando quem limpou foi a diarista. */
export const DIARISTA = 'diarista'

export function nomeQuemFez(por: string): string {
  if (por === DIARISTA) return 'Diarista'
  return isPessoa(por) ? PESSOAS[por].nome : por
}

// ─── Tipos ───────────────────────────────────────────────────────────────────

export interface RegistroFeito {
  data: string        // yyyy-MM-dd
  por: string         // username
}

export interface CasaTarefa {
  id: string
  nome: string
  emoji: string
  frequenciaDias: number
  lembrete: string
  historico: RegistroFeito[]   // mais recente primeiro (máx. 20)
  // Rodízio: `responsavelBase` vale nas semanas pares (desde EPOCA); se `revezar`,
  // nas semanas ímpares fica a outra pessoa. A UI nunca mostra a base direto.
  responsavelBase: Responsavel
  revezar: boolean
  adiadoAte?: string           // yyyy-MM-dd — empurra a próxima data sem registrar como feita
  diarista?: boolean           // pré-selecionada no "Diarista veio"
  removida?: boolean
  t: number                    // último update (ms) — usado no merge
}

export interface EscalaItem {
  r: Responsavel | null        // null = volta ao automático
  t: number
}

export interface CasaData {
  tarefas: CasaTarefa[]
  escala: Record<string, EscalaItem>   // chave `${semana}|${tarefaId}`
}

// ─── Datas ───────────────────────────────────────────────────────────────────

const EPOCA = '2026-01-05' // segunda-feira de referência do rodízio

export const hojeISO = () => format(new Date(), 'yyyy-MM-dd')

export function semanaDe(d: Date | string): string {
  const date = typeof d === 'string' ? parseISO(d) : d
  return format(startOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd')
}

function paridadeSemana(semana: string): 0 | 1 {
  const idx = differenceInCalendarWeeks(parseISO(semana), parseISO(EPOCA), { weekStartsOn: 1 })
  return (((idx % 2) + 2) % 2) as 0 | 1
}

export const escalaKey = (semana: string, tarefaId: string) => `${semana}|${tarefaId}`

// ─── Responsável da semana ───────────────────────────────────────────────────

export function responsavelAutomatico(t: CasaTarefa, semana: string): Responsavel {
  if (!t.revezar || t.responsavelBase === 'ambos') return t.responsavelBase
  return paridadeSemana(semana) === 0 ? t.responsavelBase : outraPessoa(t.responsavelBase)
}

export function responsavelDaSemana(
  t: CasaTarefa, semana: string, escala: CasaData['escala']
): { r: Responsavel; manual: boolean } {
  const o = escala[escalaKey(semana, t.id)]
  if (o?.r) return { r: o.r, manual: true }
  return { r: responsavelAutomatico(t, semana), manual: false }
}

/** Base que faz o rodízio resultar em `r` na `semana` informada. */
export function baseParaSemana(r: Responsavel, revezar: boolean, semana: string): Responsavel {
  if (!revezar || r === 'ambos') return r
  return paridadeSemana(semana) === 0 ? r : outraPessoa(r)
}

// ─── Status ──────────────────────────────────────────────────────────────────

export type StatusTarefa = 'atrasada' | 'hoje' | 'amanha' | 'em_dia' | 'nunca'

export interface InfoTarefa {
  ultimaVez?: string
  feitoPor?: string
  proxima?: string
  diasParaProxima: number   // negativo = atrasada
  status: StatusTarefa
  adiada: boolean
}

export function infoTarefa(t: CasaTarefa, hoje: string): InfoTarefa {
  const ultimo = t.historico[0]
  let proxima = ultimo ? format(addDays(parseISO(ultimo.data), t.frequenciaDias), 'yyyy-MM-dd') : undefined
  const adiada = !!t.adiadoAte && (!proxima || t.adiadoAte > proxima)
  if (adiada) proxima = t.adiadoAte
  if (!proxima) return { diasParaProxima: 0, status: 'nunca', adiada: false }
  const dias = differenceInCalendarDays(parseISO(proxima), parseISO(hoje))
  const status: StatusTarefa = dias < 0 ? 'atrasada' : dias === 0 ? 'hoje' : dias === 1 ? 'amanha' : 'em_dia'
  return { ultimaVez: ultimo?.data, feitoPor: ultimo?.por, proxima, diasParaProxima: dias, status, adiada }
}

/** Nova data ao adiar `dias`: conta a partir da próxima data (ou de hoje, se já venceu). */
export function dataAdiada(t: CasaTarefa, dias: number, hoje: string): string {
  const { proxima } = infoTarefa(t, hoje)
  const base = proxima && proxima > hoje ? proxima : hoje
  return format(addDays(parseISO(base), dias), 'yyyy-MM-dd')
}

export const precisaFazer = (s: StatusTarefa) => s === 'atrasada' || s === 'hoje' || s === 'nunca'

export function labelFrequencia(dias: number): string {
  if (dias === 1) return 'Diária'
  if (dias === 7) return 'Semanal'
  if (dias === 14) return 'Quinzenal'
  if (dias === 30) return 'Mensal'
  return `A cada ${dias} dias`
}

/** Quantas vezes por semana a tarefa acontece — usado para equilibrar a escala. */
export const cargaSemanal = (t: CasaTarefa) => 7 / t.frequenciaDias

// ─── Merge (last-write-wins por item) ────────────────────────────────────────

export function mergeCasa(a: CasaData, b: CasaData): CasaData {
  const tarefas = new Map<string, CasaTarefa>()
  for (const t of [...(a.tarefas ?? []), ...(b.tarefas ?? [])]) {
    const atual = tarefas.get(t.id)
    if (!atual || t.t > atual.t) tarefas.set(t.id, t)
  }
  const escala: CasaData['escala'] = { ...(a.escala ?? {}) }
  for (const [k, v] of Object.entries(b.escala ?? {})) {
    if (!escala[k] || v.t > escala[k].t) escala[k] = v
  }
  return { tarefas: [...tarefas.values()], escala }
}

/** true se `a` já contém tudo que `b` tem (mesmas versões ou mais novas). */
export function contem(a: CasaData, b: CasaData): boolean {
  const ta = new Map(a.tarefas.map((t) => [t.id, t.t]))
  for (const t of b.tarefas) if ((ta.get(t.id) ?? -1) < t.t) return false
  for (const [k, v] of Object.entries(b.escala)) if ((a.escala[k]?.t ?? -1) < v.t) return false
  return true
}

export function isCasaData(x: unknown): x is CasaData {
  return !!x && typeof x === 'object' && Array.isArray((x as CasaData).tarefas)
    && typeof (x as CasaData).escala === 'object' && (x as CasaData).escala !== null
}

// ─── Tarefas padrão ──────────────────────────────────────────────────────────
// IDs fixos: se os dois aparelhos criarem os padrões ao mesmo tempo, o merge não duplica.

const PADRAO: { id: string; nome: string; emoji: string; frequenciaDias: number; lembrete: string; semanaAtual: Responsavel }[] = [
  { id: 'padrao-roupas',   nome: 'Lavar e estender roupas',   emoji: '🧺', frequenciaDias: 3, lembrete: 'Separar brancas e coloridas', semanaAtual: 'mandyy' },
  { id: 'padrao-loucas',   nome: 'Lavar e guardar louças',    emoji: '🍽️', frequenciaDias: 1, lembrete: 'Não deixar acumular pro dia seguinte', semanaAtual: 'jaozincosta' },
  { id: 'padrao-aspirar',  nome: 'Aspirar e/ou passar pano',  emoji: '🧹', frequenciaDias: 7, lembrete: '', semanaAtual: 'jaozincosta' },
  { id: 'padrao-lencol',   nome: 'Trocar lençol e fronhas',   emoji: '🛏️', frequenciaDias: 7, lembrete: 'Lavar junto com as toalhas', semanaAtual: 'jaozincosta' },
  { id: 'padrao-banheiro', nome: 'Limpeza básica do banheiro', emoji: '🚿', frequenciaDias: 7, lembrete: 'Pia, vaso, box e espelho', semanaAtual: 'mandyy' },
  { id: 'padrao-cozinhar', nome: 'Cozinhar',                  emoji: '🍳', frequenciaDias: 1, lembrete: '', semanaAtual: 'mandyy' },
]

export function tarefasPadrao(): CasaTarefa[] {
  const semana = semanaDe(new Date())
  return PADRAO.map(({ semanaAtual, ...p }) => ({
    ...p,
    historico: [],
    revezar: true,
    responsavelBase: baseParaSemana(semanaAtual, true, semana),
    t: 1, // bem antigo: qualquer edição real vence no merge
  }))
}
