import { GprCApprovalModel } from '@src/_workspace/models/_approval-GPRC/GprCApprovalModel'
import { readSelectedUserGroup, SELECTED_USER_GROUP_HEADER } from '@src/_workspace/services/Common/SupplierAdmin'
import { ResponseI } from '@src/types/ResponseI'
import { Request, Response } from 'express'

export const GprCApprovalController = {
  gprCApproveStep: async (req: Request, res: Response) => {
    const dataItem = !req.body || Object.entries(req.body).length === 0 ? req.query : req.body

    try {
      const request_id = parseInt(dataItem.REQUEST_REGISTER_VENDOR_ID as string)
      if (!request_id || isNaN(request_id)) {
        res.status(400).json({
          Status: false,
          ResultOnDb: {},
          TotalCountOnDb: 0,
          MethodOnDb: 'Approve GPR C Step',
          Message: 'Invalid request_id',
        } as ResponseI)
        return
      }

      const result = await GprCApprovalModel.gprCApproveStep({
        REQUEST_REGISTER_VENDOR_ID: request_id,
        ACTION_BY: dataItem.ACTION_BY || dataItem.UPDATE_BY || '',
        REMARK: dataItem.REMARK || dataItem.ACTION_REMARK || '',
        UPDATE_BY: dataItem.UPDATE_BY || dataItem.ACTION_BY || 'SYSTEM',
      })
      res.status(200).json(result as ResponseI)
    } catch (error: any) {
      // console.error('Approve GPR C Step Error:', error)
      res.status(200).json({
        Status: false,
        ResultOnDb: {},
        TotalCountOnDb: 0,
        MethodOnDb: 'Approve GPR C Step',
        Message: error?.message || 'Failed to approve GPR C step',
      } as ResponseI)
    }
  },

  gprCRecheckStep: async (req: Request, res: Response) => {
    const dataItem = !req.body || Object.entries(req.body).length === 0 ? req.query : req.body

    try {
      const requestId = parseInt(dataItem.REQUEST_REGISTER_VENDOR_ID as string)
      if (!requestId || isNaN(requestId)) {
        res.status(200).json({
          Status: false,
          ResultOnDb: {},
          TotalCountOnDb: 0,
          MethodOnDb: 'Re-check GPR C Step',
          Message: 'Invalid request_id',
        } as ResponseI)
        return
      }

      const result = await GprCApprovalModel.gprCRecheckStep({
        REQUEST_REGISTER_VENDOR_ID: requestId,
        ACTION_BY: dataItem.ACTION_BY || dataItem.UPDATE_BY || '',
        REMARK: dataItem.REMARK || dataItem.ACTION_REMARK || '',
        UPDATE_BY: dataItem.UPDATE_BY || dataItem.ACTION_BY || 'SYSTEM',
      })
      res.status(200).json(result as ResponseI)
    } catch (error: any) {
      res.status(200).json({
        Status: false,
        ResultOnDb: {},
        TotalCountOnDb: 0,
        MethodOnDb: 'Re-check GPR C Step',
        Message: error?.message || 'Failed to re-check GPR C step',
      } as ResponseI)
    }
  },

  gprCRejectStep: async (req: Request, res: Response) => {
    const dataItem = !req.body || Object.entries(req.body).length === 0 ? req.query : req.body

    try {
      const request_id = parseInt(dataItem.REQUEST_REGISTER_VENDOR_ID as string)
      if (!request_id || isNaN(request_id)) {
        res.status(400).json({
          Status: false,
          ResultOnDb: {},
          TotalCountOnDb: 0,
          MethodOnDb: 'Reject GPR C Step',
          Message: 'Invalid request_id',
        } as ResponseI)
        return
      }

      const result = await GprCApprovalModel.gprCRejectStep({
        REQUEST_REGISTER_VENDOR_ID: request_id,
        ACTION_BY: dataItem.ACTION_BY || dataItem.UPDATE_BY || '',
        REMARK: dataItem.REMARK || dataItem.ACTION_REMARK || '',
        UPDATE_BY: dataItem.UPDATE_BY || dataItem.ACTION_BY || 'SYSTEM',
      })
      res.status(200).json(result as ResponseI)
    } catch (error: any) {
      // console.error('Reject GPR C Step Error:', error)
      res.status(200).json({
        Status: false,
        ResultOnDb: {},
        TotalCountOnDb: 0,
        MethodOnDb: 'Reject GPR C Step',
        Message: error?.message || 'Failed to reject GPR C step',
      } as ResponseI)
    }
  },

  gprCActionRequired: async (req: Request, res: Response) => {
    const dataItem = !req.body || Object.entries(req.body).length === 0 ? req.query : req.body

    try {
      const request_id = parseInt(dataItem.REQUEST_REGISTER_VENDOR_ID as string)
      if (!request_id || isNaN(request_id)) {
        res.status(400).json({
          Status: false,
          ResultOnDb: {},
          TotalCountOnDb: 0,
          MethodOnDb: 'GPR C Action Required',
          Message: 'Invalid request_id',
        } as ResponseI)
        return
      }

      const result = await GprCApprovalModel.gprCActionRequired({
        REQUEST_REGISTER_VENDOR_ID: request_id,
        ACTION_BY: dataItem.ACTION_BY || dataItem.UPDATE_BY || '',
        // PIC name/email are resolved on the server from the employee code.
        PIC_EMPCODE: dataItem.PIC_EMPCODE || '',
        REQUIRED_DETAIL: dataItem.REQUIRED_DETAIL || dataItem.REMARK || '',
        UPDATE_BY: dataItem.UPDATE_BY || dataItem.ACTION_BY || 'SYSTEM',
      })
      res.status(200).json(result as ResponseI)
    } catch (error: any) {
      // console.error('GPR C Action Required Error:', error)
      res.status(200).json({
        Status: false,
        ResultOnDb: {},
        TotalCountOnDb: 0,
        MethodOnDb: 'GPR C Action Required',
        Message: error?.message || 'Failed to send GPR C Action Required',
      } as ResponseI)
    }
  },

  gprCQueue: async (req: Request, res: Response) => {
    const dataItem = !req.body || Object.entries(req.body).length === 0 ? req.query : req.body

    try {
      const approver_empcode = String(dataItem.APPROVER_EMPCODE || dataItem.APPROVER_EMPCODE || '').trim()
      if (!approver_empcode) {
        res.status(400).json({
          Status: false,
          ResultOnDb: [],
          TotalCountOnDb: 0,
          MethodOnDb: 'Get GPR C Queue',
          Message: 'Missing approver_empcode',
        } as ResponseI)
        return
      }

      const result = await GprCApprovalModel.gprCQueue({
        ...dataItem,
        APPROVER_EMPCODE: approver_empcode,
        SELECTED_USER_GROUP: readSelectedUserGroup(req.headers[SELECTED_USER_GROUP_HEADER]),
      })
      res.status(200).json(result as ResponseI)
    } catch (error: any) {
      // console.error('Get GPR C Queue Error:', error)
      res.status(200).json({
        Status: false,
        ResultOnDb: [],
        TotalCountOnDb: 0,
        MethodOnDb: 'Get GPR C Queue',
        Message: error?.message || 'Failed to get GPR C queue',
      } as ResponseI)
    }
  },
}
