/// <reference types="vite/client" />

// In development both are empty and the Vite dev proxy forwards /api and /ws to the backend.
// In production set VITE_API_URL (e.g. https://interviewpad-api.onrender.com) and optionally VITE_WS_URL;
// the WebSocket URL defaults to the API URL with an http(s) -> ws(s) scheme swap.
const trim = (s: string) => s.replace(/\/+$/, '')

export const API_BASE: string = trim(import.meta.env.VITE_API_URL ?? '')

export const WS_BASE: string = (() => {
  const explicit = trim(import.meta.env.VITE_WS_URL ?? '')
  if (explicit) return explicit
  if (API_BASE) return API_BASE.replace(/^http/, 'ws')
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`
})()
