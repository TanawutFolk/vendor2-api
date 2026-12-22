import { describe, expect, mock, test } from 'bun:test'
import { isSupplierListAdmin, readSelectedUserGroup } from './SupplierAdmin'

// The security center is mocked: no network call is made.
const ADMIN_GROUP = 'Supplier List Admin'
const groupsResponse = (groups: [number, string][]) => ({
  ok: true,
  json: async () => ({ Status: true, ResultOnDb: groups.map(([USER_GROUP_ID, USER_GROUP_NAME]) => ({ USER_GROUP_ID, USER_GROUP_NAME })) }),
})
const adminMember = () => groupsResponse([[92, 'Employee'], [149, 'Tester'], [165, ADMIN_GROUP]])

describe('isSupplierListAdmin', () => {
  test('true when the user is in group 165 of application 117 and has it selected', async () => {
    const fetchImpl = mock(async (_url: string) => adminMember())
    expect(await isSupplierListAdmin('S00823', ADMIN_GROUP, fetchImpl)).toBe(true)
    const url = decodeURIComponent(String(fetchImpl.mock.calls[0][0]))
    expect(url).toContain('/security-center/getUserGroupByUsernameAndApplication?data=')
    expect(url).toContain('"USER_NAME":"S00823"')
    expect(url).toContain('"APPLICATION_ID":"117"')
  })

  test('selected group name is compared without case or outer spaces', async () => {
    expect(await isSupplierListAdmin('S00823', '  supplier list admin ', async () => adminMember())).toBe(true)
  })

  test('member of 165 but another group selected: not admin', async () => {
    expect(await isSupplierListAdmin('S00823', 'Tester', async () => adminMember())).toBe(false)
  })

  test('no group selected: not admin and no call', async () => {
    const fetchImpl = mock(async () => adminMember())
    expect(await isSupplierListAdmin('S00823', '', fetchImpl)).toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  test('not a member: a header naming the admin group does not help', async () => {
    const notMember = async () => groupsResponse([[92, 'Employee'], [164, 'Suppiler List Acc']])
    expect(await isSupplierListAdmin('S00689', ADMIN_GROUP, notMember)).toBe(false)
  })

  test('another group renamed to the admin name does not count: matched by id 165', async () => {
    expect(await isSupplierListAdmin('S00689', ADMIN_GROUP, async () => groupsResponse([[170, ADMIN_GROUP]]))).toBe(false)
  })

  test('asks the security center every time: removal from the group applies at once', async () => {
    let groups: [number, string][] = [[165, ADMIN_GROUP]]
    const fetchImpl = mock(async () => groupsResponse(groups))
    expect(await isSupplierListAdmin('S00823', ADMIN_GROUP, fetchImpl)).toBe(true)
    groups = [[149, 'Tester']]
    expect(await isSupplierListAdmin('S00823', ADMIN_GROUP, fetchImpl)).toBe(false)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  test('security center down or failing: treated as not admin', async () => {
    expect(await isSupplierListAdmin('S00001', ADMIN_GROUP, async () => { throw new Error('ECONNREFUSED') })).toBe(false)
    expect(await isSupplierListAdmin('S00002', ADMIN_GROUP, async () => ({ ok: true, json: async () => ({ Status: false }) }))).toBe(false)
  })

  test('no employee code: not admin and no call', async () => {
    const fetchImpl = mock(async () => adminMember())
    expect(await isSupplierListAdmin('', ADMIN_GROUP, fetchImpl)).toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('readSelectedUserGroup', () => {
  test('decodes the URI-encoded header value', () => {
    expect(readSelectedUserGroup('Supplier%20List%20Admin')).toBe(ADMIN_GROUP)
    expect(readSelectedUserGroup(['Tester', 'x'])).toBe('Tester')
  })

  test('missing or malformed header: no group', () => {
    expect(readSelectedUserGroup(undefined)).toBe('')
    expect(readSelectedUserGroup('%E0%A4%A')).toBe('')
  })
})
