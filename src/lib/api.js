const cookie = (name) => document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.split('=')[1]

export class ApiError extends Error {
  constructor(message, fields = {}) {
    super(message)
    this.fields = fields
  }
}

const flat = (value) => (Array.isArray(value) ? value.map(flat).join(' ') : typeof value === 'object' && value ? flat(Object.values(value)) : String(value))

// Django sends either a list of messages, { detail }, or messages per field.
function toError(status, body) {
  if (Array.isArray(body)) return new ApiError(flat(body))
  if (body?.detail) return new ApiError(flat(body.detail))
  if (status === 400 && body) {
    const { non_field_errors: general, ...rest } = body
    const fields = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, flat(v)]))
    return new ApiError(general ? flat(general) : 'Check the highlighted fields.', fields)
  }
  return new ApiError('Something went wrong on the server. Try again in a moment.')
}

export async function api(path, { method = 'GET', data, signal } = {}) {
  const headers = {}
  if (data !== undefined) headers['Content-Type'] = 'application/json'
  if (method !== 'GET') headers['X-CSRFToken'] = cookie('csrftoken') ?? ''
  let response
  try {
    response = await fetch(`/api/${path}`, { method, headers, signal, body: data === undefined ? undefined : JSON.stringify(data) })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError('The server could not be reached. Check your connection.')
  }
  if (response.status === 401) window.dispatchEvent(new Event('signed-out'))
  if (response.status === 204) return null
  const body = await response.json().catch(() => null)
  if (!response.ok) throw toError(response.status, body)
  return body
}

export const query = (params) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString()
