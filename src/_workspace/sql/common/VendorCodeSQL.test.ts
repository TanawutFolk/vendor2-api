import { describe, expect, test } from 'bun:test'
import { VendorCodeSQL } from './VendorCodeSQL'

describe('VendorCodeSQL', () => {
  test('lists PRONES codes by prefix + first letter through a bind, with the system entry time', () => {
    const sql = VendorCodeSQL.getPronesCodesByStart()

    expect(sql).toContain('FFT.T_TRADE_MS')
    expect(sql).toContain('I_DL_CD LIKE :CODE_LIKE')
    expect(sql).toContain('I_ENTRY_DATE_TIME AS ENTERED_AT')
    expect(sql).toContain('RTRIM(I_DL_ARG_DESC) AS VENDOR_NAME')
    expect(sql).toContain('RTRIM(I_DL_DESC) AS VENDOR_FULL_NAME')
  })

  test('loads the vendor linked to the request', () => {
    const sql = VendorCodeSQL.getRequestVendor({ REQUEST_REGISTER_VENDOR_ID: 101 })

    expect(sql).toContain('rr.REQUEST_REGISTER_VENDOR_ID = 101')
    expect(sql).toContain('v.VENDOR_REGION')
    expect(sql).toContain('v.COMPANY_NAME')
  })

  test('finds the code on other vendors and other in-progress requests only', () => {
    const sql = VendorCodeSQL.getVendorCodeUsage({
      VENDOR_CODE: '20031A0012',
      VENDORS_ID: 55,
      REQUEST_REGISTER_VENDOR_ID: 101,
    })

    expect(sql).toContain("TRIM(v.FFT_VENDOR_CODE) = '20031A0012'")
    expect(sql).toContain("TRIM(rvs.PROPOSED_VENDOR_CODE) = '20031A0012'")
    expect(sql).toContain('v.VENDORS_ID <> 55')
    expect(sql).toContain('rr.VENDORS_ID <> 55')
    expect(sql).toContain('rvs.REQUEST_REGISTER_VENDOR_ID <> 101')
    expect(sql).toContain("request_state_master.STATE_CODE = 'IN_PROGRESS'")
    expect(sql).not.toContain('dataItem.')
  })

  test('escapes quotes and backslashes in the vendor code', () => {
    const sql = VendorCodeSQL.getVendorCodeUsage({ VENDOR_CODE: "20030\\' OR '1'='1", VENDORS_ID: 1, REQUEST_REGISTER_VENDOR_ID: 1 })

    expect(sql).toContain("'20030\\\\'' OR ''1''=''1'")
  })

  test('looks up PRONES by exact code through bind variables', () => {
    const sql = VendorCodeSQL.getPronesVendorByCode()

    expect(sql).toContain('FFT.T_TRADE_MS')
    expect(sql).toContain('I_DL_CD LIKE :VENDOR_CODE_LIKE')
    expect(sql).toContain('RTRIM(I_DL_CD) = :VENDOR_CODE')
    expect(sql).not.toContain("'20030%'")
  })

  test('looks up the PRONES test table (t_trade_ms) by exact code, escaped', () => {
    const sql = VendorCodeSQL.getLocalPronesVendorByCode({ VENDOR_CODE: '20031TST01' })
    const injected = VendorCodeSQL.getLocalPronesVendorByCode({ VENDOR_CODE: "20030' OR '1'='1" })

    expect(sql).toMatch(/FROM\s+t_trade_ms\s/)
    expect(sql).toContain("RTRIM(I_DL_CD) = '20031TST01'")
    expect(sql).toContain('AS VENDOR_NAME')
    expect(sql).not.toContain('FFT.T_TRADE_MS')
    expect(sql).not.toContain('dataItem.')
    expect(injected).toContain("RTRIM(I_DL_CD) = '20030'' OR ''1''=''1'")
  })

  test('lists PRONES test table codes by prefix + first letter, with the entry time', () => {
    const sql = VendorCodeSQL.getLocalPronesCodesByStart({ CODE_LIKE: '20030W%' })

    expect(sql).toContain("I_DL_CD LIKE '20030W%'")
    expect(sql).toContain('I_ENTRY_DATE_TIME AS ENTERED_AT')
    expect(sql).toContain('RTRIM(I_DL_ARG_DESC) AS VENDOR_NAME')
    expect(sql).toContain('RTRIM(I_DL_DESC) AS VENDOR_FULL_NAME')
    expect(sql).toContain('t_trade_ms')
    expect(sql).not.toContain('dataItem.')
  })
})
