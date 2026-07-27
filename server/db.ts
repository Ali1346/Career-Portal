import pg from 'pg'
import { config } from './config.ts'
import { roleAssessments } from './role-assessments.ts'

// PayPal amounts and application fees are decimal strings; keep NUMERIC as text, not float.
pg.types.setTypeParser(1700, (value) => value)

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
})

export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const result = await pool.query(text, params)
  return result.rows as T[]
}

export async function queryOne<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | undefined> {
  const rows = await query<T>(text, params)
  return rows[0]
}

export async function transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export const schema = `
  CREATE TABLE IF NOT EXISTS candidates (
    id TEXT PRIMARY KEY,
    full_name TEXT,
    email TEXT NOT NULL UNIQUE,
    phone TEXT,
    city TEXT,
    country TEXT,
    whatsapp TEXT,
    password_hash TEXT NOT NULL,
    email_verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS candidate_email_tokens (
    id TEXT PRIMARY KEY,
    candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    verification_code_hash TEXT,
    session_binding TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS candidate_sessions (
    id TEXT PRIMARY KEY,
    candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS candidate_password_reset_tokens (
    id TEXT PRIMARY KEY,
    candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    department TEXT NOT NULL,
    location TEXT NOT NULL,
    employment_type TEXT NOT NULL,
    description TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS applications (
    id TEXT PRIMARY KEY,
    reference TEXT NOT NULL UNIQUE,
    job_id TEXT NOT NULL REFERENCES jobs(id),
    candidate_id TEXT REFERENCES candidates(id),
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    nationality TEXT NOT NULL,
    country TEXT NOT NULL,
    city TEXT NOT NULL,
    identity_issuing_country TEXT NOT NULL,
    identity_document_type TEXT NOT NULL,
    identity_document_number_encrypted TEXT NOT NULL,
    highest_qualification TEXT NOT NULL,
    institution TEXT NOT NULL,
    years_experience INTEGER NOT NULL,
    whatsapp_primary TEXT,
    whatsapp_secondary TEXT,
    -- Soft reference to invigilators(id): applications is created before invigilators, so no FK by design.
    referred_by_invigilator_id TEXT,
    public_outcome_consent BOOLEAN NOT NULL DEFAULT FALSE,
    skills TEXT,
    custom_answers TEXT,
    slot_number INTEGER,
    resume_path TEXT,
    identity_document_path TEXT,
    identity_back_path TEXT,
    profile_picture_path TEXT,
    other_document_path TEXT,
    status TEXT NOT NULL DEFAULT 'payment_pending',
    rejection_reason TEXT,
    payment_status TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_applications_email ON applications(email);

  -- Stable position per (job, candidate). Survives reject -> reapply so the applicant keeps their index.
  CREATE TABLE IF NOT EXISTS application_slots (
    job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    candidate_key TEXT NOT NULL,
    slot_number INTEGER NOT NULL,
    PRIMARY KEY (job_id, candidate_key),
    UNIQUE (job_id, slot_number)
  );

  CREATE TABLE IF NOT EXISTS job_questions (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    field_type TEXT NOT NULL CHECK(field_type IN ('text','number','select','checkbox')),
    options TEXT,
    required BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_job_questions_job ON job_questions(job_id, sort_order);

  CREATE TABLE IF NOT EXISTS invigilators (
    id TEXT PRIMARY KEY,
    reference TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    country TEXT NOT NULL,
    city TEXT NOT NULL,
    qualification TEXT NOT NULL,
    experience TEXT NOT NULL,
    availability TEXT NOT NULL,
    payment_method TEXT,
    account_holder TEXT,
    account_number_encrypted TEXT,
    password_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'submitted',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS invigilator_sessions (
    id TEXT PRIMARY KEY,
    invigilator_id TEXT NOT NULL REFERENCES invigilators(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS invigilator_password_reset_tokens (
    id TEXT PRIMARY KEY,
    invigilator_id TEXT NOT NULL REFERENCES invigilators(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  -- Invigilator referral claims. application_reference is a raw string (no FK) on purpose: 'fake' status records claims against references that may not exist.
  CREATE TABLE IF NOT EXISTS referrals (
    id TEXT PRIMARY KEY,
    invigilator_id TEXT NOT NULL REFERENCES invigilators(id) ON DELETE CASCADE,
    application_reference TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'claimed' CHECK(status IN ('claimed','verified','fake','duplicate')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (invigilator_id, application_reference)
  );
  CREATE INDEX IF NOT EXISTS idx_referrals_application ON referrals(application_reference);

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id),
    provider TEXT NOT NULL,
    provider_order_id TEXT UNIQUE,
    provider_transaction_id TEXT UNIQUE,
    amount TEXT NOT NULL,
    currency TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS webhook_events (
    provider TEXT NOT NULL,
    event_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (provider, event_id)
  );

  CREATE TABLE IF NOT EXISTS assessments (
    id TEXT PRIMARY KEY,
    job_id TEXT UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL,
    passing_score INTEGER NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS assessment_questions (
    id TEXT PRIMARY KEY,
    assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    prompt TEXT NOT NULL,
    options TEXT NOT NULL,
    correct_index INTEGER NOT NULL,
    sort_order INTEGER NOT NULL,
    UNIQUE (assessment_id, sort_order)
  );

  CREATE TABLE IF NOT EXISTS assessment_attempts (
    id TEXT PRIMARY KEY,
    assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    answers TEXT NOT NULL,
    score INTEGER NOT NULL,
    total INTEGER NOT NULL,
    percentage INTEGER NOT NULL,
    passed BOOLEAN NOT NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (assessment_id, candidate_id)
  );
  CREATE INDEX IF NOT EXISTS idx_assessment_attempts_candidate_submitted
    ON assessment_attempts(candidate_id, submitted_at DESC);

  CREATE TABLE IF NOT EXISTS complaints (
    id TEXT PRIMARY KEY,
    reference TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    whatsapp TEXT,
    application_reference TEXT,
    category TEXT NOT NULL CHECK(category IN ('application','payment','online_test','account_access','invigilator_referral','website_problem','other')),
    preferred_reply TEXT NOT NULL CHECK(preferred_reply IN ('email','whatsapp','either')),
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_review','resolved','closed')),
    admin_response TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_complaints_status_created ON complaints(status, created_at DESC);

  CREATE TABLE IF NOT EXISTS admin_users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin','reviewer','payment_staff')),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    totp_secret_enc TEXT,
    totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    recovery_email TEXT,
    password_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS admin_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS admin_recovery_codes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_recovery_user ON admin_recovery_codes(user_id);

  CREATE TABLE IF NOT EXISTS admin_login_events (
    id BIGSERIAL PRIMARY KEY,
    user_id TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
    email_tried TEXT,
    ip TEXT,
    user_agent TEXT,
    outcome TEXT NOT NULL CHECK(outcome IN ('success','bad_password','bad_totp','locked')),
    is_new_device BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_login_events_user ON admin_login_events(user_id, outcome);

  CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_type TEXT NOT NULL,
    actor_id TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    metadata TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_by TEXT REFERENCES admin_users(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  -- Non-secret operational config only. Provider API keys / webhook secrets stay in env, never here.
  CREATE TABLE IF NOT EXISTS payment_config (
    provider TEXT PRIMARY KEY CHECK(provider IN ('stripe','paypal','binance_pay','payoneer')),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    mode TEXT NOT NULL DEFAULT 'merchant',
    account_ref_enc TEXT,
    updated_by TEXT REFERENCES admin_users(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS messaging_config (
    id TEXT PRIMARY KEY,
    channel TEXT NOT NULL CHECK(channel IN ('whatsapp','email')),
    purpose TEXT NOT NULL,
    value TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by TEXT REFERENCES admin_users(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    link_url TEXT,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    updated_by TEXT REFERENCES admin_users(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
`

