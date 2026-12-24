import type { PoolConnection } from 'mysql2/promise';
import { v4 as uuidv4 } from 'uuid';
import { pool, withTransaction } from '../db';
import { toSqlDateTime } from './sqlDate';
import type { ScoreOutput, Pathway, ScreeningFormData, TargetedModule } from 'kmch-screening-engine';

export interface FlagRecord {
  flagId: string;
  flagCode: string;
  flagGroup: string;
  foundTh: string;
  recommendedActionTh: string;
  routedTo: string | null;
  createdAt: string;
}

export interface ScreeningRecord {
  screeningId: string;
  lineUserId: string;
  submittedAt: string;
  formVersion: string;
  ruleVersion: string;
  pathway: Pathway;
  targetedModule: TargetedModule | null;
  answers: ScreeningFormData;
  carePlan: ScoreOutput['carePlan'];
  flags: FlagRecord[];
  recommendedPackageCodes: string[];
}

export interface ScreeningDraft {
  pathway: Pathway;
  targetedModule: TargetedModule | null;
  answers: ScreeningFormData;
  currentStepIndex: number;
  updatedAt: string;
}

export interface SubmitScreeningInput {
  formVersion: string;
  pathway: Pathway;
  targetedModule: TargetedModule | null;
  personType: ScreeningFormData['personType'];
  arrivalRoute: 'self' | 'employer' | null;
  employerName: string | null;
  answers: ScreeningFormData;
  lineUserId: string;
  consentGivenAt: string;
}

/** Looks up flag_routes (hospital-editable table), defaulting to null (not yet set). */
async function routesFor(flagCodes: string[]): Promise<Record<string, string | null>> {
  if (flagCodes.length === 0) return {};
  const [rows] = await pool.query<any[]>(
    `SELECT flag_code, routed_to FROM flag_routes WHERE flag_code IN (${flagCodes.map(() => '?').join(',')})`,
    flagCodes,
  );
  const out: Record<string, string | null> = {};
  for (const code of flagCodes) out[code] = null;
  for (const row of rows as any[]) out[row.flag_code] = row.routed_to;
  return out;
}

