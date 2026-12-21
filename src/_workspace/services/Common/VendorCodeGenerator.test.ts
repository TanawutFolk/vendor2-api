import { describe, expect, mock, test } from 'bun:test'

// DB access is mocked (MySQL = the request's vendor, Oracle = PRONES). Mocks + import happen inside each test so
// bun's global mock.module registry can't leak across files. Code samples come from the PRONES export of 2026-11-23.

type SetupOptions = {
  vendorRegion?: string
  companyName?: string
  pronesRows?: Record<string, unknown>[]
  pronesError?: Error
  localRows?: Record<string, unknown>[]
}

async function setup(options: SetupOptions = {}) {
  const searchOracle = mock(async () => {
    if (options.pronesError) throw options.pronesError
    return { rows: options.pronesRows ?? [] }
  })
  const search = mock(async (query: string) => {
    if (query.includes('t_trade_ms')) return options.localRows ?? []
    if (query.includes('v.VENDOR_REGION')) {
      return [{ VENDORS_ID: 55, COMPANY_NAME: options.companyName ?? 'W-TECH (THAILAND) CO.,LTD.', VENDOR_REGION: options.vendorRegion ?? 'Local' }]
    }
    return []
  })

  mock.module('@businessData/dbExecute', () => ({
    MySQLExecute: {
      search,
      executeList: mock(async () => []),
      executeGuardedList: mock(async () => []),
      execute: mock(async () => ({ insertId: 1 })),
      searchList: mock(async () => []),
    },
    OracleExecute: { searchOracle },
  }))

  const generator = await import('./VendorCodeGenerator')
  return { ...generator, search, searchOracle }
}

const code = (value: string, enteredAt: string) => ({ code: value, enteredAt })

describe('getVendorNameLetters', () => {
  test('keeps A-Z only and drops a dotted salutation', async () => {
    const { getVendorNameLetters } = await setup()

    expect(getVendorNameLetters('W-TECH (THAILAND) CO.,LTD.')).toBe('WTECHTHAILANDCOLTD')
    expect(getVendorNameLetters('WK ELECTRIC CO.,LTD.')).toBe('WKELECTRICCOLTD')
    expect(getVendorNameLetters('MR.WANCHAI  SIRIJINNO')).toBe('WANCHAISIRIJINNO')
    expect(getVendorNameLetters('MISS.PRANICHAYA CHINPETH')).toBe('PRANICHAYACHINPETH')
    expect(getVendorNameLetters('MS ELECTRIC CO.,LTD.')).toBe('MSELECTRICCOLTD')
    expect(getVendorNameLetters('Société Générale')).toBe('SOCIETEGENERALE')
    expect(getVendorNameLetters('บริษัท ทดสอบ จำกัด')).toBe('')
  })
})

