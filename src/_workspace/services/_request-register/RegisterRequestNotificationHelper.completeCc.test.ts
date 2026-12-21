import { beforeEach, describe, expect, mock, test } from 'bun:test'

// ACC_COMPLETE_CC gets the "[Complete]" mail of every vendor region, and nothing when a job reaches Account.
// DB and mail transport are mocked: no query runs and no email is sent.

const member = (EMPCODE: string, EMPEMAIL: string) => ({ EMPCODE, EMPNAME: EMPCODE, EMPEMAIL })
const BASE_GROUPS: Record<string, ReturnType<typeof member>[]> = {
  LOCAL_PO_PIC: [member('P001', 'pic.local@example.com')],
  OVERSEA_PO_PIC: [member('P001', 'pic.local@example.com')],
  PO_CHECKER_MAIN: [member('C001', 'checker@example.com')],
  ACC_LOCAL_MAIN: [member('AL1', 'local.main@example.com')],
  ACC_LOCAL_CC: [member('AL2', 'local.cc@example.com')],
  ACC_OVERSEA_MAIN: [member('AO1', 'oversea.main@example.com')],
  ACC_OVERSEA_CC: [member('S143', 's143@example.com')],
  ACC_COMPLETE_CC: [member('S143', 's143@example.com'), member('S299', 's299@example.com')],
}
let groups = BASE_GROUPS
let region = 'Local'

const search = mock(async (query: string) => {
  const group = query.match(/ag\.GROUP_CODE = '([A-Z0-9_]+)'/)?.[1]
  if (group) return groups[group] || []
  if (query.includes('rr.REQUEST_NUMBER') && query.includes('rr.ASSIGN_TO')) {
    return [{ REQUEST_NUMBER: 'Selection-26-N901', ASSIGN_TO: 'P001', REQUEST_BY_EMPLOYEECODE: 'R001', VENDOR_REGION: region, COMPANY_NAME: 'Supplier Co., Ltd.' }]
  }
  if (query.includes("'R001'")) return [{ EMPNAME: 'Req', EMPSURNAME: 'User', EMPEMAIL: 'requester@example.com' }]
  const byCode = Object.values(groups).flat().find((m) => query.includes(`'${m.EMPCODE}'`))
  return byCode ? [byCode] : []
}) as any

mock.module('@businessData/dbExecute', () => ({
  MySQLExecute: { search, executeList: mock(async () => []), executeGuardedList: mock(async () => []), execute: mock(async () => ({})), searchList: mock(async () => []) },
  OracleExecute: { searchOracle: mock(async () => []) },
}))
const sendEmail = mock(async (..._args: any[]) => ({ success: true })) as any
mock.module('@src/config/sendEmail', () => ({ default: sendEmail }))
mock.module('../_status-master/StatusIdentityService', () => ({
  getWorkflowStepIdentity: async () => ({ accountRegistered: 76, docCheck: 77, poMgrApproval: 83, poGmApproval: 82, mdApproval: 80 }),
}))

const loadHelper = () => import('./RegisterRequestNotificationHelper')
const lastMail = () => {
  expect(sendEmail).toHaveBeenCalledTimes(1)
  const [, to, subject, cc] = sendEmail.mock.calls[0]
  return { to, subject, cc: [...cc].sort() }
}

describe('ACC_COMPLETE_CC', () => {
  beforeEach(() => {
    sendEmail.mockClear()
    groups = BASE_GROUPS
  })

  test('Local complete mail: adds S143 and S299 to the usual Local CC', async () => {
    region = 'Local'
    await (await loadHelper()).sendMail_ToRequester_RegistrationCompleted({ REQUEST_REGISTER_VENDOR_ID: 901, VENDOR_CODE: '20030AC160' })
    const mail = lastMail()
    expect(mail.to).toBe('requester@example.com')
    expect(mail.subject).toContain('[Complete]')
    expect(mail.cc).toEqual(['checker@example.com', 'local.cc@example.com', 'local.main@example.com', 'pic.local@example.com', 's143@example.com', 's299@example.com'])
  })

  test('Oversea complete mail: S143 is in two groups but is CCed once', async () => {
    region = 'Oversea'
    await (await loadHelper()).sendMail_ToRequester_RegistrationCompleted({ REQUEST_REGISTER_VENDOR_ID: 901, VENDOR_CODE: '20031FOL39' })
    expect(lastMail().cc).toEqual(['checker@example.com', 'oversea.main@example.com', 'pic.local@example.com', 's143@example.com', 's299@example.com'])
  })

  test('without the group in the database the complete mail is unchanged', async () => {
    region = 'Local'
    groups = { ...BASE_GROUPS, ACC_COMPLETE_CC: [] }
    await (await loadHelper()).sendMail_ToRequester_RegistrationCompleted({ REQUEST_REGISTER_VENDOR_ID: 901 })
    expect(lastMail().cc).toEqual(['checker@example.com', 'local.cc@example.com', 'local.main@example.com', 'pic.local@example.com'])
  })

  test('the vendor code required mail does not go to ACC_COMPLETE_CC', async () => {
    region = 'Local'
    const accountStep = { WORKFLOW_STEP_MASTER_ID: 76, workflow_step_id: 76, group_code: 'ACC_LOCAL_MAIN' }
    await (await loadHelper()).sendMail_ToApprover_NextStep({ REQUEST_REGISTER_VENDOR_ID: 901 }, accountStep, 'AL1')
    const mail = lastMail()
    expect(mail.to).toBe('local.main@example.com')
    expect(mail.cc).toEqual(['checker@example.com', 'local.cc@example.com', 'pic.local@example.com', 'requester@example.com'])
  })
})
