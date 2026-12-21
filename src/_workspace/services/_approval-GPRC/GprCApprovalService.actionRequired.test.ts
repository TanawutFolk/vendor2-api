import { describe, expect, mock, test } from 'bun:test'

// GPR C Action Required is a notification only: the PIC is given by employee code (name/email come from the
// person directory) and there is no result tracking. DB + mail transport are mocked — nothing real is queried or sent.
// Mocks + import are per-test so bun's global mock.module can't leak across files.

const flushPostCommit = () => new Promise((resolve) => setTimeout(resolve, 30))

type ActionRow = Record<string, any> | null

async function setup(options: { actionRow?: ActionRow } = {}) {
  const executed: string[] = []
  const searched: string[] = []
  const mails: { to: string; subject: string }[] = []
  const members: Record<string, { EMPNAME: string; EMPSURNAME: string; EMPEMAIL: string }> = {
    S094: { EMPNAME: 'MS.KITTIMA', EMPSURNAME: 'WHANGSRI', EMPEMAIL: 'kittima@example.com' },
  }

  const search = mock(async (query: string) => {
    searched.push(query)
    if (query.includes('member_fed')) {
      const match = query.match(/EMPCODE = '([^']*)'/)
      const member = match ? members[match[1]] : undefined
      return member ? [member] : []
    }
    if (query.includes('FROM REQUEST_VENDOR_GPR_C_ACTION_REQUIRED ar')) {
      return options.actionRow ? [options.actionRow] : []
    }
    if (query.includes('FROM REQUEST_VENDOR_GPR_C_FLOWS f')) {
      return [{ REQUEST_VENDOR_GPR_C_FLOWS_ID: 3, REQUEST_REGISTER_VENDOR_ID: 13 }]
    }
    if (query.includes('REQUEST_VENDOR_GPR_C_STEPS s') && query.includes("status_master.STATUS_CODE = 'IN_PROGRESS'")) {
      return [
        {
          REQUEST_VENDOR_GPR_C_STEPS_ID: 13,
          REQUEST_VENDOR_GPR_C_FLOWS_ID: 3,
          STEP_ORDER: 1,
          STEP_CODE: 'PRODUCT_GROUP_CHECKER',
          STEP_NAME: '980MM (9M) Checker',
          APPROVER_EMPCODE: 'S00823',
          M_APPROVAL_STEP_STATUS_ID: 2,
          STEP_STATUS: 'in_progress',
        },
      ]
    }
    return []
  }) as any

  const execute = mock(async (query: string) => {
    executed.push(query)
    return { insertId: 21, affectedRows: 1 }
  }) as any

  mock.module('@businessData/dbExecute', () => ({
    MySQLExecute: {
      search,
      execute,
      executeList: mock(async () => []),
      executeGuardedList: mock(async () => []),
      searchList: mock(async () => []),
    },
  }))

  // Export the full superset so this mock never breaks ApprovalQueueService's import when bun's
  // global mock.module registry is shared across test files.
  mock.module('../_request-register/RegisterRequestNotificationHelper', () => ({
    sendMail_ToApprover_NextStep: mock(async () => undefined),
    sendMail_ToPic_RequestRejected: mock(async () => undefined),
    sendMail_ToPic_RecheckByApprover: mock(async () => undefined),
    sendMail_ToPic_RecheckByPoMgr: mock(async () => undefined),
    sendMail_ToUser_ActionRequired: mock(async () => undefined),
    sendMail_ToRequester_GprCApproved: mock(async () => undefined),
    sendMail_ToRequester_RegistrationCompleted: mock(async () => undefined),
    sendMail_ToRequester_RegistrationIncomplete: mock(async () => undefined),
    sendMail_NegotiationStageDispatch: mock(async () => undefined),
  }))

  mock.module('../_status-master/StatusIdentityService', () => {
    const identity = {
      workflowStep: {
        requestSubmitted: 297,
        picReview: 298,
        poPicInProgress: 299,
        vendorDisagreed: 300,
        issueGprB: 301,
        issueGprC: 302,
        docCheck: 303,
        poMgrApproval: 304,
        poGmApproval: 305,
        mdApproval: 306,
        accountRegistered: 307,
      },
      approvalStep: { pending: 1, inProgress: 2, approved: 3, rejected: 4, skipped: 5 },
      requestState: { inProgress: 1, completed: 2, rejected: 3, cancelled: 4 },
      requestStatus: { rejected: 99 },
      vendor: { notRegistered: 1, registered: 2, inProgress: 3, cannotRegister: 4 },
      gprCFlow: { draft: 1, requesterSetup: 2, inProgress: 3, approved: 4, rejected: 5, recheckRequired: 6 },
      actionResult: { pending: 1, incomplete: 2, completed: 3 },
    }

    return {
      getWorkflowStepIdentity: mock(async () => identity.workflowStep),
      getWorkflowStepTypeIdentity: mock(async () => identity.workflowStep),
      getApprovalStepStatusIdentity: mock(async () => identity.approvalStep),
      getRequestStateIdentity: mock(async () => identity.requestState),
      getRequestStatusIdentity: mock(async () => identity.requestStatus),
      getVendorStatusIdentity: mock(async () => identity.vendor),
      getGprCFlowStatusIdentity: mock(async () => identity.gprCFlow),
      getActionResultStatusIdentity: mock(async () => identity.actionResult),
    }
  })

  mock.module('@src/config/sendEmail', () => ({
    default: mock(async (_html: string, to: string, subject: string) => {
      mails.push({ to, subject })
      return { success: true }
    }),
  }))

  const { GprCApprovalService } = await import('./GprCApprovalService')
  return { GprCApprovalService, executed, searched, mails }
}

