import { Router } from 'express'
import { GprCApprovalController } from '@src/_workspace/controllers/_approval-GPRC/GprCApprovalController'

const gprCApprovalRoutes = Router()

gprCApprovalRoutes.post('/approveGprCStep', GprCApprovalController.gprCApproveStep)
gprCApprovalRoutes.post('/recheckGprCStep', GprCApprovalController.gprCRecheckStep)
gprCApprovalRoutes.post('/rejectGprCStep', GprCApprovalController.gprCRejectStep)
gprCApprovalRoutes.post('/getGprCActionRequired', GprCApprovalController.gprCActionRequired)
gprCApprovalRoutes.post('/getGprCQueue', GprCApprovalController.gprCQueue)

// Compatibility aliases used by the current frontend.
gprCApprovalRoutes.post('/gpr-c/approve-step', GprCApprovalController.gprCApproveStep)
gprCApprovalRoutes.post('/gpr-c/recheck-step', GprCApprovalController.gprCRecheckStep)
gprCApprovalRoutes.post('/gpr-c/reject-step', GprCApprovalController.gprCRejectStep)
gprCApprovalRoutes.post('/gpr-c/action-required', GprCApprovalController.gprCActionRequired)
gprCApprovalRoutes.post('/gpr-c/queue', GprCApprovalController.gprCQueue)

export default gprCApprovalRoutes
