import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Save, TrendingUp, TrendingDown, History, Tags } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import {
  Card, CardHeader, Table, Th, Td, Button, Input, Dialog,
  LoadingState, EmptyState, ErrorState,
} from '@/components/ui'
import { money, formatDate, pct } from '@/lib/format'
import { UNITS } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/i18n'

/*
 * Прайс поставщика (ТЗ, Блок 3): «Цены продуктов на сегодня или сразу на закуп
 * пишет хозяин ресторана, чтобы было прозрачно. А чек от поставщиков
 * отправляется хозяину, и хозяин сразу пишет и обновляет цены поставщиков.
 * И исходя от этого при заполнении отчета сразу составляется калькуляция.»
 *
 * Правки идут пачкой — как один чек. Каждая цена уходит в историю, поэтому
 * видно, что подорожало и на сколько.
 */
export default function ProductPrices() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const isOwner = user?.role === 'OWNER'

  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState({}) // product_id -> новая цена
  const [note, setNote] = useState('')
  const [historyFor, setHistoryFor] = useState(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['product-prices', search],
    queryFn: () => api.get('/product-prices', { params: { search: search || undefined } }).then((r) => r.data.data),
  })

  const save = useMutation({
    mutationFn: (payload) => api.post('/product-prices', payload),
    onSuccess: (r) => {
      toast.success(`${tr('Цены обновлены')}: ${r.data.data.updated}`)
      setDraft({})
      setNote('')
      qc.invalidateQueries({ queryKey: ['product-prices'] })
      qc.invalidateQueries({ queryKey: ['inventory-products'] })
    },
    onError: (e) => toast.error(apiError(e)),
  })

  const rows = data ?? []
  const changed = useMemo(
    () =>
      Object.entries(draft)
        .filter(([id, value]) => {
          const row = rows.find((r) => String(r.id) === String(id))
          return row && value !== '' && Number(value) !== Number(row.price)
        })
        .map(([id, value]) => ({ product_id: Number(id), price: Number(value) })),
    [draft, rows]
  )

  if (isError) return <ErrorState onRetry={refetch} />

  return (
    <Card>
      <CardHeader
        title="Прайс поставщика"
        subtitle={
          isOwner
            ? 'Введите цены по чеку поставщика — калькуляция себестоимости пересчитается сразу.'
            : 'Цены ведет владелец. Здесь видно, что и когда подорожало.'
        }
        action={
          isOwner && (
            <Button
              variant="gold"
              disabled={!changed.length}
              loading={save.isPending}
              onClick={() => save.mutate({ items: changed, note: note || undefined })}
            >
              <Save className="h-4 w-4" /> {tr('Сохранить')} {changed.length ? `(${changed.length})` : ''}
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-3 px-5 pb-3">
        <Input
          placeholder="Поиск по продукту..."
          className="max-w-xs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {isOwner && changed.length > 0 && (
          <Input
            placeholder="Комментарий к чеку, например: накладная №142 от 18.08"
            className="max-w-md"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        )}
      </div>

      {isLoading ? (
        <LoadingState rows={8} />
      ) : !rows.length ? (
        <EmptyState icon={Tags} title={tr('Продуктов нет')} description="Заведите продукты на складе — здесь появится их прайс." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Продукт')}</Th>
              <Th>{tr('Поставщик')}</Th>
              <Th className="text-right">{tr('Была')}</Th>
              <Th className="text-right">{tr('Текущая цена')}</Th>
              <Th className="text-right">{tr('Движение')}</Th>
              <Th>{tr('Обновлено')}</Th>
              <Th className="text-right" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const value = draft[row.id]
              const dirty = value !== undefined && value !== '' && Number(value) !== Number(row.price)
              const up = (row.delta_percent ?? 0) > 0

              return (
                <tr key={row.id} className={cn('hover:bg-cream/50', dirty && 'bg-warn-soft/40')}>
                  <Td>
                    <p className="font-medium text-espresso">{row.name}</p>
                    <p className="text-[11.5px] text-stone">
                      {row.category ?? '—'} · {tr('за')} {UNITS[row.unit] ?? row.unit}
                    </p>
                  </Td>
                  <Td className="text-[12.5px]">{row.supplier ?? '—'}</Td>
                  <Td className="text-right tabular-nums text-stone">
                    {row.previous_price != null ? money(row.previous_price) : '—'}
                  </Td>
                  <Td className="text-right">
                    {isOwner ? (
                      <Input
                        type="number"
                        min="0"
                        step="1"
                        className="ml-auto w-32 text-right tabular-nums"
                        value={value ?? row.price}
                        onChange={(e) => setDraft((d) => ({ ...d, [row.id]: e.target.value }))}
                      />
                    ) : (
                      <span className="tabular-nums">{money(row.price)}</span>
                    )}
                  </Td>
                  <Td className="text-right">
                    {row.delta_percent == null ? (
                      <span className="text-stone">—</span>
                    ) : (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 tabular-nums font-medium',
                          up ? 'text-loss' : 'text-profit'
                        )}
                      >
                        {up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                        {pct(row.delta_percent, { sign: true })}
                      </span>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap text-[12px] text-stone">
                    {row.updated_at ? formatDate(row.updated_at) : '—'}
                    {row.updated_by && <p className="text-[11px] text-mist">{row.updated_by}</p>}
                  </Td>
                  <Td className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => setHistoryFor(row)} title={tr('История цены')}>
                      <History className="h-3.5 w-3.5" />
                    </Button>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}

      {historyFor && <PriceHistoryDialog product={historyFor} onClose={() => setHistoryFor(null)} />}
    </Card>
  )
}

function PriceHistoryDialog({ product, onClose }) {
  const { data, isLoading } = useQuery({
    queryKey: ['price-history', product.id],
    queryFn: () => api.get(`/product-prices/${product.id}/history`).then((r) => r.data.data),
  })

  return (
    <Dialog open onOpenChange={onClose} title={product.name} description="История закупочной цены" wide>
      {isLoading ? (
        <LoadingState rows={5} />
      ) : !data?.length ? (
        <EmptyState title={tr('Правок цены не было')} description="Цена ни разу не менялась вручную." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{tr('Дата')}</Th>
              <Th className="text-right">{tr('Была')}</Th>
              <Th className="text-right">{tr('Стала')}</Th>
              <Th className="text-right">{tr('Движение')}</Th>
              <Th>{tr('Кто внес')}</Th>
              <Th>{tr('Комментарий')}</Th>
            </tr>
          </thead>
          <tbody>
            {data.map((h) => {
              const prev = Number(h.previous_price ?? 0)
              const delta = prev > 0 ? ((Number(h.price) - prev) / prev) * 100 : null
              return (
                <tr key={h.id}>
                  <Td className="whitespace-nowrap tabular-nums">{formatDate(h.effective_date)}</Td>
                  <Td className="text-right tabular-nums text-stone">{h.previous_price != null ? money(h.previous_price) : '—'}</Td>
                  <Td className="text-right tabular-nums font-medium">{money(h.price)}</Td>
                  <Td className={cn('text-right tabular-nums', delta > 0 ? 'text-loss' : 'text-profit')}>
                    {delta == null ? '—' : pct(delta, { sign: true })}
                  </Td>
                  <Td className="text-[12.5px]">{h.author?.name ?? '—'}</Td>
                  <Td className="text-[12px] text-stone">{h.note ?? '—'}</Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}
    </Dialog>
  )
}
