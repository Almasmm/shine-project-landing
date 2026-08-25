import axios from 'axios'

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'

export const api = axios.create({
  baseURL: API_URL,
  headers: { Accept: 'application/json' },
})

export function apiError(error) {
  const data = error?.response?.data
  return {
    message: data?.message || 'Что-то пошло не так. Попробуйте еще раз.',
    errors: data?.errors || {},
  }
}
