import { describe, expect, mock, test } from 'bun:test'

// The "[REJECT] ... has been rejected" email says who pressed Reject and at which step. A GPR C reject also
// CCs everyone in the request's GPR C Circular list; a main-workflow reject does not.
// DB and mail transport are mocked: no query runs and no email is sent.

const GROUP_MEMBERS: Record<string, { EMPCODE: string; EMPEMAIL: string }[]> = {
  LOCAL_PO_PIC: [
    { EMPCODE: 'P001', EMPEMAIL: 'po.pic.assigned@example.com' },
    { EMPCODE: 'P002', EMPEMAIL: 'po.peer.one@example.com' },
  ],
  PO_CHECKER_MAIN: [{ EMPCODE: 'C001', EMPEMAIL: 'po.checker@example.com' }],
}

const PEOPLE: Record<string, { EMPNAME: string; EMPSURNAME: string; EMPEMAIL: string }> = {
  R001: { EMPNAME: 'Req', EMPSURNAME: 'User', EMPEMAIL: 'requester@example.com' },
  P001: { EMPNAME: 'Assigned', EMPSURNAME: 'Pic', EMPEMAIL: 'po.pic.assigned@example.com' },
  G001: { EMPNAME: 'Gpr', EMPSURNAME: 'Checker', EMPEMAIL: 'gpr.checker@example.com' },
  M001: { EMPNAME: 'Po', EMPSURNAME: 'Manager', EMPEMAIL: 'po.mgr@example.com' },
  X001: { EMPNAME: 'Circ', EMPSURNAME: 'One', EMPEMAIL: 'circular.one@example.com' },
  X002: { EMPNAME: 'Circ', EMPSURNAME: 'Two', EMPEMAIL: 'circular.two@example.com' },
}

async function setup() {
  const search = mock(async (query: string) => {
    const group = query.match(/ag\.GROUP_CODE = '([A-Z0-9_]+)'/)?.[1]
    if (group) return GROUP_MEMBERS[group] || []
    if (query.includes('rr.REQUEST_NUMBER') && query.includes('rr.ASSIGN_TO')) {
      return [
        {
          REQUEST_NUMBER: 'Selection-26-N902',
          ASSIGN_TO: 'P001',
          REQUEST_BY_EMPLOYEECODE: 'R001',
          VENDOR_REGION: 'Local',
          VENDOR_EMAIL: 'contact@supplier.example',
          VENDOR_MAIN_EMAIL: 'main@supplier.example',
          COMPANY_NAME: 'Supplier Co., Ltd.',
          GPR_C_CIRCULAR_JSON: JSON.stringify([
            { empcode: 'X001', name: 'Circ One', email: 'circular.one@example.com' },
            { empcode: 'X002', name: 'Circ Two', email: 'circular.two@example.com' },
          ]),
        },
      ]
    }
    const empCode = Object.keys(PEOPLE).find((code) => query.includes(`'${code}'`))
    if (empCode) return [PEOPLE[empCode]]
    return []
  }) as any

  mock.module('@businessData/dbExecute', () => ({
    MySQLExecute: {
      search,
      executeList: mock(async () => []),
      executeGuardedList: mock(async () => []),
      execute: mock(async () => ({ insertId: 1 })),
      searchList: mock(async () => []),
    },
    OracleExecute: { searchOracle: mock(async () => []) },
  }))

  // Same superset shape as the GPR C email test, so a shared bun mock registry stays consistent.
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

  const sendEmail = mock(async (..._args: any[]) => ({ success: true }))
  mock.module('@src/config/sendEmail', () => ({ default: sendEmail }))

  const { sendMail_ToPic_RequestRejected } = await import('./RegisterRequestNotificationHelper')
  return { sendMail_ToPic_RequestRejected, sendEmail }
}

const lastCall = (sendEmail: any) => {
  const [html, toEmail, subject, ccEmails] = sendEmail.mock.calls.at(-1)
  return { html: String(html), toEmail, subject, ccEmails: [...ccEmails] as string[] }
}

describe('sendMail_ToPic_RequestRejected', () => {
  test('GPR C reject: names the GPR C step and who rejected, and CCs the whole Circular list', async () => {
    const { sendMail_ToPic_RequestRejected, sendEmail } = await setup()

    await sendMail_ToPic_RequestRejected(
      { REQUEST_REGISTER_VENDOR_ID: 902, APPROVER_REMARK: 'GPR C not acceptable', APPROVE_BY: 'G001', UPDATE_BY: 'G001' },
      { step_code: 'ISSUE_GPR_C', DESCRIPTION: 'Issue GPR C', approver_id: 'P001' },
      { rejectedAtStep: 'Issue GPR C - 980MM (9M) Checker', ccGprCCircular: true }
    )

    const mail = lastCall(sendEmail)
    expect(mail.toEmail).toBe('po.pic.assigned@example.com')
    expect(mail.subject).toContain('[REJECT]')
    expect(mail.ccEmails).toContain('circular.one@example.com')
    expect(mail.ccEmails).toContain('circular.two@example.com')
    expect(mail.ccEmails).toContain('requester@example.com')
    expect(mail.ccEmails).toContain('po.peer.one@example.com')
    expect(mail.ccEmails).not.toContain('contact@supplier.example')
    expect(mail.html).toContain('was rejected at <strong>Issue GPR C - 980MM (9M) Checker</strong> by <strong>Gpr Checker</strong>.')
    expect(mail.html).toContain('ในขั้นตอน <strong>Issue GPR C - 980MM (9M) Checker</strong> โดย <strong>Gpr Checker</strong>')
  })

  test('main-workflow reject is unchanged: same recipients, no Circular CC, no rejected-by line', async () => {
    const { sendMail_ToPic_RequestRejected, sendEmail } = await setup()

    await sendMail_ToPic_RequestRejected(
      { REQUEST_REGISTER_VENDOR_ID: 902, APPROVER_REMARK: 'Price too high', APPROVE_BY: 'M001', UPDATE_BY: 'M001' },
      { step_code: 'PO_MGR_APPROVAL', DESCRIPTION: 'PO Mgr Approval', approver_id: 'M001' }
    )

    const mail = lastCall(sendEmail)
    expect(mail.toEmail).toBe('po.pic.assigned@example.com')
    expect(mail.ccEmails).toEqual(['po.peer.one@example.com', 'requester@example.com', 'po.mgr@example.com'])
    expect(mail.html).toContain('was rejected. The reason is below.')
    expect(mail.html).toContain('ไม่ได้รับการอนุมัติ สาเหตุอยู่ด้านล่าง')
    expect(mail.html).not.toContain('Po Manager</strong>')
  })
})
