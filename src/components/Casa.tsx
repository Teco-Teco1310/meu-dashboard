'use client'
import { useEffect, useMemo, useState } from 'react'
import { addWeeks, format, parseISO, addDays, differenceInCalendarDays } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import {
  Plus, X, Check, Repeat, Shuffle, ArrowLeftRight, RotateCcw,
  ChevronLeft, ChevronRight, Bell, Trash2, ListChecks, CalendarDays,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { getUsername } from '@/lib/auth'
import { useCasa, tarefasAtivas } from '@/lib/casaStore'
import {
  CasaTarefa, InfoTarefa, PESSOAS, PESSOA_IDS, PessoaId, Responsavel, StatusTarefa,
  baseParaSemana, cargaSemanal, hojeISO, infoTarefa, isPessoa, labelFrequencia,
  nomeQuemFez, nomeResponsavel, outraPessoa, precisaFazer, responsavelDaSemana, semanaDe,
} from '@/lib/casa'

type Aba = 'tarefas' | 'semana'
type Filtro = 'todas' | 'minhas' | 'pendentes'

const COR_STATUS: Record<StatusTarefa, string> = {
  atrasada: 'text-red-400',
  nunca:    'text-amber-300',
  hoje:     'text-amber-300',
  amanha:   'text-sky-300',
  em_dia:   'text-slate-500',
}

const COR_RESPONSAVEL: Record<Responsavel, string> = {
  mandyy: PESSOAS.mandyy.cor,
  jaozincosta: PESSOAS.jaozincosta.cor,
  ambos: 'text-violet-300',
}

const FREQUENCIAS = [
  { dias: 1, label: 'Diária' },
  { dias: 2, label: '2 dias' },
  { dias: 3, label: '3 dias' },
  { dias: 7, label: 'Semanal' },
  { dias: 14, label: 'Quinzenal' },
  { dias: 30, label: 'Mensal' },
]

const ADIAR = [
  { dias: 1, label: '+1 dia' },
  { dias: 2, label: '+2 dias' },
  { dias: 7, label: '+1 semana' },
]

const EMOJIS = ['🧺', '🍽️', '🧹', '🛏️', '🚿', '🍳', '🗑️', '🪴', '🐾', '🧽', '🛒', '🪟']

// Atualiza "hoje" se o app ficar aberto virando o dia
function useHoje() {
  const [hoje, setHoje] = useState(hojeISO)
  useEffect(() => {
    const id = setInterval(() => setHoje(hojeISO()), 60_000)
    return () => clearInterval(id)
  }, [])
  return hoje
}

const dataCurta = (d: string) => format(parseISO(d), 'EEE, dd/MM', { locale: ptBR })

function quandoFoi(data: string, hoje: string) {
  const d = differenceInCalendarDays(parseISO(hoje), parseISO(data))
  if (d <= 0) return 'hoje'
  if (d === 1) return 'ontem'
  return `há ${d} dias`
}

function quandoProxima(info: InfoTarefa) {
  const d = info.diasParaProxima
  switch (info.status) {
    case 'nunca':    return 'Pendente'
    case 'atrasada': return `Atrasada ${-d}d`
    case 'hoje':     return 'Hoje'
    case 'amanha':   return 'Amanhã'
    default:         return dataCurta(info.proxima!)
  }
}

const ORDEM_STATUS: Record<StatusTarefa, number> = { atrasada: 0, nunca: 1, hoje: 2, amanha: 3, em_dia: 4 }

// ─── Componente principal ────────────────────────────────────────────────────

export default function Casa() {
  const [aba, setAba] = useState<Aba>('tarefas')

  return (
    <div className="p-4 space-y-4">
      <div className="flex bg-slate-900 rounded-xl p-1 border border-slate-800 gap-1">
        {([
          { id: 'tarefas', label: 'Tarefas', Icon: ListChecks },
          { id: 'semana',  label: 'Escala da semana', Icon: CalendarDays },
        ] as const).map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setAba(id)}
            className={cn(
              'flex-1 flex items-center justify-center gap-1.5 text-xs py-2 rounded-lg font-medium transition-colors',
              aba === id ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:text-slate-300'
            )}
          >
            <Icon size={13} />{label}
          </button>
        ))}
      </div>

      {aba === 'tarefas' ? <ListaTarefas /> : <EscalaSemana />}
    </div>
  )
}