describe('generateNextVendorCode', () => {
  test('continues the running number of the first letter, not of the 3 letters', async () => {
    const { generateNextVendorCode } = await setup()

    const result = generateNextVendorCode({
      prefix: '20030',
      companyName: 'W-TECH (THAILAND) CO.,LTD.',
      existingCodes: [code('20030WIN60', '2022-03-18'), code('20030WKE63', '2024-04-29'), code('20030WOR64', '2026-01-12')],
    })

    expect(result).toEqual({ VENDOR_CODE: '20030WTE65', LAST_VENDOR_CODE: '20030WOR64' })
  })

  test('starts at 01 when the letter has no code yet', async () => {
    const { generateNextVendorCode } = await setup()

    expect(generateNextVendorCode({ prefix: '20031', companyName: 'OPLINK (ZHUHAI) COMMUNICATION', existingCodes: [] })).toEqual({
      VENDOR_CODE: '20031OPL01',
      LAST_VENDOR_CODE: '',
    })
  })

  test('ignores codes of other letters and other prefixes', async () => {
    const { generateNextVendorCode } = await setup()

    const result = generateNextVendorCode({
      prefix: '20031',
      companyName: 'OPLINK (ZHUHAI) COMMUNICATION',
      existingCodes: [code('20031OPN22', '2023-11-09'), code('20030ORA29', '2024-07-24'), code('20031PHY09', '2026-04-01')],
    })

    expect(result.VENDOR_CODE).toBe('20031OPL23')
  })

  test('switches to 2 letters + 3 digits after 99 and keeps counting', async () => {
    const { generateNextVendorCode } = await setup()

    const result = generateNextVendorCode({
      prefix: '20030',
      companyName: 'MURATA ELECTRONICS',
      existingCodes: [code('20030MFE96', '2026-08-24'), code('20030MMT99', '2026-09-08')],
    })

    expect(result.VENDOR_CODE).toBe('20030MU100')
  })

  test('stays on 2 letters + 3 digits once Account has moved the letter there', async () => {
    const { generateNextVendorCode } = await setup()

    const result = generateNextVendorCode({
      prefix: '20030',
      companyName: 'TOGO CORPORATION CO., LTD.',
      existingCodes: [code('20030THA99', '2013-02-27'), code('20030TO219', '2026-10-01'), code('20030TO221', '2026-11-02')],
    })

    expect(result).toEqual({ VENDOR_CODE: '20030TO222', LAST_VENDOR_CODE: '20030TO221' })
  })

  test('follows the most recent format, so an old 3-digit typo does not move the letter to 3 digits', async () => {
    const { generateNextVendorCode } = await setup()

    const result = generateNextVendorCode({
      prefix: '20030',
      companyName: 'KANEMATSU (THAILAND) LTD.',
      existingCodes: [code('20030KO153', '2026-02-11T16:45:23'), code('20030KAN92', '2026-10-05'), code('20030KON93', '2026-10-19T16:53:47')],
    })

    expect(result.VENDOR_CODE).toBe('20030KAN94')
  })

  test('skips a number that another format already took', async () => {
    const { generateNextVendorCode } = await setup()

    const result = generateNextVendorCode({
      prefix: '20030',
      companyName: 'ALPHA TECH',
      existingCodes: [code('20030ABC41', '2026-01-01'), code('20030AX042', '2020-01-01')],
    })

    expect(result.VENDOR_CODE).toBe('20030ALP43')
  })

  test('rejects names without 3 English letters', async () => {
    const { generateNextVendorCode } = await setup()

    expect(() => generateNextVendorCode({ prefix: '20030', companyName: 'บริษัท ทดสอบ จำกัด', existingCodes: [] })).toThrow(
      'Company name needs at least 3 English letters',
    )
    expect(() => generateNextVendorCode({ prefix: '20030', companyName: '3M', existingCodes: [] })).toThrow('at least 3 English letters')
  })

  test('rejects when the 3-digit running numbers are used up', async () => {
    const { generateNextVendorCode } = await setup()

    expect(() =>
      generateNextVendorCode({ prefix: '20030', companyName: 'ZETA', existingCodes: [code('20030ZE999', '2026-01-01')] }),
    ).toThrow('Running numbers for 20030Z are used up')
  })
})

describe('getVendorNameKey', () => {
  test('ignores case, punctuation, a leading THE and trailing company-type words', async () => {
    const { getVendorNameKey } = await setup()

    expect(getVendorNameKey('W-TECH (THAILAND) CO.,LTD.')).toBe('WTECHTHAILAND')
    expect(getVendorNameKey('W-Tech (Thailand) Company Limited')).toBe('WTECHTHAILAND')
    expect(getVendorNameKey('THE SIAM CEMENT PUBLIC COMPANY LIMITED')).toBe('SIAMCEMENT')
    expect(getVendorNameKey('Folk_Test')).toBe('FOLKTEST')
    expect(getVendorNameKey('MR.WANCHAI  SIRIJINNO')).toBe('WANCHAISIRIJINNO')
    expect(getVendorNameKey('COMPANY LIMITED')).toBe('COMPANY')
    expect(getVendorNameKey('บริษัท ทดสอบ จำกัด')).toBe('')
  })
})

