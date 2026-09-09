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
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error?.message || data.error || data.message || `Request failed (${response.status}).`, response.status, data);
  if (data.csrfToken) csrfToken = data.csrfToken;
  return data;
}
export function getProjectId() { return projectId; }
export function selectProject(id, nextRevision) { projectId = id; revision = nextRevision ?? 0; }
export function getRevision() { return revision; }
export async function saveProject(state) {
  if (!projectId) throw new Error('Open a book before saving.');
  const result = await api(`/api/projects/${encodeURIComponent(projectId)}`, { method: 'PUT', body: { state, revision } });
  revision = result.revision;
  return result;
}
