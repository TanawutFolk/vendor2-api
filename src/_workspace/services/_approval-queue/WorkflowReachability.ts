import { MySQLExecute } from '@businessData/dbExecute'
import { RowDataPacket } from 'mysql2'
import { ApprovalQueueSQL } from '../../sql/_approval-queue/ApprovalQueueSQL'

export interface WorkflowEdge {
  from: number
  to: number
  actionCode: string
  conditionKey: string
}

interface WorkflowTask {
  step_id: number
  workflow_step_id?: number
  step_order: number
  approval_step_status_id: number
}

export const loadWorkflowEdges = async (requestId: number): Promise<WorkflowEdge[]> => {
  const sql = await ApprovalQueueSQL.getWorkflowTransitionEdges({ REQUEST_REGISTER_VENDOR_ID: requestId })
  const rows = ((await MySQLExecute.search(sql)) || []) as RowDataPacket[]
  return rows
    .map((row) => ({
      from: Number(row.FROM_WORKFLOW_STEP_MASTER_ID || 0),
      to: Number(row.TO_WORKFLOW_STEP_MASTER_ID || 0),
      actionCode: String(row.ACTION_CODE || '').trim().toUpperCase(),
      conditionKey: String(row.CONDITION_KEY || '').trim().toUpperCase(),
    }))
    .filter((edge) => edge.from > 0 && edge.to > 0)
}

// A Re-check sends the request back to PO PIC and resets the later tasks to Waiting itself, so it is
// not followed here. Following it would make every task reachable from Document Check onwards.
const isRecheckEdge = (edge: WorkflowEdge) => edge.actionCode === 'RECHECK' || edge.conditionKey === 'RECHECK_TO_PIC'

/**
 * Waiting tasks that can no longer run once the request moves forward from currentStep to nextStep,
 * following the configured transitions from nextStep. Vendor Disagreed sits between PO PIC In Progress
 * and Issue GPR B but stays reachable from Issue GPR B / C, so it stays Waiting until GPR C is approved.
 *
 * Returns [] for a move back to an earlier task, and null when the workflow graph is unavailable so the
 * caller can keep its previous behaviour.
 */
export const findUnreachableWaitingSteps = <T extends WorkflowTask>(
  steps: T[],
  currentStep: WorkflowTask,
  nextStep: WorkflowTask,
  pendingStatusId: number,
  edges: WorkflowEdge[]
): T[] | null => {
  if (nextStep.step_order <= currentStep.step_order) return []

  const startId = Number(nextStep.workflow_step_id || 0)
  if (!startId || !edges.length) return null

  const reachable = new Set<number>([startId])
  const queue = [startId]
  while (queue.length) {
    const from = queue.shift() as number
    for (const edge of edges) {
      if (edge.from !== from || isRecheckEdge(edge) || reachable.has(edge.to)) continue
      reachable.add(edge.to)
      queue.push(edge.to)
    }
  }

  return steps.filter((step) => {
    const workflowStepId = Number(step.workflow_step_id || 0)
    return (
      step.approval_step_status_id === pendingStatusId &&
      step.step_id !== currentStep.step_id &&
      step.step_id !== nextStep.step_id &&
      workflowStepId > 0 &&
      !reachable.has(workflowStepId)
    )
  })
}
