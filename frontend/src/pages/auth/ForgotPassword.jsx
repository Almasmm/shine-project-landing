import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { Button, Input, Field } from '@/components/ui'
import { AuthShell } from './Login'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')

  const submit = useMutation({
    mutationFn: () => api.post('/forgot-password', { email }),
    onSuccess: (res) => setMessage(res.data.message),
  })

  return (
    <AuthShell title="Восстановление пароля" subtitle="Отправим ссылку для сброса на ваш email">
      {message ? (
        <div className="space-y-5">
          <p className="rounded-xl bg-profit-soft px-4 py-3.5 text-[13.5px] text-profit">{message}</p>
          <Link to="/login">
            <Button variant="outline" className="w-full">Вернуться ко входу</Button>
          </Link>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit.mutate()
          }}
          className="space-y-5"
        >
          <Field label="Email" required>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </Field>
          <Button type="submit" variant="gold" size="lg" className="w-full" loading={submit.isPending}>
            Отправить ссылку
          </Button>
          <Link to="/login" className="block text-center text-[13px] text-stone hover:text-gold-dark">
            ← вернуться ко входу
          </Link>
        </form>
      )}
    </AuthShell>
  )
}
