import { describe, expect, mock, test } from 'bun:test'

// Supplier List Admin reassigns the current step to anyone. DB, security center and mail are mocked.

const ADMIN_GROUP = 'Supplier List Admin'
const baseRequest = {
  REQUEST_REGISTER_VENDOR_ID: 101,
  VENDORS_ID: 55,
  ASSIGN_TO: 'S00007',
  VENDOR_REGION: 'Local',
  REQUEST_NUMBER: 'Selection-26-N101',
  M_REQUEST_STATE_ID: 1,
  CURRENT_REQUEST_APPROVAL_STEP_ID: 10,
  LOCK_VERSION: 4,
}
const step = (over: Record<string, unknown>) => ({
  REQUEST_APPROVAL_STEP_ID: 10,
  REQUEST_REGISTER_VENDOR_ID: 101,
  M_APPROVAL_STEP_STATUS_ID: 2,
  STEP_ORDER: 3,
  APPROVER_EMPCODE: 'S00001',
  ...over,
})

async function setup(currentStep: Record<string, unknown>, opts: { member?: any; admins?: string[] } = {}) {
  const search = mock(async (query: string) => {
    // getMemberByEmpCode (person directory), getApprovalSteps, then getById (also mentions EMPSURNAME).
    if (query.includes('EMPSURNAME') && !query.includes('request_approval_step')) {
      return opts.member === undefined ? [{ EMPNAME: 'Out', EMPSURNAME: 'Sider', EMPEMAIL: 'outsider@example.com' }] : opts.member
    }
    if (query.includes('request_approval_step ras') && query.includes('STEP_ORDER ASC')) return [currentStep]
    if (query.includes('request_register_vendor')) return [baseRequest]
    return []
  }) as any
  const executeGuardedList = mock(async (..._args: any[]) => [])
  mock.module('@businessData/dbExecute', () => ({
    MySQLExecute: { search, executeGuardedList, executeList: mock(async () => []), execute: mock(async () => ({})), searchList: mock(async () => []) },
    OracleExecute: { searchOracle: mock(async () => []) },
  }))
  // Admin = member of the admin group AND that group selected in the web picker.
  const isAdmin = mock(
    async (code: unknown, group: unknown) => (opts.admins ?? ['ADMIN1']).includes(String(code)) && group === ADMIN_GROUP
  )
  mock.module('../Common/SupplierAdmin', () => ({ isSupplierListAdmin: isAdmin }))
  mock.module('../_status-master/StatusIdentityService', () => ({
    getWorkflowStepIdentity: mock(async () => ({})),
    getWorkflowStepTypeIdentity: mock(async () => ({})),
    getApprovalStepStatusIdentity: mock(async () => ({ pending: 1, inProgress: 2, approved: 3, rejected: 4, skipped: 5 })),
    getRequestStateIdentity: mock(async () => ({ inProgress: 1, completed: 2, rejected: 3, cancelled: 4 })),
    getRequestStatusIdentity: mock(async () => ({ rejected: 99 })),
    getVendorStatusIdentity: mock(async () => ({})),
    getGprCFlowStatusIdentity: mock(async () => ({})),
    getActionResultStatusIdentity: mock(async () => ({})),
  }))
  mock.module('@src/config/sendEmail', () => ({ default: mock(async () => ({ success: true })) }))
  const { ApprovalQueueService } = await import('./ApprovalQueueService')
  const run = (payload: Record<string, unknown>) =>
    ApprovalQueueService.reassignAssignment({
      REQUEST_REGISTER_VENDOR_ID: 101,
      SCOPE: 'CURRENT_STEP',
      TO_EMPCODE: 'x900',
      REASON: 'on leave',
      UPDATE_BY: 'ADMIN1',
      SELECTED_USER_GROUP: ADMIN_GROUP,
      ...payload,
    })
  const sqls = () => (executeGuardedList.mock.calls[0]?.[1] || []) as string[]
  return { run, sqls, isAdmin, executeGuardedList }
}