// ─── Aba: tarefas ────────────────────────────────────────────────────────────

function ListaTarefas() {
  const { tarefas, escala, marcarFeita, desfazerUltima } = useCasa()
  const hoje = useHoje()
  const semana = semanaDe(hoje)
  const me = getUsername()
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [editando, setEditando] = useState<CasaTarefa | 'nova' | null>(null)
  const [diarista, setDiarista] = useState(false)

  const itens = useMemo(() =>
    tarefasAtivas(tarefas)
      .map((t) => ({ t, info: infoTarefa(t, hoje), resp: responsavelDaSemana(t, semana, escala) }))
      .sort((a, b) =>
        ORDEM_STATUS[a.info.status] - ORDEM_STATUS[b.info.status]
        || a.info.diasParaProxima - b.info.diasParaProxima
        || a.t.nome.localeCompare(b.t.nome)),
  [tarefas, escala, hoje, semana])

  const ehMinha = (r: Responsavel) => r === 'ambos' || r === me
  const minhasPendentes = itens.filter((i) => precisaFazer(i.info.status) && ehMinha(i.resp.r))
  const contagem = {
    atrasadas: itens.filter((i) => i.info.status === 'atrasada').length,
    hoje: itens.filter((i) => i.info.status === 'hoje' || i.info.status === 'nunca').length,
    emDia: itens.filter((i) => i.info.status === 'amanha' || i.info.status === 'em_dia').length,
  }

  const visiveis = itens.filter((i) =>
    filtro === 'minhas' ? ehMinha(i.resp.r) :
    filtro === 'pendentes' ? precisaFazer(i.info.status) : true)

  return (
    <>
      {/* Lembrete do dia */}
      {isPessoa(me) && (
        <div className="flex items-start gap-2.5 px-1">
          <Bell size={15} className={cn('mt-0.5 shrink-0', minhasPendentes.length ? 'text-amber-300' : 'text-emerald-300')} />
          <div className="text-xs min-w-0">
            {minhasPendentes.length ? (
              <>
                <p className="font-medium text-slate-200">
                  {PESSOAS[me].nome}, você tem {minhasPendentes.length} {minhasPendentes.length === 1 ? 'tarefa' : 'tarefas'} pra hoje
                </p>
                <p className="text-slate-500 mt-0.5 truncate">
                  {minhasPendentes.map((i) => `${i.t.emoji} ${i.t.nome}`).join(' · ')}
                </p>
              </>
            ) : (
              <p className="font-medium text-slate-200">Tudo em dia por aqui, {PESSOAS[me].nome} ✨</p>
            )}
          </div>
        </div>
      )}

      {/* Resumo */}
      <div className="grid grid-cols-3 gap-2">
        <Resumo label="Atrasadas" valor={contagem.atrasadas} cor="text-red-400" />
        <Resumo label="Pra hoje" valor={contagem.hoje} cor="text-amber-300" />
        <Resumo label="Em dia" valor={contagem.emDia} cor="text-emerald-300" />
      </div>

      {/* Filtros + ações */}
      <div className="flex items-center justify-between gap-x-2 gap-y-2 flex-wrap">
        <div className="flex gap-1">
          {([['todas', 'Todas'], ['minhas', 'Minhas'], ['pendentes', 'Pendentes']] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setFiltro(id)}
              className={cn(
                'text-xs px-2.5 py-1 rounded-full transition-colors',
                filtro === id ? 'bg-indigo-600/20 text-indigo-300' : 'text-slate-500 hover:text-slate-300'
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setDiarista(true)} className="text-xs text-slate-400 hover:text-slate-200">
            🧹 Diarista veio
          </button>
          <button onClick={() => setEditando('nova')} className="text-xs text-indigo-400 flex items-center gap-1">
            <Plus size={14} /> Nova
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {visiveis.length === 0 && (
          <p className="text-xs text-slate-600 text-center py-10">
            {itens.length === 0 ? 'Nenhuma tarefa cadastrada' : 'Nada por aqui 🎉'}
          </p>
        )}
        {visiveis.map(({ t, info, resp }) => (
          <TarefaCard
            key={t.id}
            tarefa={t}
            info={info}
            resp={resp.r}
            hoje={hoje}
            onFeito={() => marcarFeita(t.id)}
            onDesfazer={() => desfazerUltima(t.id)}
            onAbrir={() => setEditando(t)}
          />
        ))}
      </div>

      {editando && (
        <TarefaModal
          tarefa={editando === 'nova' ? undefined : editando}
          semana={semana}
          hoje={hoje}
          onClose={() => setEditando(null)}
        />
      )}
      {diarista && <DiaristaModal hoje={hoje} onClose={() => setDiarista(false)} />}
    </>
  )
}

function Resumo({ label, valor, cor }: { label: string; valor: number; cor: string }) {
  return (
    <div className="bg-slate-900 rounded-xl px-3 py-2.5">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={cn('text-xl font-bold', valor ? cor : 'text-slate-600')}>{valor}</p>
    </div>
  )
}

function TarefaCard({ tarefa, info, resp, hoje, onFeito, onDesfazer, onAbrir }: {
  tarefa: CasaTarefa
  info: InfoTarefa
  resp: Responsavel
  hoje: string
  onFeito: () => void
  onDesfazer: () => void
  onAbrir: () => void
}) {
  const feitaHoje = info.ultimaVez === hoje

  return (
    <div className="bg-slate-900 rounded-xl pl-3 pr-2 py-2.5 flex items-center gap-3">
      <button onClick={onAbrir} className="flex-1 min-w-0 text-left flex items-center gap-3">
        <span className="text-2xl w-8 text-center shrink-0">{tarefa.emoji || '🏠'}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-slate-100 truncate">{tarefa.nome}</p>
            <span className={cn('text-[11px] shrink-0 capitalize', COR_STATUS[info.status])}>{quandoProxima(info)}</span>
          </div>
          <p className="text-[11px] text-slate-500 truncate">
            <span className={COR_RESPONSAVEL[resp]}>{nomeResponsavel(resp)}</span>
            {' · '}{labelFrequencia(tarefa.frequenciaDias)}
            {info.ultimaVez && info.feitoPor && <> · feita {quandoFoi(info.ultimaVez, hoje)} por {nomeQuemFez(info.feitoPor)}</>}
          </p>
          {tarefa.lembrete && <p className="text-[11px] text-slate-600 truncate">{tarefa.lembrete}</p>}
        </div>
      </button>

      <button
        onClick={feitaHoje ? onDesfazer : onFeito}
        title={feitaHoje ? 'Feita hoje — toque para desfazer' : 'Marcar como feita hoje'}
        className={cn(
          'w-10 h-10 shrink-0 rounded-full flex items-center justify-center active:scale-95 transition',
          feitaHoje ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-500 hover:text-emerald-300'
        )}
      >
        <Check size={18} />
      </button>
    </div>
  )
}

// ─── Seletor de responsável (1 toque) ────────────────────────────────────────

function SeletorResponsavel({ valor, onChange }: { valor: Responsavel; onChange: (r: Responsavel) => void }) {
  const opcoes: Responsavel[] = [...PESSOA_IDS, 'ambos']
  return (
    <div className="flex bg-slate-950 rounded-lg p-0.5 border border-slate-800 gap-0.5">
      {opcoes.map((r) => {
        const ativo = valor === r
        const cls = r === 'ambos' ? 'bg-violet-500/25 text-violet-200' : r === 'mandyy' ? 'bg-pink-500/25 text-pink-200' : 'bg-sky-500/25 text-sky-200'
        return (
          <button
            key={r}
            onClick={() => onChange(r)}
            className={cn(
              'text-[11px] px-2.5 py-1.5 rounded-md font-medium transition-colors',
              ativo ? cls : 'text-slate-500 hover:text-slate-300'
            )}
          >
            {nomeResponsavel(r)}
          </button>
        )
      })}
    </div>
  )
}

// ─── Aba: escala da semana ───────────────────────────────────────────────────

function EscalaSemana() {
  const { tarefas, escala, setResponsavel, setEscalaSemana, setRevezar } = useCasa()
  const hoje = useHoje()
  const semanaAtual = semanaDe(hoje)
  const [offset, setOffset] = useState(0)
  const semana = format(addWeeks(parseISO(semanaAtual), offset), 'yyyy-MM-dd')

  const linhas = useMemo(() =>
    tarefasAtivas(tarefas)
      .map((t) => ({ t, ...responsavelDaSemana(t, semana, escala) }))
      .sort((a, b) => cargaSemanal(b.t) - cargaSemanal(a.t) || a.t.nome.localeCompare(b.t.nome)),
  [tarefas, escala, semana])

  const carga = useMemo(() => {
    const c = Object.fromEntries(PESSOA_IDS.map((p) => [p, { tarefas: 0, vezes: 0 }])) as Record<PessoaId, { tarefas: number; vezes: number }>
    for (const { t, r } of linhas) {
      const quem = r === 'ambos' ? PESSOA_IDS : [r]
      for (const p of quem) {
        c[p].tarefas += 1
        c[p].vezes += cargaSemanal(t) / quem.length
      }
    }
    return c
  }, [linhas])
  const totalVezes = PESSOA_IDS.reduce((a, p) => a + carga[p].vezes, 0) || 1
  const temManual = linhas.some((l) => l.manual)

  function inverter() {
    setEscalaSemana(semana, Object.fromEntries(linhas.map((l) => [l.t.id, outraPessoa(l.r)])))
  }

  // Distribui as tarefas individuais equilibrando "vezes por semana"; quem está como "Ambos" continua assim
  function sortear() {
    const soma: Record<PessoaId, number> = Object.fromEntries(PESSOA_IDS.map((p) => [p, 0])) as Record<PessoaId, number>
    const individuais = linhas.filter((l) => l.r !== 'ambos')
      .map((l) => ({ l, k: Math.random() }))
      .sort((a, b) => cargaSemanal(b.l.t) - cargaSemanal(a.l.t) || a.k - b.k)
    const mapa: Record<string, Responsavel> = {}
    for (const { l } of individuais) {
      const [menor] = [...PESSOA_IDS].sort((a, b) => soma[a] - soma[b] || Math.random() - 0.5)
      mapa[l.t.id] = menor
      soma[menor] += cargaSemanal(l.t)
    }
    setEscalaSemana(semana, mapa)
  }

  function automatico() {
    setEscalaSemana(semana, Object.fromEntries(linhas.filter((l) => l.manual).map((l) => [l.t.id, null])))
  }

  const inicio = parseISO(semana)
  const rotulo = `${format(inicio, 'd MMM', { locale: ptBR })} – ${format(addDays(inicio, 6), 'd MMM', { locale: ptBR })}`

  return (
    <>
      {/* Navegação */}
      <div className="flex items-center justify-between">
        <button onClick={() => setOffset((o) => o - 1)} className="p-2 text-slate-400 hover:text-slate-200"><ChevronLeft size={20} /></button>
        <button onClick={() => setOffset(0)} className="text-center">
          <p className="text-sm font-semibold text-slate-200">{rotulo}</p>
          <p className={cn('text-[10px]', offset === 0 ? 'text-indigo-400' : 'text-slate-500')}>
            {offset === 0 ? 'Esta semana' : offset === 1 ? 'Próxima semana' : offset === -1 ? 'Semana passada' : 'voltar para esta semana'}
          </p>
        </button>
        <button onClick={() => setOffset((o) => o + 1)} className="p-2 text-slate-400 hover:text-slate-200"><ChevronRight size={20} /></button>
      </div>

      {/* Carga por pessoa */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2">
        <div className="flex h-2 rounded-full overflow-hidden bg-slate-800">
          {PESSOA_IDS.map((p) => (
            <div key={p} className={PESSOAS[p].barra} style={{ width: `${(carga[p].vezes / totalVezes) * 100}%` }} />
          ))}
        </div>
        <div className="flex justify-between text-xs">
          {PESSOA_IDS.map((p) => (
            <p key={p} className={PESSOAS[p].cor}>
              <span className="font-semibold">{PESSOAS[p].nome}</span>
              <span className="text-slate-500"> · {carga[p].tarefas} {carga[p].tarefas === 1 ? 'tarefa' : 'tarefas'} · ~{Math.round(carga[p].vezes)}x/sem</span>
            </p>
          ))}
        </div>
      </div>

      {/* Ações rápidas */}
      <div className="grid grid-cols-3 gap-2">
        <AcaoRapida Icon={ArrowLeftRight} label="Inverter" onClick={inverter} />
        <AcaoRapida Icon={Shuffle} label="Sortear" onClick={sortear} />
        <AcaoRapida Icon={RotateCcw} label="Automático" onClick={automatico} disabled={!temManual} />
      </div>

      {/* Lista */}
      <div className="space-y-2">
        {linhas.length === 0 && <p className="text-xs text-slate-600 text-center py-10">Nenhuma tarefa cadastrada</p>}
        {linhas.map(({ t, r, manual }) => (
          <div key={t.id} className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center gap-3">
            <span className="text-xl shrink-0">{t.emoji || '🏠'}</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-slate-100 truncate">{t.nome}</p>
              <div className="flex items-center gap-2 text-[10px] text-slate-500">
                <span>{labelFrequencia(t.frequenciaDias)}</span>
                <button
                  onClick={() => setRevezar(t.id, !t.revezar, semana)}
                  className={cn('flex items-center gap-0.5', t.revezar ? 'text-indigo-400' : 'text-slate-600')}
                  title={t.revezar ? 'Alterna toda semana (toque para fixar)' : 'Fixo (toque para revezar)'}
                >
                  <Repeat size={10} />{t.revezar ? 'reveza' : 'fixo'}
                </button>
                {manual && <span className="text-amber-400/80">· só nesta semana</span>}
              </div>
            </div>
            <SeletorResponsavel valor={r} onChange={(novo) => setResponsavel(semana, t.id, novo)} />
          </div>
        ))}
      </div>

      <p className="text-[11px] text-slate-600 leading-relaxed px-1">
        Tarefas marcadas com <Repeat size={10} className="inline text-indigo-400" /> <span className="text-slate-500">reveza</span> trocam de pessoa sozinhas toda semana.
        Tocar num nome muda só a semana exibida. <span className="text-slate-500">Inverter</span> troca todo mundo,
        <span className="text-slate-500"> Sortear</span> divide equilibrando o esforço e <span className="text-slate-500">Automático</span> desfaz as mudanças manuais.
      </p>
    </>
  )
}

function AcaoRapida({ Icon, label, onClick, disabled }: { Icon: typeof Shuffle; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex items-center justify-center gap-1.5 text-xs py-2.5 rounded-xl border font-medium transition-colors',
        disabled ? 'border-slate-800 text-slate-700' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500/60 active:scale-95'
      )}
    >
      <Icon size={14} />{label}
    </button>
  )
}

// ─── Modal base (centralizado) ───────────────────────────────────────────────

function Modal({ titulo, onClose, children }: { titulo: string; onClose: () => void; children: React.ReactNode }) {
  // z acima do header/nav (z-50)
  return (
    <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-md bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-4 max-h-[85dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-100">{titulo}</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300"><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

// ─── Modal: diarista veio ────────────────────────────────────────────────────

function DiaristaModal({ hoje, onClose }: { hoje: string; onClose: () => void }) {
  const { tarefas, registrarDiarista } = useCasa()
  const ativas = tarefasAtivas(tarefas)
  const [data, setData] = useState(hoje)
  // Pré-seleciona o que ela fez da última vez; na primeira vez, as tarefas semanais ou mais espaçadas
  const [sel, setSel] = useState<Set<string>>(() => {
    const anteriores = ativas.filter((t) => t.diarista)
    return new Set((anteriores.length ? anteriores : ativas.filter((t) => t.frequenciaDias >= 7)).map((t) => t.id))
  })

  function alternar(id: string) {
    setSel((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  function confirmar() {
    if (!sel.size || !data) return
    registrarDiarista([...sel], data)
    onClose()
  }

  return (
    <Modal titulo="🧹 Diarista veio" onClose={onClose}>
      <p className="text-xs text-slate-500">
        As tarefas marcadas contam como feitas nesse dia e o prazo delas recomeça a partir dele.
      </p>

      <Campo label="Quando">
        <input type="date" value={data} max={hoje} onChange={(e) => setData(e.target.value)} className={INPUT} />
      </Campo>

      <Campo label="O que ela fez">
        <div className="space-y-1">
          {ativas.map((t) => {
            const marcado = sel.has(t.id)
            return (
              <button
                key={t.id}
                onClick={() => alternar(t.id)}
                className={cn(
                  'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors',
                  marcado ? 'bg-emerald-500/10' : 'hover:bg-slate-900'
                )}
              >
                <span className={cn(
                  'w-5 h-5 rounded-md flex items-center justify-center shrink-0',
                  marcado ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800'
                )}>
                  {marcado && <Check size={14} strokeWidth={3} />}
                </span>
                <span className="text-lg">{t.emoji || '🏠'}</span>
                <span className={cn('text-sm truncate', marcado ? 'text-slate-100' : 'text-slate-400')}>{t.nome}</span>
              </button>
            )
          })}
        </div>
      </Campo>

      <button
        onClick={confirmar}
        disabled={!sel.size}
        className={cn('w-full text-sm py-2.5 rounded-lg font-medium', sel.size ? 'bg-indigo-600 text-white' : 'bg-indigo-600/40 text-indigo-300')}
      >
        Registrar {sel.size ? `${sel.size} ${sel.size === 1 ? 'tarefa' : 'tarefas'}` : ''}
      </button>
    </Modal>
  )
}

// ─── Modal criar/editar ──────────────────────────────────────────────────────

const INPUT = 'w-full bg-slate-900 text-sm text-slate-100 px-3 py-2 rounded-lg border border-slate-800 outline-none focus:border-indigo-500'

function TarefaModal({ tarefa, semana, hoje, onClose }: { tarefa?: CasaTarefa; semana: string; hoje: string; onClose: () => void }) {
  const { escala, addTarefa, updateTarefa, removeTarefa, setResponsavel, marcarFeita, adiar, cancelarAdiamento } = useCasa()
  const atual = tarefa ? responsavelDaSemana(tarefa, semana, escala).r : (isPessoa(getUsername()) ? getUsername() as PessoaId : 'ambos')
  const info = tarefa ? infoTarefa(tarefa, hoje) : undefined

  const [nome, setNome] = useState(tarefa?.nome ?? '')
  const [emoji, setEmoji] = useState(tarefa?.emoji ?? '🧽')
  const [freq, setFreq] = useState(tarefa?.frequenciaDias ?? 7)
  const [lembrete, setLembrete] = useState(tarefa?.lembrete ?? '')
  const [resp, setResp] = useState<Responsavel>(atual)
  const [revezar, setRevezar] = useState(tarefa?.revezar ?? true)
  const [dataFeito, setDataFeito] = useState(hoje)
  const [confirmaExcluir, setConfirmaExcluir] = useState(false)

  const valido = nome.trim().length > 0 && freq >= 1

  function salvar() {
    if (!valido) return
    const campos = { nome: nome.trim(), emoji: emoji.trim(), frequenciaDias: freq, lembrete: lembrete.trim(), revezar }
    if (!tarefa) {
      addTarefa(campos, resp, semana)
    } else {
      const mudouEscala = resp !== atual || revezar !== tarefa.revezar
      updateTarefa(tarefa.id, {
        ...campos,
        ...(mudouEscala && { responsavelBase: baseParaSemana(resp, revezar, semana) }),
      })
      if (mudouEscala) setResponsavel(semana, tarefa.id, null)
    }
    onClose()
  }

  return (
    <Modal titulo={tarefa ? 'Editar tarefa' : 'Nova tarefa'} onClose={onClose}>
      {/* Nome + emoji */}
      <div className="space-y-2">
        <div className="flex gap-2">
          <input value={emoji} onChange={(e) => setEmoji(e.target.value)} className={cn(INPUT, 'w-14 text-center text-lg px-1')} maxLength={4} />
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Tirar o lixo" className={INPUT} autoFocus={!tarefa} />
        </div>
        <div className="flex gap-1 flex-wrap">
          {EMOJIS.map((e) => (
            <button key={e} onClick={() => setEmoji(e)} className={cn('w-8 h-8 rounded-lg text-base', emoji === e ? 'bg-indigo-600/30 border border-indigo-500/50' : 'bg-slate-900')}>{e}</button>
          ))}
        </div>
      </div>

      {/* Frequência */}
      <Campo label="Frequência">
        <div className="flex gap-1 flex-wrap">
          {FREQUENCIAS.map((f) => (
            <button
              key={f.dias}
              onClick={() => setFreq(f.dias)}
              className={cn('text-xs px-3 py-1.5 rounded-full border', freq === f.dias ? 'bg-indigo-600/20 border-indigo-500/50 text-indigo-300' : 'border-slate-800 text-slate-500')}
            >
              {f.label}
            </button>
          ))}
          <label className="flex items-center gap-1 text-xs text-slate-500 border border-slate-800 rounded-full pl-3 pr-1">
            a cada
            <input
              type="number" min={1} max={365} value={freq}
              onChange={(e) => setFreq(Math.max(1, Math.min(365, Number(e.target.value) || 1)))}
              className="w-10 bg-transparent text-slate-200 text-center outline-none py-1"
            />
            dias
          </label>
        </div>
      </Campo>

      {/* Lembrete */}
      <Campo label="Lembrete">
        <input value={lembrete} onChange={(e) => setLembrete(e.target.value)} placeholder="Ex: separar roupas brancas" className={INPUT} />
      </Campo>

      {/* Responsável */}
      <Campo label="Quem faz esta semana">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <SeletorResponsavel valor={resp} onChange={setResp} />
          <button
            onClick={() => setRevezar((v) => !v)}
            disabled={resp === 'ambos'}
            className={cn(
              'text-xs flex items-center gap-1.5 px-3 py-1.5 rounded-full border',
              resp === 'ambos' ? 'border-slate-800 text-slate-700' :
              revezar ? 'bg-indigo-600/20 border-indigo-500/50 text-indigo-300' : 'border-slate-800 text-slate-500'
            )}
          >
            <Repeat size={12} />{revezar ? 'Reveza toda semana' : 'Sempre a mesma pessoa'}
          </button>
        </div>
      </Campo>

      {/* Adiar / registrar / histórico (só ao editar) */}
      {tarefa && info && (
        <>
          <Campo label="Adiar">
            <div className="flex items-center gap-1 flex-wrap">
              {ADIAR.map((a) => (
                <button
                  key={a.dias}
                  onClick={() => { adiar(tarefa.id, a.dias); onClose() }}
                  className="text-xs px-3 py-1.5 rounded-full border border-slate-800 text-slate-400 hover:text-slate-200"
                >
                  {a.label}
                </button>
              ))}
            </div>
            {info.adiada && info.proxima && (
              <p className="text-[11px] text-slate-500">
                Adiada para {dataCurta(info.proxima)} ·{' '}
                <button onClick={() => { cancelarAdiamento(tarefa.id); onClose() }} className="text-indigo-400">cancelar</button>
              </p>
            )}
          </Campo>

          <Campo label="Registrar que foi feita">
            <div className="flex gap-2">
              <input type="date" value={dataFeito} max={hoje} onChange={(e) => setDataFeito(e.target.value)} className={INPUT} />
              <button
                onClick={() => { if (dataFeito) { marcarFeita(tarefa.id, dataFeito); onClose() } }}
                className="shrink-0 bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs px-3 rounded-lg font-medium"
              >
                Registrar
              </button>
            </div>
            {tarefa.historico.length > 0 && (
              <ul className="mt-2 space-y-1">
                {tarefa.historico.slice(0, 5).map((h, i) => (
                  <li key={i} className="text-[11px] text-slate-500 flex justify-between">
                    <span>{dataCurta(h.data)}</span>
                    <span>{nomeQuemFez(h.por)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Campo>
        </>
      )}

      <div className="flex gap-2 pt-1">
        <button
          onClick={salvar}
          disabled={!valido}
          className={cn('flex-1 text-sm py-2.5 rounded-lg font-medium', valido ? 'bg-indigo-600 text-white' : 'bg-indigo-600/40 text-indigo-300')}
        >
          Salvar
        </button>
        {tarefa && (
          <button
            onClick={() => { if (confirmaExcluir) { removeTarefa(tarefa.id); onClose() } else setConfirmaExcluir(true) }}
            className={cn('px-4 text-sm rounded-lg flex items-center gap-1.5', confirmaExcluir ? 'bg-red-600 text-white' : 'bg-slate-900 text-red-400 border border-slate-800')}
          >
            <Trash2 size={14} />{confirmaExcluir ? 'Confirmar' : ''}
          </button>
        )}
      </div>
    </Modal>
  )
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">{label}</p>
      {children}
    </div>
  )
}
