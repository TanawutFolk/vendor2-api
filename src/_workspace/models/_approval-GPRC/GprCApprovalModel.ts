import { GprCApprovalService } from '../../services/_approval-GPRC/GprCApprovalService'

export const GprCApprovalModel = {
  gprCApproveStep: async (dataItem: any) => GprCApprovalService.approveStep(dataItem),
  gprCRecheckStep: async (dataItem: any) => GprCApprovalService.recheckStep(dataItem),
  gprCRejectStep: async (dataItem: any) => GprCApprovalService.rejectStep(dataItem),
  gprCActionRequired: async (dataItem: any) => GprCApprovalService.actionRequired(dataItem),
  gprCQueue: async (dataItem: any) => GprCApprovalService.getQueue(dataItem),
}
