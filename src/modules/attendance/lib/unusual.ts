/** Highlights people or supervisors who type in far more punches than the terminals record. */
export function unusualManualShare(row: { manual: number; total: number }, plant: { manual: number; total: number }): boolean {
  if (row.total < 5 || row.manual < 5) return false;
  const share = row.manual / row.total;
  const average = plant.total ? plant.manual / plant.total : 0;
  return share >= 0.8 || (share >= 0.3 && share > average * 2);
}
