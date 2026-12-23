import { sql, type Executor } from '@/modules/inventory/server/sql';
import type { ReportKind } from '../pdf/model';

/**
 * Runs `work` behind a savepoint. A failed PDF must never stop a truck: the weighing stays saved,
 * the error is logged, and the report can be generated again from GET .../report.
 */
export async function bestEffort(tx: Executor, work: () => Promise<void>): Promise<boolean> {
  await tx.execute(sql`SAVEPOINT weighbridge_report`);
  try {
    await work();
    await tx.execute(sql`RELEASE SAVEPOINT weighbridge_report`);
    return true;
  } catch (error) {
    await tx.execute(sql`ROLLBACK TO SAVEPOINT weighbridge_report`);
    console.error('weighbridge report generation failed', error);
    return false;
  }
}

/** Stores the English copy inside the caller's transaction. Other languages are generated on request. */
export async function storeReport(tx: Executor, transactionId: string, kind: ReportKind, userId: string | null): Promise<boolean> {
  return bestEffort(tx, async () => {
    // Loaded on demand so that weighing does not pull in the PDF engine until it is needed.
    const [{ generateReport }, { getReportData }] = await Promise.all([import('../pdf/generate'), import('./detail')]);
    const data = await getReportData(transactionId, { tx });
    if (!data) throw new Error('report_not_found');
    await generateReport(data, { locale: 'en', kind, userId, tx, baseUrl: process.env.PUBLIC_BASE_URL || 'http://localhost:3000' });
  });
}
