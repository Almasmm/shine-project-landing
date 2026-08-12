import { useState } from 'react'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { downloadExport } from '@/lib/api'
import { useFilters } from '@/context/FiltersContext'
import { Button } from '@/components/ui'

/*
 * Exports whatever the current screen is showing: the shared restaurant/period
 * filters travel with the request, plus any page-specific params. The server
 * re-checks scope and permissions, so this is a convenience, not a trapdoor.
 */
export default function ExportButton({ dataset, params = {}, label = 'Экспорт', size = 'sm', variant = 'outline' }) {
  const { params: filters } = useFilters()
  const [loading, setLoading] = useState(false)

  const run = async () => {
    setLoading(true)
    try {
      await downloadExport(dataset, { ...filters, ...params })
      toast.success('Файл выгружен')
    } catch {
      toast.error('Не удалось выгрузить файл')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Button variant={variant} size={size} onClick={run} loading={loading} title="Выгрузить в CSV (Excel)">
      {!loading && <Download className="h-3.5 w-3.5" />}
      {label}
    </Button>
  )
}
