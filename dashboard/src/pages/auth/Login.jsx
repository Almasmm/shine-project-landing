import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { apiError } from '@/lib/api'
import { Button, Input, Field } from '@/components/ui'
import { useI18n, LangSwitch } from '@/lib/i18n'

const LANDING_URL = import.meta.env.VITE_LANDING_URL || 'http://localhost:5173'

export default function Login() {
  const { t } = useI18n()
  useEffect(() => {
    document.title = t('Вход — Shine project')
  }, [t])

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
    <AuthShell title={t('Вход в систему')} subtitle={t('Система управления банкетной сетью')}>
      <form onSubmit={submit} className="space-y-5">
        {error && <p className="rounded-xl bg-loss-soft px-4 py-3 text-[13.5px] text-loss">{error}</p>}
        <Field label="Email" required>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@shineproject.kz" autoFocus />
        </Field>
        <Field label={t('Пароль')} required>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
        </Field>
        <Button type="submit" variant="gold" size="lg" className="w-full" loading={loading}>
          {t('Войти')}
        </Button>
        <div className="flex items-center justify-between text-[13px]">
          <Link to="/forgot-password" className="text-stone transition-colors hover:text-gold-dark">
            {t('Забыли пароль?')}
          </Link>
          <LangSwitch />
          <a href={LANDING_URL} className="text-stone transition-colors hover:text-gold-dark">
            ← {t('на сайт')}
          </a>
        </div>
        <div className="rounded-xl bg-cream px-4 py-3.5 text-[12.5px] leading-relaxed text-walnut/80">
          <p className="font-semibold text-walnut">{t('Демо-доступ:')}</p>
          <p>owner@shineproject.kz / password — {t('владелец сети')}</p>
          <p>admin.absent@shineproject.kz / password — {t('администратор Absent')}</p>
          <p>admin.diamond@shineproject.kz / password — {t('администратор Diamond')}</p>
          <p>admin.qurmet@shineproject.kz / password — {t('администратор Qurmet')}</p>
        </div>
      </form>
    </AuthShell>
  )
}

export function AuthShell({ title, subtitle, children }) {
  const { t } = useI18n()

  return (
    <div className="flex min-h-screen">
      <div className="relative hidden w-1/2 lg:block">
        <img
          src="https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1600&q=80"
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0F0F0F]/90 via-[#0F0F0F]/45 to-[#0F0F0F]/60" />
        <div className="absolute bottom-14 left-12 right-12">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em]" style={{ color: '#C9A84C' }}>
            Shine project · By Nurakhmetova
          </p>
          <p className="mt-4 font-serif text-[40px] font-medium leading-tight text-white">
            {t('Один вход.')}<br />{t('Вся банкетная сеть.')}
          </p>
          <p className="mt-4 max-w-md text-[14.5px] text-white/70">
            {t('Брони, календарь залов, склад, официанты и отчеты трех ресторанов — в единой системе Shine project.')}
          </p>
        </div>
      </div>
      <div className="flex w-full items-center justify-center bg-ivory px-6 lg:w-1/2">
        <div className="w-full max-w-md py-16">
          <div className="mb-9">
            <span className="flex h-11 w-11 items-center justify-center bg-gold font-serif text-[22px] font-medium text-[#0F0F0F]">
              S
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
