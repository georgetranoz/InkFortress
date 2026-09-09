let projectId = null;
let revision = 0;
let csrfToken = null;

export class ApiError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data; }
}
export async function api(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method, credentials: 'same-origin', signal,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('The connection was interrupted. Your open manuscript is still here. Reconnect and retry saving.', 0);
  }
  let data;
  try { data = await response.json(); } catch {
    throw new ApiError(response.ok ? 'The server returned an unreadable response. This action has not been confirmed. Please retry.' : `Request failed (${response.status}). Please retry.`, response.status);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ApiError('The server returned an invalid response. This action has not been confirmed.', response.status);
  if (!response.ok) throw new ApiError(data.error?.message || data.error || data.message || `Request failed (${response.status}).`, response.status, data);
  if (data.csrfToken) csrfToken = data.csrfToken;
  return data;
}
export function getProjectId() { return projectId; }
export function selectProject(id, nextRevision) { projectId = id; revision = nextRevision ?? 0; }
export function getRevision() { return revision; }
export async function saveProject(state) {
  if (!projectId) throw new Error('Open a book before saving.');
  const savingId = projectId, savingRevision = revision;
  const result = await api(`/api/projects/${encodeURIComponent(savingId)}`, { method: 'PUT', body: { state, revision: savingRevision } });
  if (result.id !== savingId || result.revision !== savingRevision + 1) throw new ApiError('The server did not confirm this book revision. Keep your draft and retry saving.', 502);
  if (projectId !== savingId) throw new ApiError('The open book changed while saving. Reopen the book to check its saved version.', 409);
  revision = result.revision;
  return result;
}
