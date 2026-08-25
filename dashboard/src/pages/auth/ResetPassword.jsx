import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, apiError } from '@/lib/api'
import { Button, Input, Field } from '@/components/ui'
import { AuthShell } from './Login'

export default function ResetPassword() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    email: params.get('email') || '',
    token: params.get('token') || '',
    password: '',
    password_confirmation: '',
  })
  const [errors, setErrors] = useState({})

  const submit = useMutation({
    mutationFn: () => api.post('/reset-password', form),
    onSuccess: (res) => {
      toast.success(res.data.message)
      navigate('/login')
    },
    onError: (e) => setErrors(apiError(e).errors),
  })

  return (
    <AuthShell title="Новый пароль" subtitle="Придумайте новый пароль для входа">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit.mutate()
        }}
        className="space-y-5"
      >
        <Field label="Email" error={errors.email?.[0]} required>
          <Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
        </Field>
        <Field label="Код восстановления" error={errors.token?.[0]} required>
          <Input value={form.token} onChange={(e) => setForm((f) => ({ ...f, token: e.target.value }))} />
        </Field>
        <Field label="Новый пароль" error={errors.password?.[0]} required>
          <Input type="password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
        </Field>
        <Field label="Повторите пароль" required>
          <Input
            type="password"
            value={form.password_confirmation}
            onChange={(e) => setForm((f) => ({ ...f, password_confirmation: e.target.value }))}
          />
        </Field>
        <Button type="submit" variant="gold" size="lg" className="w-full" loading={submit.isPending}>
          Сохранить пароль
        </Button>
        <Link to="/login" className="block text-center text-[13px] text-stone hover:text-gold-dark">
          ← вернуться ко входу
        </Link>
      </form>
    </AuthShell>
  )
}
