import { describe, expect, test } from 'bun:test'
import { prepareApprovalQueueSearchData } from './ApprovalQueueSearchData'
import { GprCApprovalSQL } from '../../sql/_approval-GPRC/GprCApprovalSQL'

// List filters for the Supplier List Admin view (no "own work only" filter).
const where = (dataItem: Record<string, unknown>) => {
  const item = { START: 0, LIMIT: 20, ...dataItem }
  prepareApprovalQueueSearchData(item)
  return String((item as any).SQLWHERE)
}

describe('approval list filters', () => {
  test('Request Register, normal user: only requests where they are PO PIC or approver', () => {
    const sql = where({ APPROVER_EMPCODE: 'S00823', ASSIGN_TO: 'S00823' })
    expect(sql).toContain("ras.APPROVER_EMPCODE = 'S00823'")
    expect(sql).toContain("rr.ASSIGN_TO = 'S00823'")
  })

  test('Request Register, admin: no actor filter at all', () => {
    const sql = where({ APPROVER_EMPCODE: 'S00823', ASSIGN_TO: 'S00823', IS_ADMIN_VIEW: true })
    expect(sql).not.toContain('APPROVER_EMPCODE')
    expect(sql).not.toContain('ASSIGN_TO')
  })

  test('approval page, admin: requests that reached the step, whoever the approver is', () => {
    const sql = where({ APPROVER_EMPCODE: 'S00823', QUEUE_WORKFLOW_STEP_TYPE_ID: 5, IS_ADMIN_VIEW: true })
    expect(sql).toContain('wsm.WORKFLOW_STEP_TYPE_ID = 5')
    expect(sql).not.toContain("ras.APPROVER_EMPCODE = 'S00823'")
  })

  test('approval page, normal user: unchanged', () => {
    const sql = where({ APPROVER_EMPCODE: 'S00823', QUEUE_WORKFLOW_STEP_TYPE_ID: 5 })
    expect(sql).toContain('wsm.WORKFLOW_STEP_TYPE_ID = 5')
    expect(sql).toContain("ras.APPROVER_EMPCODE = 'S00823'")
  })

  test('IS_ADMIN_VIEW must be the boolean true set by the service', () => {
    expect(where({ APPROVER_EMPCODE: 'S00823', ASSIGN_TO: 'S00823', IS_ADMIN_VIEW: 'true' })).toContain("rr.ASSIGN_TO = 'S00823'")
  })
})

describe('GPR C list', () => {
  test('normal user: own steps only', () => {
    const [, dataSql] = GprCApprovalSQL.getQueueByApproverPaginated({ APPROVER_EMPCODE: 'S00823' })
    expect(dataSql).toContain("WHERE t.APPROVER_EMPCODE = 'S00823'")
  })

  test('admin: own steps plus every step in progress', () => {
    const [countSql, dataSql] = GprCApprovalSQL.getQueueByApproverPaginated({ APPROVER_EMPCODE: 'S00823', IS_ADMIN_VIEW: true })
    // The in-progress id comes from the status master (a subquery), not a hard-coded number.
    for (const sql of [countSql, dataSql]) expect(sql).toContain("(t.APPROVER_EMPCODE = 'S00823' OR t.M_APPROVAL_STEP_STATUS_ID = (SELECT")
  })
})
