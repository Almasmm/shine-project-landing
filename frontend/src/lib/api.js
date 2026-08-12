import axios from 'axios'

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'

export const api = axios.create({
  baseURL: API_URL,
  headers: { Accept: 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401 && localStorage.getItem('auth_token')) {
      localStorage.removeItem('auth_token')
      if (window.location.pathname.startsWith('/dashboard')) {
        window.location.href = '/login'
      }
    }
    return Promise.reject(error)
  }
)

/**
 * Download a CSV export. The API is token-authenticated, so a plain <a href>
 * would arrive without the Authorization header — fetch the blob first, then
 * hand it to the browser as a file.
 */
export async function downloadExport(dataset, params = {}) {
  const res = await api.get(`/exports/${dataset}`, { params, responseType: 'blob' })

  // Laravel puts the name in Content-Disposition; fall back to the dataset.
  const disposition = res.headers['content-disposition'] || ''
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)
  const filename = match ? decodeURIComponent(match[1]) : `${dataset}.csv`

  const url = URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/** Extract a human error message + field errors from a Laravel error response. */
export function apiError(error) {
  const data = error?.response?.data
  return {
    message: data?.message || 'Что-то пошло не так. Попробуйте еще раз.',
    errors: data?.errors || {},
  }
}
