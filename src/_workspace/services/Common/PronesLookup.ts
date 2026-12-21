import { MySQLExecute, OracleExecute } from '@businessData/dbExecute'
import { VendorCodeSQL } from '../../sql/common/VendorCodeSQL'

// Where the Vendor Code checks read PRONES vendor codes from (PRONES_SOURCE in the env file):
// - unset / ORACLE: the real PRONES (FFT.T_TRADE_MS on Oracle, read-only). Production always uses this.
// - LOCAL: the t_trade_ms copy in this app's own MySQL schema (same columns as FFT.T_TRADE_MS), for test environments
//   such as SIT, where testers need to add or remove codes to play "Account has keyed the vendor into PRONES".
export const isLocalPronesSource = () =>
  String(process.env.PRONES_SOURCE ?? '')
    .trim()
    .toUpperCase() === 'LOCAL'

export const describePronesSource = () => (isLocalPronesSource() ? 'LOCAL (t_trade_ms test table)' : 'ORACLE (PRONES)')

type PronesRow = Record<string, unknown>

// One PRONES row (VENDOR_CODE, VENDOR_NAME) for an exact Vendor Code, or null when it is not there.
export const findPronesVendorRowByCode = async (vendorCode: string): Promise<PronesRow | null> => {
  if (isLocalPronesSource()) {
    const rows = (await MySQLExecute.search(VendorCodeSQL.getLocalPronesVendorByCode({ VENDOR_CODE: vendorCode }))) as PronesRow[]
    return rows[0] || null
  }

  const result = await OracleExecute.searchOracle(VendorCodeSQL.getPronesVendorByCode(), 'PRONES', {
    VENDOR_CODE: vendorCode,
    VENDOR_CODE_LIKE: vendorCode + '%',
  })
  return ((result.rows || []) as PronesRow[])[0] || null
}

// Every PRONES code (VENDOR_CODE, ENTERED_AT) that starts with codeStart, e.g. '20030W'.
export const listPronesCodeRowsByStart = async (codeStart: string): Promise<PronesRow[]> => {
  if (isLocalPronesSource()) {
    return (await MySQLExecute.search(VendorCodeSQL.getLocalPronesCodesByStart({ CODE_LIKE: codeStart + '%' }))) as PronesRow[]
  }

  const result = await OracleExecute.searchOracle(VendorCodeSQL.getPronesCodesByStart(), 'PRONES', { CODE_LIKE: codeStart + '%' })
  return (result.rows || []) as PronesRow[]
}