describe('admin reassign of the current step', () => {
  test('approver step (MD): moves the step approver to someone outside the MD group', async () => {
    const t = await setup(step({ STEP_CODE: 'MD_APPROVAL', ACTOR_TYPE: 'APPROVER', GROUP_CODE: 'MD', DESCRIPTION: 'MD Approval' }))
    const res = await t.run({})
    expect(res.Status).toBe(true)
    const [moveSql, historySql, logSql] = t.sqls()
    expect(moveSql).toContain('UPDATE request_approval_step SET')
    expect(moveSql).toContain("APPROVER_EMPCODE = 'X900'")
    expect(moveSql).toContain("ASSIGNMENT_MODE = 'MANUAL'")
    expect(moveSql).toContain('REQUEST_APPROVAL_STEP_ID = 10')
    expect(moveSql).not.toContain('ASSIGN_TO')
    expect(historySql).toContain("'CURRENT_STEP'")
    expect(historySql).toContain("'S00001'")
    expect(historySql).toContain('Reassigned by Supplier List Admin')
    expect(logSql).toContain("'reassigned'")
  })

  test('Account step works the same way', async () => {
    const t = await setup(step({ STEP_CODE: 'ACCOUNT_REGISTERED', ACTOR_TYPE: 'ACCOUNT', GROUP_CODE: 'ACC_LOCAL_MAIN' }))
    expect((await t.run({})).Status).toBe(true)
    expect(t.sqls()[0]).toContain("APPROVER_EMPCODE = 'X900'")
  })

  test('PO PIC step: moves ASSIGN_TO, even to someone outside the PO PIC group', async () => {
    const t = await setup(step({ STEP_CODE: 'PO_PIC_IN_PROGRESS', ACTOR_TYPE: 'PIC', GROUP_CODE: 'LOCAL_PO_PIC' }))
    expect((await t.run({})).Status).toBe(true)
    const [moveSql, historySql, logSql] = t.sqls()
    expect(moveSql).toContain("ASSIGN_TO = 'X900'")
    expect(moveSql).toContain("PIC_EMAIL = 'outsider@example.com'")
    expect(historySql).toContain("'REQUEST_PIC'")
    expect(historySql).toContain("'S00007'")
    expect(logSql).toContain("'reassigned_pic'")
  })

  test('not an admin: refused, nothing written', async () => {
    const t = await setup(step({ STEP_CODE: 'MD_APPROVAL', ACTOR_TYPE: 'APPROVER' }), { admins: [] })
    const res = await t.run({})
    expect(res.Status).toBe(false)
    expect(res.Message).toContain('Only Supplier List Admin')
    expect(t.executeGuardedList).not.toHaveBeenCalled()
  })

  test('admin member with another group selected in the picker: refused', async () => {
    const t = await setup(step({ ACTOR_TYPE: 'APPROVER' }))
    const res = await t.run({ SELECTED_USER_GROUP: 'Tester' })
    expect(res.Status).toBe(false)
    expect(res.Message).toContain('Only Supplier List Admin')
    expect(t.isAdmin).toHaveBeenCalledWith('ADMIN1', 'Tester')
    expect(t.executeGuardedList).not.toHaveBeenCalled()
  })

  test('Issue GPR C (requester step) cannot be reassigned here', async () => {
    const t = await setup(step({ STEP_CODE: 'ISSUE_GPR_C', ACTOR_TYPE: 'REQUESTER', DESCRIPTION: 'Issue GPR C' }))
    const res = await t.run({})
    expect(res.Status).toBe(false)
    expect(res.Message).toContain('"Issue GPR C" cannot be reassigned')
  })

  test('unknown employee or the same person: refused', async () => {
    const unknown = await setup(step({ ACTOR_TYPE: 'APPROVER' }), { member: [] })
    expect((await unknown.run({})).Message).toContain('not found in PERSON directory')
    const same = await setup(step({ ACTOR_TYPE: 'APPROVER' }))
    expect((await same.run({ TO_EMPCODE: 's00001' })).Message).toContain('already assigned')
  })

  test('the normal PO PIC reassign does not ask the security center', async () => {
    const t = await setup(step({ ACTOR_TYPE: 'PIC' }))
    await t.run({ SCOPE: 'REQUEST_PIC', TO_EMPCODE: 'S00008' })
    expect(t.isAdmin).not.toHaveBeenCalled()
  })
})
