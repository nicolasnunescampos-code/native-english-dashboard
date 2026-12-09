-- Add contract signature tracking fields to students table
ALTER TABLE students 
ADD COLUMN IF NOT EXISTS rules_signed_name TEXT,
ADD COLUMN IF NOT EXISTS rules_agreed_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS contract_pdf_url TEXT;

COMMENT ON COLUMN students.rules_signed_name IS 'Full legal name typed by student when agreeing to terms and signing contract';
COMMENT ON COLUMN students.rules_agreed_at IS 'Timestamp of when student accepted terms and signed contract';
COMMENT ON COLUMN students.contract_pdf_url IS 'URL of generated PDF copy if uploaded to storage';