export const seedJobs: Array<[string, string, string, string, string, string]> = [
  ['job-online-teaching', 'Online Teaching', 'Teaching', 'Remote', 'Flexible', 'Teach Quran Majeed, Mathematics, Chemistry, Physics, Biology, Accounting, Economics, Computer Science, or History online.'],
  ['job-data-entry', 'Data Entry', 'Administration', 'Remote', 'Flexible', 'Enter, organize, and review digital information accurately from home.'],
  ['job-call-chat-agent', 'Call and Chat Agent', 'Customer Support', 'Remote', 'Flexible', 'Support customers professionally through calls and online chat.'],
  ['job-translator', 'Translator', 'Language Services', 'Remote', 'Flexible', 'Translate written or spoken material clearly between supported languages.'],
  ['job-account-handling', 'Account Handling', 'Digital Services', 'Remote', 'Flexible', 'Help organize and manage approved business or social accounts.'],
  ['job-assignment-writing', 'Assignment Writing', 'Writing', 'Remote', 'Flexible', 'Prepare clear, original academic support material within assigned guidelines.'],
  ['job-virtual-assistant', 'Virtual Assistant', 'Administration', 'Remote', 'Flexible', 'Support scheduling, research, communication, and routine online tasks.'],
  ['job-cyber-security', 'Cyber Security', 'Technology', 'Remote', 'Flexible', 'Support secure systems, monitoring, documentation, and digital risk reviews.'],
  ['job-project-management', 'Project Management', 'Operations', 'Remote', 'Flexible', 'Coordinate project tasks, schedules, communication, and delivery tracking.'],
  ['job-software-development', 'Software Development', 'Technology', 'Remote', 'Flexible', 'Build, test, and maintain reliable software for approved projects.'],
]

