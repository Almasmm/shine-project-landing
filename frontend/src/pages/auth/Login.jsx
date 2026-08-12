import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { apiError } from '@/lib/api'
import { Button, Input, Field } from '@/components/ui'

export default function Login() {
  useEffect(() => {
    document.title = 'Вход — Maison Group'
  }, [])

  const { login, user } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (user) navigate('/dashboard', { replace: true })
  }, [user, navigate])

  const submit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await login(email, password)
      navigate('/dashboard')
    } catch (err) {
      setError(apiError(err).errors?.email?.[0] || apiError(err).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell title="Вход в систему" subtitle="Панель управления ресторанной группой">
      <form onSubmit={submit} className="space-y-5">
        {error && <p className="rounded-xl bg-loss-soft px-4 py-3 text-[13.5px] text-loss">{error}</p>}
        <Field label="Email" required>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@maison.kz" autoFocus />
        </Field>
        <Field label="Пароль" required>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
        </Field>
        <Button type="submit" variant="gold" size="lg" className="w-full" loading={loading}>
          Войти
        </Button>
        <div className="flex items-center justify-between text-[13px]">
          <Link to="/forgot-password" className="text-stone transition-colors hover:text-gold-dark">
            Забыли пароль?
          </Link>
          <Link to="/" className="text-stone transition-colors hover:text-gold-dark">
            ← на сайт
          </Link>
        </div>
        <div className="rounded-xl bg-cream px-4 py-3.5 text-[12.5px] leading-relaxed text-walnut/80">
          <p className="font-semibold text-walnut">Демо-доступ:</p>
          <p>owner@maison.kz / password — владелец</p>
          <p>accountant@maison.kz / password — бухгалтер</p>
          <p>manager@maison.kz / password — менеджер Aurum</p>
          <p>warehouse@maison.kz / password — заведующий складом</p>
        </div>
      </form>
    </AuthShell>
  )
}

export function AuthShell({ title, subtitle, children }) {
  return (
    <div className="flex min-h-screen">
      <div className="relative hidden w-1/2 lg:block">
        <img
          src="https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1600&q=80"
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0F0F0F]/90 via-[#0F0F0F]/45 to-[#0F0F0F]/60" />
        <div className="absolute bottom-14 left-12 right-12">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em]" style={{ color: '#C9A84C' }}>
            Maison Group
          </p>
          <p className="mt-4 font-serif text-[40px] font-medium leading-tight text-white">
            Один вход.<br />Вся ресторанная группа.
          </p>
          <p className="mt-4 max-w-md text-[14.5px] text-white/70">
            Выручка, склад, мероприятия и команда трех ресторанов — в единой системе управления Maison Group.
          </p>
        </div>
      </div>
      <div className="flex w-full items-center justify-center bg-ivory px-6 lg:w-1/2">
        <div className="w-full max-w-md py-16">
          <div className="mb-9">
            <span className="flex h-11 w-11 items-center justify-center bg-gold font-serif text-[22px] font-medium text-[#0F0F0F]">
              M
            </span>
            <h1 className="mt-6 font-serif text-[34px] font-medium text-espresso">{title}</h1>
            <p className="mt-2 text-[14px] text-stone">{subtitle}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  )
}