export async function insertScreening(
  input: SubmitScreeningInput,
  scored: ScoreOutput,
  submittedAt: string,
): Promise<ScreeningRecord> {
  const screeningId = uuidv4();
  const routes = await routesFor(scored.flags.map((f) => f.flagCode));
  const flags: FlagRecord[] = scored.flags.map((f) => ({
    flagId: uuidv4(),
    flagCode: f.flagCode,
    flagGroup: f.flagGroup,
    foundTh: f.foundTh,
    recommendedActionTh: f.recommendedActionTh,
    routedTo: routes[f.flagCode] ?? null,
    createdAt: submittedAt,
  }));

  await withTransaction(async (conn: PoolConnection) => {
    await conn.execute(
      `INSERT INTO screenings
         (screening_id, line_user_id, submitted_at, form_version, rule_version, pathway, targeted_module,
          age_years, sex, person_type, arrival_route, employer_name, postal_code,
          plan_time_window, has_red_flag, answers_json, care_plan_json, consent_given_at)
       VALUES (?,?,?,?,?,?,?, ?,?,?,?,?,?, ?,?,?,?,?)`,
      [
        screeningId,
        input.lineUserId,
        toSqlDateTime(submittedAt),
        input.formVersion,
        scored.ruleVersion,
        input.pathway,
        input.targetedModule,
        input.answers.ageYears,
        input.answers.sex,
        input.personType,
        input.arrivalRoute,
        input.employerName,
        input.answers.postalCode || null,
        scored.carePlan.planTimeWindow,
        scored.carePlan.hasRedFlag ? 1 : 0,
        JSON.stringify(input.answers),
        JSON.stringify(scored.carePlan),
        toSqlDateTime(input.consentGivenAt),
      ],
    );

    for (const d of scored.domainResults) {
      await conn.execute(
        `INSERT INTO screening_domain_results (screening_id, domain, label_th, tone) VALUES (?,?,?,?)`,
        [screeningId, d.domain, d.labelTh, d.tone],
      );
    }
    for (const code of scored.recommendedPackageCodes) {
      await conn.execute(`INSERT INTO screening_packages (screening_id, package_code) VALUES (?,?)`, [screeningId, code]);
    }
    for (const f of flags) {
      await conn.execute(
        `INSERT INTO screening_flags
           (flag_id, screening_id, flag_code, flag_group, found_th, recommended_action_th, routed_to, rule_version, created_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [f.flagId, screeningId, f.flagCode, f.flagGroup, f.foundTh, f.recommendedActionTh, f.routedTo, scored.ruleVersion, toSqlDateTime(f.createdAt)],
      );
    }
    await conn.execute(`DELETE FROM screening_drafts WHERE line_user_id = ?`, [input.lineUserId]);
  });

  return {
    screeningId,
    lineUserId: input.lineUserId,
    submittedAt,
    formVersion: input.formVersion,
    ruleVersion: scored.ruleVersion,
    pathway: input.pathway,
    targetedModule: input.targetedModule,
    answers: input.answers,
    carePlan: scored.carePlan,
    flags,
    recommendedPackageCodes: scored.recommendedPackageCodes,
  };
}

function rowToRecord(row: any, flags: FlagRecord[]): ScreeningRecord {
  return {
    screeningId: row.screening_id,
    lineUserId: row.line_user_id,
    submittedAt: new Date(row.submitted_at).toISOString(),
    formVersion: row.form_version,
    ruleVersion: row.rule_version,
    pathway: row.pathway,
    targetedModule: row.targeted_module,
    answers: typeof row.answers_json === 'string' ? JSON.parse(row.answers_json) : row.answers_json,
    carePlan: typeof row.care_plan_json === 'string' ? JSON.parse(row.care_plan_json) : row.care_plan_json,
    flags,
    recommendedPackageCodes: [],
  };
}

async function flagsFor(screeningIds: string[]): Promise<Record<string, FlagRecord[]>> {
  if (screeningIds.length === 0) return {};
  const [rows] = await pool.query<any[]>(
    `SELECT * FROM screening_flags WHERE screening_id IN (${screeningIds.map(() => '?').join(',')}) ORDER BY created_at`,
    screeningIds,
  );
  const out: Record<string, FlagRecord[]> = {};
  for (const r of rows as any[]) {
    (out[r.screening_id] ??= []).push({
      flagId: r.flag_id,
      flagCode: r.flag_code,
      flagGroup: r.flag_group,
      foundTh: r.found_th,
      recommendedActionTh: r.recommended_action_th,
      routedTo: r.routed_to,
      createdAt: new Date(r.created_at).toISOString(),
    });
  }
  return out;
}

async function packagesFor(screeningIds: string[]): Promise<Record<string, string[]>> {
  if (screeningIds.length === 0) return {};
  const [rows] = await pool.query<any[]>(
    `SELECT screening_id, package_code FROM screening_packages WHERE screening_id IN (${screeningIds.map(() => '?').join(',')})`,
    screeningIds,
  );
  const out: Record<string, string[]> = {};
  for (const r of rows as any[]) (out[r.screening_id] ??= []).push(r.package_code);
  return out;
}

export const SCREENING_LIST_DEFAULT_LIMIT = 50;
/** Hard ceiling regardless of what a caller asks for - a single SELECT * with no bound
 * here is what let one user's history page take the whole API down under load (see
 * docs/HANDOFF.md). */
export const SCREENING_LIST_MAX_LIMIT = 100;

export async function listScreeningsForUser(
  lineUserId: string,
  { limit = SCREENING_LIST_DEFAULT_LIMIT, offset = 0 }: { limit?: number; offset?: number } = {},
): Promise<ScreeningRecord[]> {
  const boundedLimit = Math.min(Math.max(1, limit), SCREENING_LIST_MAX_LIMIT);
  const boundedOffset = Math.max(0, offset);
  const [rows] = await pool.query<any[]>(
    `SELECT * FROM screenings WHERE line_user_id = ? ORDER BY submitted_at DESC LIMIT ? OFFSET ?`,
    [lineUserId, boundedLimit, boundedOffset],
  );
  const ids = (rows as any[]).map((r) => r.screening_id);
  const [flags, packages] = await Promise.all([flagsFor(ids), packagesFor(ids)]);
  return (rows as any[]).map((r) => ({ ...rowToRecord(r, flags[r.screening_id] ?? []), recommendedPackageCodes: packages[r.screening_id] ?? [] }));
}

export async function getScreeningForUser(screeningId: string, lineUserId: string): Promise<ScreeningRecord | null> {
  const [rows] = await pool.query<any[]>(`SELECT * FROM screenings WHERE screening_id = ? AND line_user_id = ?`, [
    screeningId,
    lineUserId,
  ]);
  const row = (rows as any[])[0];
  if (!row) return null;
  const [flags, packages] = await Promise.all([flagsFor([screeningId]), packagesFor([screeningId])]);
  return { ...rowToRecord(row, flags[screeningId] ?? []), recommendedPackageCodes: packages[screeningId] ?? [] };
}

export async function getScreeningByIdAnyUser(screeningId: string): Promise<{ lineUserId: string } | null> {
  const [rows] = await pool.query<any[]>(`SELECT line_user_id FROM screenings WHERE screening_id = ?`, [screeningId]);
  const row = (rows as any[])[0];
  return row ? { lineUserId: row.line_user_id } : null;
}

export async function getDraft(lineUserId: string): Promise<ScreeningDraft | null> {
  const [rows] = await pool.query<any[]>(`SELECT * FROM screening_drafts WHERE line_user_id = ?`, [lineUserId]);
  const row = (rows as any[])[0];
  if (!row) return null;
  return {
    pathway: row.pathway,
    targetedModule: row.targeted_module,
    answers: typeof row.answers_json === 'string' ? JSON.parse(row.answers_json) : row.answers_json,
    currentStepIndex: row.current_step_index,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function putDraft(lineUserId: string, draft: ScreeningDraft): Promise<void> {
  await pool.execute(
    `INSERT INTO screening_drafts (line_user_id, pathway, targeted_module, current_step_index, answers_json, updated_at)
     VALUES (?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE pathway=VALUES(pathway), targeted_module=VALUES(targeted_module),
       current_step_index=VALUES(current_step_index), answers_json=VALUES(answers_json), updated_at=VALUES(updated_at)`,
    [lineUserId, draft.pathway, draft.targetedModule, draft.currentStepIndex, JSON.stringify(draft.answers), toSqlDateTime(new Date().toISOString())],
  );
}

export async function deleteDraft(lineUserId: string): Promise<void> {
  await pool.execute(`DELETE FROM screening_drafts WHERE line_user_id = ?`, [lineUserId]);
}
