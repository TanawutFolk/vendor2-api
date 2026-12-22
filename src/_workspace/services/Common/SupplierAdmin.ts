// Supplier List Admin = members of one security-center user group (default 165, "Supplier List Admin")
// who have that group selected in the web's user-group picker. Admins see every request on the list
// pages and can reassign the current step to any employee.
// The web sends the selected group name in the X-Vendor-User-Group header. It only switches admin
// view on or off: the security center is asked on every call, so a user who is not a member of the
// admin group never gets admin view whatever the header says, and a removal applies at once.
// The group is matched by id; the selected name must be that group's current name.
// If the security center cannot be reached, the user is treated as a normal user (own work only).

const DEFAULT_SECURITY_CENTER_API_URL = 'http://192.168.14.235:7010/api'
const DEFAULT_ADMIN_USER_GROUP_ID = 165
const DEFAULT_APPLICATION_ID = 117
const TIMEOUT_MS = 3000

export const SELECTED_USER_GROUP_HEADER = 'x-vendor-user-group'

type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>
type UserGroupResponse = { Status?: boolean; ResultOnDb?: { USER_GROUP_ID?: unknown; USER_GROUP_NAME?: unknown }[] }

const getConfig = () => ({
  url: String(process.env.SECURITY_CENTER_API_URL || DEFAULT_SECURITY_CENTER_API_URL).replace(/\/+$/, ''),
  groupId: Number(process.env.SUPPLIER_ADMIN_USER_GROUP_ID) || DEFAULT_ADMIN_USER_GROUP_ID,
  applicationId: Number(process.env.SECURITY_CENTER_APPLICATION_ID) || DEFAULT_APPLICATION_ID,
})

const normalizeGroupName = (value: unknown) =>
  String(value ?? '')
    .trim()
    .toUpperCase()

// Header value is URI-encoded by the web; a malformed value counts as "no group selected".
export const readSelectedUserGroup = (headerValue: unknown): string => {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue
  try {
    return decodeURIComponent(String(raw ?? '')).trim()
  } catch {
    return ''
  }
}

export const isSupplierListAdmin = async (
  empCodeRaw: unknown,
  selectedUserGroupRaw: unknown,
  fetchImpl: FetchLike = fetch
): Promise<boolean> => {
  const empCode = String(empCodeRaw ?? '').trim()
  const selectedUserGroup = normalizeGroupName(selectedUserGroupRaw)
  if (!empCode || !selectedUserGroup) return false

  const { url, groupId, applicationId } = getConfig()

  try {
    const query = encodeURIComponent(JSON.stringify({ USER_NAME: empCode, APPLICATION_ID: String(applicationId) }))
    const res = await fetchImpl(`${url}/security-center/getUserGroupByUsernameAndApplication?data=${query}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const body = (await res.json()) as UserGroupResponse
    if (!res.ok || !body?.Status) return false

    return (body.ResultOnDb || []).some(
      (group) => Number(group?.USER_GROUP_ID) === groupId && normalizeGroupName(group?.USER_GROUP_NAME) === selectedUserGroup
    )
  } catch {
    // Security center unreachable or slow: fall back to the normal (own work only) view.
    return false
  }
}
