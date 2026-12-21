-- GPR C Action Required: identify the assigned PIC by employee code (like every other queue),
-- instead of matching the login email against the PIC email.
-- Additive only: the existing PIC_NAME / PIC_EMAIL columns are kept as the snapshot used for email.
-- Run this script while connected to the target Vendor database. Safe to run more than once.

SET @pic_empcode_column_exists = (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'request_vendor_gpr_c_action_required'
      AND COLUMN_NAME = 'PIC_EMPCODE'
);

SET @add_pic_empcode_sql = IF(
    @pic_empcode_column_exists = 0,
    'ALTER TABLE request_vendor_gpr_c_action_required ADD COLUMN PIC_EMPCODE VARCHAR(50) NULL AFTER STAGE_NAME',
    'SELECT 1'
);

PREPARE add_pic_empcode_statement FROM @add_pic_empcode_sql;
EXECUTE add_pic_empcode_statement;
DEALLOCATE PREPARE add_pic_empcode_statement;

SET @pic_empcode_index_exists = (
    SELECT COUNT(*)
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'request_vendor_gpr_c_action_required'
      AND INDEX_NAME = 'IDX_GPR_C_AR_PIC_EMPCODE'
);

SET @add_pic_empcode_index_sql = IF(
    @pic_empcode_index_exists = 0,
    'ALTER TABLE request_vendor_gpr_c_action_required ADD INDEX IDX_GPR_C_AR_PIC_EMPCODE (PIC_EMPCODE)',
    'SELECT 1'
);

PREPARE add_pic_empcode_index_statement FROM @add_pic_empcode_index_sql;
EXECUTE add_pic_empcode_index_statement;
DEALLOCATE PREPARE add_pic_empcode_index_statement;

-- Rows created before this migration have no PIC_EMPCODE and will not appear in any PIC queue.
-- Fill them in by hand from the person directory (EMPCODE of PIC_NAME / PIC_EMAIL) before go-live.
SELECT
    REQUEST_VENDOR_GPR_C_ACTION_REQUIRED_ID,
    PIC_NAME,
    PIC_EMAIL,
    PIC_EMPCODE,
    M_ACTION_RESULT_STATUS_ID
FROM request_vendor_gpr_c_action_required
WHERE INUSE = 1
  AND (PIC_EMPCODE IS NULL OR PIC_EMPCODE = '');
