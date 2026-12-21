import { describe, expect, mock, test } from 'bun:test'

// Recipients of the "[Incomplete] ... ended as Vendor Disagreed" email. The request ends at Issue GPR B / C,
// before Account is involved, so it goes To the Requester with CC to PO Checker Main and every PO PIC of the
// vendor's region (the assigned PIC and the other PO staff in that group), never to Account or the vendor.
// DB and mail transport are mocked: no query runs and no email is sent.

const GROUP_MEMBERS: Record<string, { EMPCODE: string; EMPEMAIL: string }[]> = {
  LOCAL_PO_PIC: [
    { EMPCODE: 'P001', EMPEMAIL: 'po.pic.assigned@example.com' },
    { EMPCODE: 'P002', EMPEMAIL: 'po.peer.one@example.com' },
    { EMPCODE: 'P003', EMPEMAIL: 'po.peer.two@example.com' },
  ],
  OVERSEA_PO_PIC: [{ EMPCODE: 'O001', EMPEMAIL: 'oversea.pic@example.com' }],
  PO_CHECKER_MAIN: [{ EMPCODE: 'C001', EMPEMAIL: 'po.checker@example.com' }],
  ACC_LOCAL_MAIN: [{ EMPCODE: 'A001', EMPEMAIL: 'account.main@example.com' }],
  ACC_LOCAL_CC: [{ EMPCODE: 'A002', EMPEMAIL: 'account.cc@example.com' }],
}

async function setup() {
  const search = mock(async (query: string) => {
    const group = query.match(/ag\.GROUP_CODE = '([A-Z0-9_]+)'/)?.[1]
    if (group) return GROUP_MEMBERS[group] || []
    if (query.includes('rr.REQUEST_NUMBER') && query.includes('rr.ASSIGN_TO')) {
      return [
        {
          REQUEST_NUMBER: 'Selection-26-N901',
          ASSIGN_TO: 'P001',
          REQUEST_BY_EMPLOYEECODE: 'R001',
          VENDOR_REGION: 'Local',
          VENDOR_EMAIL: 'contact@supplier.example',
          VENDOR_MAIN_EMAIL: 'main@supplier.example',
          COMPANY_NAME: 'Supplier Co., Ltd.',
        },
      ]
    }
    if (query.includes("'R001'")) return [{ EMPNAME: 'Req', EMPSURNAME: 'User', EMPEMAIL: 'requester@example.com' }]
    if (query.includes("'P001'") && query.includes('approval_group_member')) {
      return [{ EMPNAME: 'Assigned PIC', EMPEMAIL: 'po.pic.assigned@example.com' }]
    }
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

  const sendEmail = mock(async (..._args: any[]) => ({ success: true }))
  mock.module('@src/config/sendEmail', () => ({ default: sendEmail }))

  const { sendMail_ToRequester_RegistrationIncomplete } = await import('./RegisterRequestNotificationHelper')
  return { sendMail_ToRequester_RegistrationIncomplete, sendEmail }
}

describe('sendMail_ToRequester_RegistrationIncomplete recipients', () => {
  test('To Requester, CC PO Checker and every PO PIC of the region, no Account and no vendor', async () => {
    const { sendMail_ToRequester_RegistrationIncomplete, sendEmail } = await setup()

    await sendMail_ToRequester_RegistrationIncomplete({ REQUEST_REGISTER_VENDOR_ID: 901, APPROVER_REMARK: 'Vendor declined GPR B' })

    expect(sendEmail).toHaveBeenCalledTimes(1)
    const [, toEmail, subject, ccEmails] = (sendEmail as any).mock.calls[0]
    expect(toEmail).toBe('requester@example.com')
    expect(subject).toContain('[Incomplete]')
    expect([...ccEmails].sort()).toEqual(
      ['po.checker@example.com', 'po.peer.one@example.com', 'po.peer.two@example.com', 'po.pic.assigned@example.com'].sort()
    )
    expect(ccEmails).not.toContain('account.main@example.com')
    expect(ccEmails).not.toContain('account.cc@example.com')
    expect(ccEmails).not.toContain('oversea.pic@example.com')
    expect(ccEmails).not.toContain('contact@supplier.example')
    expect(ccEmails).not.toContain('main@supplier.example')
  })
})