export async function initDb() {
  await pool.query(schema)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `)
  await recordMigration('0001_baseline_schema', 'Baseline portal schema and compatibility backfills')
  // Backfill for databases created before candidate accounts existed.
  await pool.query('ALTER TABLE applications ADD COLUMN IF NOT EXISTS candidate_id TEXT REFERENCES candidates(id)')
  await pool.query('ALTER TABLE applications ADD COLUMN IF NOT EXISTS rejection_reason TEXT')
  for (const alter of [
    'ADD COLUMN IF NOT EXISTS full_name TEXT',
    'ADD COLUMN IF NOT EXISTS phone TEXT',
    'ADD COLUMN IF NOT EXISTS city TEXT',
    'ADD COLUMN IF NOT EXISTS country TEXT',
    'ADD COLUMN IF NOT EXISTS whatsapp TEXT',
    'ADD COLUMN IF NOT EXISTS referred_by_code TEXT',
  ]) await pool.query(`ALTER TABLE candidates ${alter}`)
  await pool.query('ALTER TABLE candidate_email_tokens ADD COLUMN IF NOT EXISTS verification_code_hash TEXT')
  // Backfill for admin 2FA (databases created before step 5).
  await pool.query('ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_secret_enc TEXT')
  await pool.query('ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE')
  await pool.query('ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS recovery_email TEXT')
  await pool.query('ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ NOT NULL DEFAULT now()')
  // Backfill for step 7 (extra form fields + position slots).
  for (const alter of [
    'ADD COLUMN IF NOT EXISTS whatsapp_primary TEXT',
    'ADD COLUMN IF NOT EXISTS whatsapp_secondary TEXT',
    'ADD COLUMN IF NOT EXISTS skills TEXT',
    'ADD COLUMN IF NOT EXISTS custom_answers TEXT',
    'ADD COLUMN IF NOT EXISTS slot_number INTEGER',
    'ADD COLUMN IF NOT EXISTS identity_back_path TEXT',
    'ADD COLUMN IF NOT EXISTS profile_picture_path TEXT',
    'ADD COLUMN IF NOT EXISTS other_document_path TEXT',
  ]) await pool.query(`ALTER TABLE applications ${alter}`)
  // Backfill for referrals + invigilator payment details.
  await pool.query('ALTER TABLE applications ADD COLUMN IF NOT EXISTS referred_by_invigilator_id TEXT')
  for (const alter of [
    'ADD COLUMN IF NOT EXISTS payment_method TEXT',
    'ADD COLUMN IF NOT EXISTS account_holder TEXT',
    'ADD COLUMN IF NOT EXISTS account_number_encrypted TEXT',
    'ADD COLUMN IF NOT EXISTS password_hash TEXT',
  ]) await pool.query(`ALTER TABLE invigilators ${alter}`)
  await pool.query('CREATE INDEX IF NOT EXISTS idx_applications_referred_by ON applications(referred_by_invigilator_id)')
  await pool.query(`DELETE FROM referrals newer USING referrals older
    WHERE newer.application_reference=older.application_reference
      AND (newer.created_at > older.created_at OR (newer.created_at=older.created_at AND newer.id > older.id))`)
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS uq_referrals_application_reference ON referrals(application_reference)')
  await recordMigration('0002_referrals_and_invigilator_payment', 'Referral claims, application referral link, invigilator payout details')
  await recordMigration('0003_invigilator_profiles', 'Authenticated invigilator profiles and referral dashboards')
  await recordMigration('0005_candidate_profiles_and_unique_referrals', 'Candidate profile fields and first-claim referral ownership')
  await pool.query('ALTER TABLE applications ADD COLUMN IF NOT EXISTS public_outcome_consent BOOLEAN NOT NULL DEFAULT FALSE')
  await pool.query('CREATE INDEX IF NOT EXISTS idx_applications_public_outcomes ON applications(updated_at DESC) WHERE status=\'accepted\' AND payment_status=\'paid\' AND public_outcome_consent=true')
  await pool.query('ALTER TABLE assessments ADD COLUMN IF NOT EXISTS job_id TEXT REFERENCES jobs(id) ON DELETE CASCADE')
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS uq_assessments_job_id ON assessments(job_id) WHERE job_id IS NOT NULL')
  await pool.query('CREATE INDEX IF NOT EXISTS idx_assessment_attempts_candidate_submitted ON assessment_attempts(candidate_id, submitted_at DESC)')
  await recordMigration('0007_public_results_and_complaints', 'Consent-only public outcomes and complaint tracking')
  await pool.query(`UPDATE jobs SET active=false WHERE id = ANY($1)`, [[
    'job-program-operations', 'job-digital-services', 'job-regional-partnerships',
  ]])
  for (const [id, title, department, location, employmentType, description] of seedJobs) {
    await pool.query(
      `INSERT INTO jobs (id,title,department,location,employment_type,description)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
      [id, title, department, location, employmentType, description],
    )
  }
  await pool.query(`UPDATE assessments SET active=false WHERE id='career-readiness' AND job_id IS NULL`)
  for (const assessment of roleAssessments) {
    await pool.query(`INSERT INTO assessments (id,job_id,title,description,duration_minutes,passing_score,active)
      VALUES ($1,$2,$3,$4,$5,$6,true)
      ON CONFLICT (id) DO UPDATE SET job_id=EXCLUDED.job_id,title=EXCLUDED.title,description=EXCLUDED.description,
        duration_minutes=EXCLUDED.duration_minutes,passing_score=EXCLUDED.passing_score,active=true`,
      [assessment.id, assessment.jobId, assessment.title, assessment.description, assessment.durationMinutes, assessment.passingScore])
    for (const [index, question] of assessment.questions.entries()) {
      await pool.query(`INSERT INTO assessment_questions (id,assessment_id,prompt,options,correct_index,sort_order)
        VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (id) DO UPDATE SET assessment_id=EXCLUDED.assessment_id,prompt=EXCLUDED.prompt,
          options=EXCLUDED.options,correct_index=EXCLUDED.correct_index,sort_order=EXCLUDED.sort_order`,
        [question.id, assessment.id, question.prompt, JSON.stringify(question.options), question.correctIndex, index + 1])
    }
    await pool.query('DELETE FROM assessment_questions WHERE assessment_id=$1 AND NOT (id = ANY($2::text[]))',
      [assessment.id, assessment.questions.map((question) => question.id)])
  }
  await recordMigration('0006_online_assessment', 'Server-scored Career Readiness Online Test')
  await recordMigration('0008_role_assessments', 'Twenty-question role assessment for every active job')
  const announcementSeeded = await queryOne('SELECT 1 FROM schema_migrations WHERE id=$1', ['0004_default_announcement'])
  if (!announcementSeeded) {
    await transaction(async (client) => {
      await client.query(`INSERT INTO announcements (id,title,body,enabled)
        VALUES ('announcement-welcome','Important announcements','Applications are open across our remote opportunity categories. Review the available roles and submit your application online.',true)
        ON CONFLICT (id) DO NOTHING`)
      await client.query('INSERT INTO schema_migrations (id,description) VALUES ($1,$2) ON CONFLICT (id) DO NOTHING',
        ['0004_default_announcement', 'Seed the first visible application announcement'])
    })
  }
  // Seed defaults for admin-editable settings (values become DB-driven from here on).
  await pool.query(`INSERT INTO app_settings (key,value) VALUES ('application_fee_usd',$1),('fee_currency','USD') ON CONFLICT (key) DO NOTHING`, [config.APPLICATION_FEE_USD])
  const providerSeed: Array<[string, boolean, string]> = [
    ['paypal', true, config.PAYPAL_ENV],
    ['stripe', false, 'merchant'],
    ['binance_pay', config.BINANCE_PAY_ENABLED, 'merchant'],
    ['payoneer', config.PAYONEER_ENABLED, 'merchant'],
  ]
  for (const [provider, enabled, mode] of providerSeed) {
    await pool.query(`INSERT INTO payment_config (provider,enabled,mode) VALUES ($1,$2,$3) ON CONFLICT (provider) DO NOTHING`, [provider, enabled, mode])
  }
}

async function recordMigration(id: string, description: string) {
  await pool.query(
    'INSERT INTO schema_migrations (id,description) VALUES ($1,$2) ON CONFLICT (id) DO NOTHING',
    [id, description],
  )
}