describe('findVendorCodeByName', () => {
  const row = (code: string, name: string, enteredAt: string, fullName?: string) => ({ code, name, fullName: fullName ?? name, enteredAt })

  test('takes the code whose PRONES name matches, not the newest code of the group', async () => {
    const { findVendorCodeByName } = await setup()

    const result = findVendorCodeByName({
      prefix: '20030',
      companyName: 'W-TECH (THAILAND) CO.,LTD.',
      pronesCodes: [
        row('20030WOR64', 'WORLD INFINITY CO., LTD.', '2026-01-12'),
        row('20030WTE65', 'W-TECH (THAILAND) COMPANY LIMITED', '2026-12-01'),
        row('20030WAN66', 'WANCHAI SIRIJINNO', '2026-12-10'),
      ],
    })

    expect(result).toEqual({ VENDOR_CODE: '20030WTE65', PRONES_VENDOR_NAME: 'W-TECH (THAILAND) COMPANY LIMITED', OTHER_CODES: [] })
  })

  test('matches on the full name when the short name is cut', async () => {
    const { findVendorCodeByName } = await setup()

    const result = findVendorCodeByName({
      prefix: '20031',
      companyName: 'OPLINK (ZHUHAI) COMMUNICATION',
      pronesCodes: [row('20031OPL23', 'OPLINK ZHUHAI', '2026-12-01', 'OPLINK (ZHUHAI) COMMUNICATION')],
    })

    expect(result?.VENDOR_CODE).toBe('20031OPL23')
  })

  test('prefers the same company type, then the most recently keyed code', async () => {
    const { findVendorCodeByName } = await setup()

    const pronesCodes = [row('20030ABC10', 'ABC INC.', '2026-12-05'), row('20030ABC11', 'ABC CO., LTD.', '2026-01-01'), row('20030ABC12', 'ABC CO.,LTD.', '2026-06-01')]

    expect(findVendorCodeByName({ prefix: '20030', companyName: 'ABC CO., LTD.', pronesCodes })).toEqual({
      VENDOR_CODE: '20030ABC12',
      PRONES_VENDOR_NAME: 'ABC CO.,LTD.',
      OTHER_CODES: ['20030ABC11', '20030ABC10'],
    })
    expect(findVendorCodeByName({ prefix: '20030', companyName: 'ABC', pronesCodes })?.VENDOR_CODE).toBe('20030ABC10')
  })

  test('matches a PRONES name cut at 30 characters, and a LTD., PART. suffix (real PRONES rows)', async () => {
    const { findVendorCodeByName } = await setup()

    const cut = (code: string, name: string) => row(code, name, '2020-01-01')
    expect(
      findVendorCodeByName({ prefix: '20030', companyName: 'INFOR SOFTWARE(THAILAND) LIMITED', pronesCodes: [cut('20030INF39', 'INFOR SOFTWARE(THAILAND) LIMIT')] })?.VENDOR_CODE,
    ).toBe('20030INF39')
    expect(
      findVendorCodeByName({ prefix: '20030', companyName: 'UNION AND OJI INTERPACK CO.,LTD', pronesCodes: [cut('20030UNI13', 'UNION AND OJI INTERPACK CO.,LT')] })?.VENDOR_CODE,
    ).toBe('20030UNI13')
    expect(
      findVendorCodeByName({ prefix: '20030', companyName: 'ROJANA EQUIPMENT 1994 LTD.,PART.', pronesCodes: [cut('20030ROJ01', 'ROJANA EQUIPMENT 1994')] })?.VENDOR_CODE,
    ).toBe('20030ROJ01')
  })

  test('does not treat a short PRONES name as the start of a longer one', async () => {
    const { findVendorCodeByName } = await setup()

    expect(findVendorCodeByName({ prefix: '20031', companyName: 'FOLK TESTING', pronesCodes: [row('20031FOL39', 'Folk_Test', '2026-12-17')] })).toBeNull()
  })

  test('returns null when no PRONES name matches or the code has the other prefix', async () => {
    const { findVendorCodeByName } = await setup()

    expect(findVendorCodeByName({ prefix: '20030', companyName: 'FOLK TEST', pronesCodes: [row('20030FAN40', 'FANUC', '2026-12-17')] })).toBeNull()
    expect(findVendorCodeByName({ prefix: '20030', companyName: 'FOLK TEST', pronesCodes: [row('20031FOL39', 'Folk_Test', '2026-12-17')] })).toBeNull()
  })
})

