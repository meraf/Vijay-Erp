import { StyleSheet, View } from '@react-pdf/renderer';
import { columnWidths } from '../lib/table';
import { useT } from './context';
import { ScriptText } from './ScriptText';
import { color } from './theme';

export interface PdfColumn { key: string; header: string; align?: 'left' | 'center' | 'right'; weight?: number }

const styles = StyleSheet.create({
  head: { flexDirection: 'row', backgroundColor: color.faint, borderBottomWidth: 1, borderBottomColor: color.ink },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: color.rule },
  zebra: { backgroundColor: '#f7f8fa' },
  totals: { flexDirection: 'row', borderTopWidth: 1.2, borderTopColor: color.ink },
  cell: { paddingVertical: 2.5, paddingHorizontal: 4 },
});

export function PdfTable({ columns, rows, totals }: { columns: PdfColumn[]; rows: Record<string, string>[]; totals?: Record<string, string> }) {
  const t = useT();
  const widths = columnWidths(columns, totals ? [...rows, totals] : rows);
  const cells = (row: Record<string, string>, bold = false) =>
    columns.map((column, index) => (
      <View key={column.key} style={[styles.cell, { width: widths[index]! }]}>
        <ScriptText style={{ textAlign: column.align ?? 'left', fontWeight: bold ? 700 : 400 }}>{row[column.key] ?? ''}</ScriptText>
      </View>
    ));
  return (
    <View>
      {/* `fixed` repeats the header on every page the table reaches. */}
      <View fixed minPresenceAhead={24} style={styles.head}>
        {cells(Object.fromEntries(columns.map((c) => [c.key, c.header])), true)}
      </View>
      {rows.map((row, index) => (
        <View key={index} wrap={false} style={index % 2 ? [styles.row, styles.zebra] : styles.row}>{cells(row)}</View>
      ))}
      {rows.length === 0 ? (
        <View style={styles.row}><ScriptText style={styles.cell}>{t('pdf.noData')}</ScriptText></View>
      ) : null}
      {totals ? <View wrap={false} style={styles.totals}>{cells(totals, true)}</View> : null}
    </View>
  );
}
