export const fmt = (seconds: number) => `${String(Math.floor(Math.max(0, seconds) / 3600)).padStart(2, '0')}:${String(Math.floor((Math.max(0, seconds) % 3600) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`

export const time = (value: string | null) => value ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(value)) : '—'