describe('findVendorCodeForRequest', () => {
  test('uses the vendor region prefix and returns the code PRONES has for this vendor', async () => {
    const { findVendorCodeForRequest, searchOracle } = await setup({
      vendorRegion: 'Oversea',
      companyName: 'OPLINK (ZHUHAI) COMMUNICATION',
      pronesRows: [
        { VENDOR_CODE: '20031OPN22', VENDOR_NAME: 'OPNEXT INC.', VENDOR_FULL_NAME: 'OPNEXT INC.', ENTERED_AT: new Date('2026-12-15T10:00:00') },
        { VENDOR_CODE: '20031OPL21', VENDOR_NAME: 'OPLINK (ZHUHAI) COMMUNICATION', VENDOR_FULL_NAME: 'OPLINK (ZHUHAI) COMMUNICATION', ENTERED_AT: new Date('2026-12-01T10:00:00') },
      ],
    })

    const result = await findVendorCodeForRequest({ REQUEST_REGISTER_VENDOR_ID: 101 })

    expect(result).toEqual({ VENDOR_CODE: '20031OPL21', PRONES_VENDOR_NAME: 'OPLINK (ZHUHAI) COMMUNICATION', OTHER_CODES: [] })
    const [sql, configDb, binds] = searchOracle.mock.calls[0] as unknown as [string, string, Record<string, string>]
    expect(sql).toContain('FFT.T_TRADE_MS')
    expect(configDb).toBe('PRONES')
    expect(binds).toEqual({ CODE_LIKE: '20031O%' })
  })

  test('says the vendor is not in PRONES yet, with the latest code and the next free code as hints', async () => {
    const { findVendorCodeForRequest } = await setup({
      vendorRegion: 'Oversea',
      companyName: 'OPLINK (ZHUHAI) COMMUNICATION',
      pronesRows: [{ VENDOR_CODE: '20031OPN22', VENDOR_NAME: 'OPNEXT INC.', ENTERED_AT: new Date('2023-11-09T10:00:00') }],
    })

    const error = await findVendorCodeForRequest({ REQUEST_REGISTER_VENDOR_ID: 101 }).catch((e: Error) => e)

    expect(error).toBeInstanceOf(Error)
    const message = (error as Error).message
    expect(message).toContain('OPLINK (ZHUHAI) COMMUNICATION was not found in PRONES under codes 20031O...')
    expect(message).toContain('Please create the vendor in PRONES first')
    expect(message).toContain('Latest code in this group: 20031OPN22 (OPNEXT INC.).')
    expect(message).toContain('Next free code by the code rule: 20031OPL23.')
  })

  test('reports PRONES as unavailable when the lookup fails', async () => {
    const { findVendorCodeForRequest } = await setup({ pronesError: new Error('NJS-116: password verifier type not supported') })

    await expect(findVendorCodeForRequest({ REQUEST_REGISTER_VENDOR_ID: 101 })).rejects.toThrow('Cannot verify Vendor Code with PRONES right now')
  })

  test('does not call PRONES when the name has no English letters', async () => {
    const { findVendorCodeForRequest, searchOracle } = await setup({ companyName: 'บริษัท ทดสอบ จำกัด' })

    await expect(findVendorCodeForRequest({ REQUEST_REGISTER_VENDOR_ID: 101 })).rejects.toThrow('at least 3 English letters')
    expect(searchOracle).not.toHaveBeenCalled()
  })

  test('rejects a missing request id', async () => {
    const { findVendorCodeForRequest } = await setup()

    await expect(findVendorCodeForRequest({ REQUEST_REGISTER_VENDOR_ID: 0 })).rejects.toThrow('Missing request_id')
  })
})

describe('findVendorCodeForRequest with PRONES_SOURCE=LOCAL', () => {
  const withLocalSource = async (run: () => Promise<void>) => {
    const previous = process.env.PRONES_SOURCE
    process.env.PRONES_SOURCE = 'LOCAL'
    try {
      await run()
    } finally {
      if (previous === undefined) delete process.env.PRONES_SOURCE
      else process.env.PRONES_SOURCE = previous
    }
  }

  test('reads the codes from the t_trade_ms test table instead of Oracle', async () => {
    await withLocalSource(async () => {
      const { findVendorCodeForRequest, search, searchOracle } = await setup({
        vendorRegion: 'Oversea',
        companyName: 'Folk Test',
        localRows: [
          { VENDOR_CODE: '20031FAN40', VENDOR_NAME: 'FANUC', VENDOR_FULL_NAME: 'FANUC', ENTERED_AT: new Date('2026-12-17T12:00:00') },
          { VENDOR_CODE: '20031FOL39', VENDOR_NAME: 'Folk_Test', VENDOR_FULL_NAME: 'Folk_Test', ENTERED_AT: new Date('2026-12-17T10:00:00') },
        ],
      })

      const result = await findVendorCodeForRequest({ REQUEST_REGISTER_VENDOR_ID: 101 })

      expect(result).toEqual({ VENDOR_CODE: '20031FOL39', PRONES_VENDOR_NAME: 'Folk_Test', OTHER_CODES: [] })
      expect(searchOracle).not.toHaveBeenCalled()
      const localSql = (search.mock.calls as unknown as [string][]).map(([sql]) => sql).find((sql) => sql.includes('t_trade_ms')) || ''
      expect(localSql).toContain("I_DL_CD LIKE '20031F%'")
    })
  })

  test('names the test table when the vendor is not there', async () => {
    await withLocalSource(async () => {
      const { findVendorCodeForRequest } = await setup({ vendorRegion: 'Oversea', companyName: 'Folk Test', localRows: [] })

      await expect(findVendorCodeForRequest({ REQUEST_REGISTER_VENDOR_ID: 101 })).rejects.toThrow(
        'Folk Test was not found in the PRONES test table (t_trade_ms) under codes 20031F...',
      )
    })
  })
})