const openActionRow = {
  REQUEST_VENDOR_GPR_C_ACTION_REQUIRED_ID: 21,
  REQUEST_VENDOR_GPR_C_FLOWS_ID: 3,
  REQUEST_VENDOR_GPR_C_STEPS_ID: 13,
  REQUEST_REGISTER_VENDOR_ID: 13,
  STAGE_CODE: 'PRODUCT_GROUP_CHECKER',
  STAGE_NAME: '980MM (9M) Checker',
  PIC_EMPCODE: 'S094',
  PIC_NAME: 'MS.KITTIMA WHANGSRI',
  PIC_EMAIL: 'kittima@example.com',
}

describe('GprCApprovalService Action Required notifications (by employee code)', () => {
  test('sends Action Required to the PIC resolved from the employee code, ignoring browser-sent name/email', async () => {
    const { GprCApprovalService, executed, mails } = await setup({ actionRow: openActionRow })

    const result = await GprCApprovalService.actionRequired({
      REQUEST_REGISTER_VENDOR_ID: 13,
      ACTION_BY: 'S00823',
      PIC_EMPCODE: 'S094',
      PIC_NAME: 'Someone Else',
      PIC_EMAIL: 'spoofed@example.com',
      REQUIRED_DETAIL: 'Please send the GPR file',
    })

    expect(result.Status).toBe(true)
    const insertSql = executed.find((sql) => sql.includes('INSERT INTO REQUEST_VENDOR_GPR_C_ACTION_REQUIRED')) || ''
    expect(insertSql).toContain("'S094'")
    expect(insertSql).toContain("'MS.KITTIMA WHANGSRI'")
    expect(insertSql).toContain("'kittima@example.com'")
    expect(insertSql).not.toContain('spoofed@example.com')

    await flushPostCommit()
    expect(mails).toHaveLength(1)
    expect(mails[0].to).toBe('kittima@example.com')
  })

  test('rejects Action Required without a PIC employee code', async () => {
    const { GprCApprovalService, executed } = await setup()

    const result = await GprCApprovalService.actionRequired({
      REQUEST_REGISTER_VENDOR_ID: 13,
      ACTION_BY: 'S00823',
      PIC_EMAIL: 'kittima@example.com',
    })

    expect(result.Status).toBe(false)
    expect(result.Message).toBe('PIC employee code is required')
    expect(executed).toHaveLength(0)
  })

  test('rejects Action Required for an employee code that is not in the person directory', async () => {
    const { GprCApprovalService, executed } = await setup()

    const result = await GprCApprovalService.actionRequired({
      REQUEST_REGISTER_VENDOR_ID: 13,
      ACTION_BY: 'S00823',
      PIC_EMPCODE: 'X999',
    })

    expect(result.Status).toBe(false)
    expect(result.Message).toBe('Employee code not found: X999')
    expect(executed).toHaveLength(0)
  })

  test('returns the request notifications with the GPR C flow (no result status)', async () => {
    const { GprCApprovalService, searched } = await setup({ actionRow: openActionRow })

    const result = await GprCApprovalService.getFlow({ REQUEST_REGISTER_VENDOR_ID: 13 })

    expect(result.Status).toBe(true)
    expect(result.ResultOnDb.action_required).toHaveLength(1)
    const listSql = searched.find((sql) => sql.includes('FROM REQUEST_VENDOR_GPR_C_ACTION_REQUIRED ar') && sql.includes('REQUEST_VENDOR_GPR_C_FLOWS_ID = 3')) || ''
    expect(listSql).toContain('ar.INUSE = 1')
    expect(listSql).not.toContain('RESULT_STATUS')
  })

  test('has no Action Required result tracking or PIC queue any more', async () => {
    const { GprCApprovalService } = await setup()
    const service = GprCApprovalService as Record<string, unknown>

    expect(service.recordActionResult).toBeUndefined()
    expect(service.getActionRequiredQueue).toBeUndefined()
  })
})
