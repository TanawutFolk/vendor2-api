import { describe, expect, test } from 'bun:test'
import { findUnreachableWaitingSteps, type WorkflowEdge } from './WorkflowReachability'

// Task-to-task transitions of the published VENDOR_REGISTRATION workflow (terminal REJECT / COMPLETE
// transitions have no target task and are not loaded). Workflow step id = 296 + step order.
const STEP = {
  REQUEST_SUBMITTED: 297,
  PIC_REVIEW: 298,
  PO_PIC_IN_PROGRESS: 299,
  VENDOR_DISAGREED: 300,
  ISSUE_GPR_B: 301,
  ISSUE_GPR_C: 302,
  DOC_CHECK: 303,
  PO_MGR_APPROVAL: 304,
  PO_GM_APPROVAL: 305,
  MD_APPROVAL: 306,
  ACCOUNT_REGISTERED: 307,
}

const edge = (from: number, to: number, actionCode: string, conditionKey = ''): WorkflowEdge => ({ from, to, actionCode, conditionKey })

const vendorRegistrationEdges: WorkflowEdge[] = [
  edge(STEP.REQUEST_SUBMITTED, STEP.PIC_REVIEW, 'APPROVE'),
  edge(STEP.PIC_REVIEW, STEP.PO_PIC_IN_PROGRESS, 'APPROVE'),
  edge(STEP.PO_PIC_IN_PROGRESS, STEP.DOC_CHECK, 'APPROVE', 'GPR_ACCEPTED'),
  edge(STEP.PO_PIC_IN_PROGRESS, STEP.ISSUE_GPR_B, 'DISAGREE', 'GPR_B_REQUIRED'),
  edge(STEP.ISSUE_GPR_B, STEP.ISSUE_GPR_C, 'APPROVE'),
  edge(STEP.ISSUE_GPR_B, STEP.VENDOR_DISAGREED, 'DISAGREE'),
  edge(STEP.ISSUE_GPR_C, STEP.DOC_CHECK, 'APPROVE'),
  edge(STEP.ISSUE_GPR_C, STEP.VENDOR_DISAGREED, 'DISAGREE'),
  edge(STEP.ISSUE_GPR_C, STEP.PO_PIC_IN_PROGRESS, 'RECHECK', 'RECHECK_TO_PIC'),
  edge(STEP.DOC_CHECK, STEP.PO_MGR_APPROVAL, 'APPROVE'),
  edge(STEP.DOC_CHECK, STEP.PO_PIC_IN_PROGRESS, 'RECHECK', 'RECHECK_TO_PIC'),
  edge(STEP.PO_MGR_APPROVAL, STEP.PO_GM_APPROVAL, 'APPROVE'),
  edge(STEP.PO_MGR_APPROVAL, STEP.PO_PIC_IN_PROGRESS, 'RECHECK', 'RECHECK_TO_PIC'),
  edge(STEP.PO_GM_APPROVAL, STEP.MD_APPROVAL, 'APPROVE'),
  edge(STEP.MD_APPROVAL, STEP.ACCOUNT_REGISTERED, 'APPROVE'),
]

const PENDING = 1
const IN_PROGRESS = 2
const APPROVED = 3

// One task per step; step_id = step order. Tasks before `currentOrder` are approved, the current one is
// in progress, the rest are Waiting unless overridden.
const buildTasks = (currentOrder: number, overrides: Record<number, number> = {}) =>
  Array.from({ length: 11 }, (_, index) => {
    const order = index + 1
    const defaultStatus = order < currentOrder ? APPROVED : order === currentOrder ? IN_PROGRESS : PENDING
    return { step_id: order, workflow_step_id: 296 + order, step_order: order, approval_step_status_id: overrides[order] ?? defaultStatus }
  })

const run = (currentOrder: number, nextOrder: number, overrides: Record<number, number> = {}, edges = vendorRegistrationEdges) => {
  const tasks = buildTasks(currentOrder, overrides)
  const currentStep = tasks[currentOrder - 1]
  const nextStep = tasks[nextOrder - 1]
  const result = findUnreachableWaitingSteps(tasks, currentStep, nextStep, PENDING, edges)
  return result === null ? null : result.map((task) => task.step_id)
}

describe('findUnreachableWaitingSteps', () => {
  test('sending GPR B keeps Vendor Disagreed Waiting', () => {
    expect(run(3, 5)).toEqual([])
  })

  test('GPR accepted skips Vendor Disagreed and Issue GPR B / C', () => {
    expect(run(3, 7)).toEqual([4, 5, 6])
  })

  // In the GPR B path Vendor Disagreed (4) was left Waiting when GPR B was sent.
  test('GPR B to GPR C keeps Vendor Disagreed Waiting', () => {
    expect(run(5, 6, { 4: PENDING })).toEqual([])
  })

  test('GPR C approved skips Vendor Disagreed', () => {
    expect(run(6, 7, { 4: PENDING })).toEqual([4])
  })

  test('Vendor disagreeing at GPR B (a move back to an earlier task) skips nothing', () => {
    expect(run(5, 4, { 4: PENDING })).toEqual([])
  })

  test('later approvals skip only branch tasks left Waiting, never the tasks ahead', () => {
    expect(run(7, 8, { 4: PENDING, 5: PENDING, 6: PENDING })).toEqual([4, 5, 6])
    expect(run(8, 9)).toEqual([])
  })

  test('returns null without the workflow graph so the caller keeps its previous rule', () => {
    expect(run(3, 5, {}, [])).toBeNull()
  })
})
