import { v4 as uuidv4 } from 'uuid';
import { pool } from '../db';
import { toSqlDateTime } from './sqlDate';

export interface SatisfactionResponseInput {
  overallScore: number;
  willReturn: boolean;
  willRecommend: boolean;
}

export async function createSatisfactionResponse(input: SatisfactionResponseInput): Promise<{ responseId: string }> {
  const responseId = uuidv4();
  await pool.execute(
    `INSERT INTO satisfaction_responses (response_id, overall_score, will_return, will_recommend, submitted_at)
     VALUES (?, ?, ?, ?, ?)`,
    [responseId, input.overallScore, input.willReturn, input.willRecommend, toSqlDateTime(new Date().toISOString())],
  );
  return { responseId };
}
