// Demo data for testing and showing the system: `npm run db:demo`.
// Idempotent. Creates (or resets) one demo user per role, then - only when the database holds no demo items yet - a company
// profile, items, suppliers and customers, scrap and raw-material receipts, production batches, quality inspections,
// certificates and dispatches. Everything goes through the same services the screens use, so the stock ledger, batch
// history, audit trail and numbering are real and consistent. Nothing here is a shortcut around a rule.
//
//   DATABASE_URL=...  npm run db:demo            (DEMO_PASSWORD changes the shared password)
//
// Demo users all share one password. Delete or disable them before the system holds real data.
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { newId } from '../src/lib/ids.ts';
import { permissionsEntries, roleGrantEntries } from '../src/generated/permissions.gen.ts';
import { SYSTEM_ROLES } from '../src/modules/auth/lib/roles.ts';
import { hashPassword } from '../src/modules/auth/server/password-hash.ts';
import { syncRolesAndPermissions } from '../src/modules/auth/server/seed.ts';
import { saveCompany } from '../src/modules/company/server/index.ts';
import { createBatch } from '../src/modules/batches/server/batches.ts';
import { issueToBatch } from '../src/modules/batches/server/issue.ts';
import { recordOutput } from '../src/modules/batches/server/output.ts';
import { WEIGHBRIDGE_SOURCE } from '../src/modules/inventory/lib/constants.ts';
import { afterDispatch, assertDispatchable } from '../src/modules/inventory/server/dispatch-guard.ts';
import { postStockMovement } from '../src/modules/inventory/server/ledger.ts';
import { EXAMPLE_PARAMS, EXAMPLE_STANDARD_TEXT } from '../src/modules/quality/lib/example-template.ts';
import { issueCertificate } from '../src/modules/quality/server/certificates.ts';
import { createInspection, saveInspectionValues, submitInspection } from '../src/modules/quality/server/inspections.ts';
import { approveInspection } from '../src/modules/quality/server/review.ts';
import { createParameter } from '../src/modules/quality/server/parameters.ts';
import { createTemplate } from '../src/modules/quality/server/templates.ts';

try { process.loadEnvFile('.env'); } catch { /* variables come from the environment */ }
const url = process.env.DATABASE_URL;
if (!url) { console.error('db:demo: DATABASE_URL is not set.'); process.exit(1); }

const PASSWORD = process.env.DEMO_PASSWORD || 'Rebar-Demo-2026-ok';
const TZ = process.env.DEFAULT_TIMEZONE || 'Africa/Addis_Ababa';
const LOCALES = ['en', 'hi', 'am', 'om'];
const client = postgres(url, { max: 2, prepare: false, onnotice: () => {} });
const orm = drizzle(client);
const run = (fn) => orm.transaction(fn);
const step = (text) => console.log(`  ${text}`);

/** `n` days before now, at the given plant hour (UTC+3 is close enough for a demo). */
const at = (daysAgo, hour = 9, minute = 0) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  d.setUTCHours(hour - 3, minute, 0, 0);
  return d;
};
const t3 = (n) => n.toFixed(3);

try {
  // ---- roles and users ---------------------------------------------------------------------------------------------------
  console.log('db:demo');
  await run((tx) => syncRolesAndPermissions(tx, { permissions: permissionsEntries, grants: roleGrantEntries }));
  const hash = await hashPassword(PASSWORD);
  const NAMES = { admin: 'Demo Administrator', manager: 'Demo Plant Manager', supervisor: 'Demo Shift Supervisor', store_keeper: 'Demo Store Keeper', weighbridge_operator: 'Demo Weighbridge Operator', production: 'Demo Production Lead', quality_technician: 'Demo Quality Technician', qc_manager: 'Demo QC Manager', hr: 'Demo HR Officer', auditor: 'Demo Auditor' };
  const users = {};
  for (const [index, role] of SYSTEM_ROLES.entries()) {
    const username = `dev.${role.key.replace(/_/g, '-')}`;
    const fullName = NAMES[role.key] ?? `Demo ${role.names.en}`;
    const [found] = await client`SELECT id FROM users WHERE username = ${username}`;
    const id = found?.id ?? newId();
    if (found) await client`UPDATE users SET password_hash = ${hash}, is_active = true, must_change_password = false, full_name = ${fullName} WHERE id = ${id}`;
    else await client`INSERT INTO users (id, username, full_name, password_hash, locale, is_active, must_change_password) VALUES (${id}, ${username}, ${fullName}, ${hash}, ${LOCALES[index % LOCALES.length]}, true, false)`;
    await client`DELETE FROM user_roles WHERE user_id = ${id}`;
    await client`INSERT INTO user_roles (user_id, role_key) VALUES (${id}, ${role.key})`;
    users[role.key] = { id, username, fullName };
  }
  step(`${SYSTEM_ROLES.length} demo users (password for all: ${PASSWORD})`);

  const allPermissions = new Set((await client`SELECT key FROM permissions`).map((r) => r.key));
  const actorOf = async (roleKey) => {
    const granted = roleKey === 'admin' ? allPermissions : new Set((await client`SELECT permission_key AS key FROM role_permissions WHERE role_key = ${roleKey}`).map((r) => r.key));
    return { userId: users[roleKey].id, label: users[roleKey].fullName, can: (p) => granted.has(p) };
  };
  const admin = await actorOf('admin');
  const store = await actorOf('store_keeper');
  const lab = await actorOf('quality_technician');
  const chief = await actorOf('qc_manager');
  const production = await actorOf('production');

  const [existing] = await client`SELECT 1 FROM items WHERE code = 'FP-R16'`;
  if (existing) { console.log('  demo items already exist: nothing else to add.'); process.exit(0); }

  // ---- company profile ---------------------------------------------------------------------------------------------------
  await run((tx) => saveCompany(tx, {
    legalName: { en: 'Vijay Rebar Manufacturing PLC' }, tradeName: { en: 'Vijay Rebar' },
    address: { en: 'Industrial Zone, Addis Ababa, Ethiopia' }, plantLocation: { en: 'Rebar plant, Sebeta industrial zone' },
    phones: ['+251 11 555 0123'], email: 'info@vijay-rebar.example', website: '', taxIds: [{ label: 'TIN', value: '0012345678' }],
    logoLight: null, logoPrint: null, stamp: null, signature: null, footerText: { en: 'Reinforcing steel B500B' },
  }, 0, { actor: admin, now: at(30) }).catch((e) => console.log('  company profile skipped:', e.code ?? e.message)));
  step('company profile');

  // ---- items ----------------------------------------------------------------------------------------------------------------
  const item = {};
  const addItem = async (code, en, type, unit, min, extra = {}) => {
    const id = newId();
    const units = unit === 'pcs' ? ['pcs'] : [unit, unit === 't' ? 'kg' : 't'];
    await client`
      INSERT INTO items (id, code, names, type, base_unit, allowed_units, min_stock, batch_tracked, is_active, scrap_grade, grade, diameter_mm, kg_per_metre, kg_per_piece, standard_length_m, bundle_pieces)
      VALUES (${id}, ${code}, ${JSON.stringify({ en, ...(extra.names ?? {}) })}::jsonb, ${type}, ${unit}, ${units}, ${min}, ${type === 'finished_product'}, true,
        ${extra.scrapGrade ?? null}, ${extra.grade ?? null}, ${extra.d ?? null}, ${extra.kgm ?? null}, ${extra.kgp ?? null}, ${extra.len ?? null}, ${extra.bundle ?? null})`;
    item[code] = id;
  };
  await addItem('SCR-MIX', 'Mixed scrap metal', 'scrap', 't', 100, { scrapGrade: 'Mixed', names: { am: 'የተቀላቀለ ቁርጥራጭ ብረት', hi: 'मिश्रित स्क्रैप धातु' } });
  await addItem('SCR-HMS', 'Heavy melting scrap', 'scrap', 't', 40, { scrapGrade: 'HMS 1', names: { am: 'ከባድ ቁርጥራጭ ብረት', hi: 'भारी गलाने योग्य स्क्रैप' } });
  await addItem('SCR-SHR', 'Shredded scrap', 'scrap', 't', 80, { scrapGrade: 'Shredded' });
  await addItem('RM-BIL', 'Steel billets (purchased)', 'raw_material', 't', 200);
  await addItem('RM-FEMN', 'Ferro-manganese', 'raw_material', 't', 3);
  await addItem('RM-FESI', 'Ferro-silicon', 'raw_material', 't', 2);
  await addItem('RM-REF', 'Refractory lining', 'raw_material', 'pcs', 20);
  await addItem('RM-ELE', 'Graphite electrodes', 'raw_material', 'pcs', 10);
  for (const d of [10, 12, 16, 20, 25]) {
    const kgm = Math.round(d * d * 0.00617 * 1000) / 1000;
    await addItem(`FP-R${d}`, `Rebar ${d} mm · B500B`, 'finished_product', 't', 0, { grade: 'B500B', d, kgm, kgp: Math.round(kgm * 12 * 1000) / 1000, len: 12, bundle: d <= 12 ? 100 : d <= 16 ? 50 : 25 });
  }
  step(`${Object.keys(item).length} items`);

  // ---- suppliers and customers ----------------------------------------------------------------------------------------
  const party = {};
  const addParty = async (code, type, en, person, phone, address) => {
    const id = newId();
    await client`INSERT INTO parties (id, code, type, names, contact_person, phones, address, tax_ids, is_active) VALUES (${id}, ${code}, ${type}, ${JSON.stringify({ en })}::jsonb, ${person}, ${[phone]}, ${address}, '{}'::jsonb, true)`;
    party[code] = id;
  };
  await addParty('SUP-001', 'supplier', 'Awash Scrap Traders', 'Abebe Kebede', '+251 91 111 2201', 'Mojo road, Bishoftu');
  await addParty('SUP-002', 'supplier', 'Habesha Metals Recycling', 'Tigist Alemu', '+251 91 111 2202', 'Kality, Addis Ababa');
  await addParty('SUP-003', 'supplier', 'Gulf Ferroalloys Trading', 'Samuel Bekele', '+251 91 111 2203', 'Bole, Addis Ababa');
  await addParty('SUP-004', 'supplier', 'Dire Refractories PLC', 'Mulu Haile', '+251 91 111 2204', 'Dire Dawa');
  await addParty('CUS-001', 'customer', 'Selam Construction PLC', 'Dawit Mekonnen', '+251 91 111 3301', 'Megenagna, Addis Ababa');
  await addParty('CUS-002', 'customer', 'Abay Builders', 'Hanna Girma', '+251 91 111 3302', 'Bahir Dar');
  await addParty('CUS-003', 'customer', 'Nile Steel Traders', 'Yonas Tesfaye', '+251 91 111 3303', 'Adama');
  await addParty('CUS-004', 'customer', 'Rift Valley Contractors', 'Marta Desta', '+251 91 111 3304', 'Hawassa');
  step(`${Object.keys(party).length} suppliers and customers`);

  // ---- weighbridge-backed scrap and billet purchases (closed visits) + the stock receipts they feed ----------------
  let wbNo = 0;
  const plateOf = (n) => `AA 3-B${String(12000 + n * 37).padStart(5, '0')}`;
  const visit = async ({ type, daysAgo, hour, code, partyCode, netT }) => {
    wbNo += 1;
    const id = newId();
    const opened = at(daysAgo, hour, 10);
    const closed = at(daysAgo, hour, 55);
    const tare = 9200 + (wbNo % 5) * 340;
    const net = Math.round(netT * 1000);
    const gross = tare + net;
    const plate = plateOf(wbNo);
    const vehicleId = newId();
    await client`INSERT INTO vehicles (id, plate_normalized, plate_display) VALUES (${vehicleId}, ${plate.replace(/[^A-Z0-9]/g, '')}, ${plate}) ON CONFLICT DO NOTHING`;
    const [v] = await client`SELECT id FROM vehicles WHERE plate_normalized = ${plate.replace(/[^A-Z0-9]/g, '')}`;
    await client`
      INSERT INTO weighbridge_transactions (id, report_no, type, status, party_id, item_id, vehicle_id, plate_front_confirmed, plate_rear_confirmed, gross_kg, tare_kg, net_kg, opened_by, closed_by, opened_at, closed_at, notes)
      VALUES (${id}, ${`WB-DEMO-${String(wbNo).padStart(4, '0')}`}, ${type}, 'closed', ${party[partyCode]}, ${item[code]}, ${v.id}, ${plate}, ${plate}, ${gross}, ${tare}, ${net}, ${users.weighbridge_operator.id}, ${users.weighbridge_operator.id}, ${opened.toISOString()}::timestamptz, ${closed.toISOString()}::timestamptz, 'Demo data')`;
    return { id, net };
  };
  const buy = async (code, partyCode, list) => {
    for (const [daysAgo, tons] of list) {
      const w = await visit({ type: 'buy', daysAgo, hour: 8 + (wbNo % 5), code, partyCode, netT: tons });
      await run((tx) => postStockMovement(tx, { kind: 'receipt', itemId: item[code], quantity: t3(tons), unit: 't', partyId: party[partyCode], sourceType: WEIGHBRIDGE_SOURCE, sourceId: w.id, actor: store, occurredAt: at(daysAgo, 9, 50), now: at(daysAgo, 9, 50) }));
    }
  };
  await buy('SCR-MIX', 'SUP-001', [[19, 28.4], [17, 31.2], [14, 26.8], [12, 29.9], [9, 33.1], [6, 27.5], [3, 30.2], [1, 24.6]]);
  await buy('SCR-HMS', 'SUP-002', [[18, 24.1], [13, 27.3], [8, 25.6], [4, 29.0]]);
  await buy('SCR-SHR', 'SUP-002', [[15, 22.0], [7, 19.5]]);
  await buy('RM-BIL', 'SUP-001', [[16, 38.0], [10, 36.5], [5, 35.0]]);
  step('17 weighbridge purchases with stock receipts');

  // ---- store-keeper receipts (no scale) ---------------------------------------------------------------------------------
  const manual = (code, partyCode, qty, unit, daysAgo, lot) => run((tx) => postStockMovement(tx, { kind: 'receipt', itemId: item[code], quantity: qty, unit, partyId: party[partyCode], supplierLotNo: lot, sourceType: 'manual', sourceId: null, actor: store, occurredAt: at(daysAgo, 11), now: at(daysAgo, 11) }));
  await manual('RM-FEMN', 'SUP-003', '4.000', 't', 20, 'FM-2231');
  await manual('RM-FESI', 'SUP-003', '6.000', 't', 20, 'FS-1187');
  await manual('RM-REF', 'SUP-004', '60', 'pcs', 18, 'RF-904');
  await manual('RM-ELE', 'SUP-004', '24', 'pcs', 18, 'GE-552');
  step('alloy, refractory and electrode receipts');

  // ---- quality templates ------------------------------------------------------------------------------------------------------
  const parameterIds = {};
  for (const ex of EXAMPLE_PARAMS) {
    const p = await run((tx) => createParameter(tx, { key: ex.key, names: ex.names, group: ex.group, valueType: ex.valueType, unit: ex.unit, decimals: ex.decimals, formula: ex.formula }, { actor: chief, now: at(25) }));
    parameterIds[ex.key] = p.id;
  }
  const template = {};
  for (const d of [10, 12, 16, 20, 25]) {
    const lines = EXAMPLE_PARAMS.map((ex) => ({ parameterId: parameterIds[ex.key], comparison: ex.comparison, limitMin: ex.limitMin, limitMax: ex.limitMax, expectedText: ex.expectedText }));
    const made = await run((tx) => createTemplate(tx, { names: { en: `B500B ${d} mm (limits to be confirmed by the QC Manager)` }, itemId: item[`FP-R${d}`], standardText: EXAMPLE_STANDARD_TEXT, lines }, { actor: chief, now: at(25) }));
    template[d] = made.template.id;
  }
  step('quality parameters and one template per rebar size');

  // ---- production --------------------------------------------------------------------------------------------------------------
  const GOOD = { c: '0.21', p: '0.038', s: '0.041', ce: '0.45', reh: '548', rm: '631', agt: '11.2', bend: 'pass', mass_per_metre: '1.581' };
  const BAD = { ...GOOD, c: '0.29', reh: '478', rm: '512' };
  // [days ago, rebar size, output tonnes, flow, dispatches [customer, tonnes][]]
  const plan = [
    [13, 12, 9.6, 'release', [['CUS-001', 4.0], ['CUS-002', 3.0]]],
    [12, 16, 10.2, 'release', [['CUS-001', 5.5]]],
    [10, 20, 9.8, 'release', [['CUS-003', 5.0], ['CUS-003', 4.8]]],
    [9, 10, 9.1, 'release', [['CUS-004', 3.5]]],
    [8, 12, 10.0, 'release', []],
    [6, 16, 9.7, 'release', []],
    [5, 25, 8.9, 'fail', []],
    [3, 20, 10.4, 'submitted', []],
    [2, 16, 9.9, 'awaiting', []],
    [1, 12, 10.1, 'issued', []],
    [0, 16, 6.2, 'running', []],
  ];
  let k = 0;
  for (const [daysAgo, d, outT, flow, shipments] of plan) {
    k += 1;
    const code = `FP-R${d}`;
    const issueAt = at(daysAgo, 8, 30);
    const outAt = at(daysAgo, 14, 15);
    const mix = 6.4 + (k % 3) * 0.3;
    const hms = 3.4 + (k % 2) * 0.2;
    const batch = await run((tx) => createBatch(tx, { productItemId: item[code], heatNumber: `H-${String(2600 + k)}`, plannedQty: t3(outT + 0.4), actor: production, now: issueAt, timeZone: TZ }));
    const lines = [{ itemId: item['SCR-MIX'], quantity: t3(mix), unit: 't' }, { itemId: item['SCR-HMS'], quantity: t3(hms), unit: 't' }, { itemId: item['RM-FEMN'], quantity: t3(0.12), unit: 't' }];
    if (k % 3 === 0) lines.push({ itemId: item['RM-REF'], quantity: '1', unit: 'pcs' });
    if (k % 2 === 1) lines.push({ itemId: item['RM-ELE'], quantity: '1', unit: 'pcs' });
    await run((tx) => issueToBatch(tx, { batchId: batch.id, lines, actor: production, occurredAt: issueAt, now: issueAt }));
    if (flow === 'issued') continue;
    const kg = Math.round(outT * 1000);
    const lengthKg = Math.round(item[code] ? 12 * d * d * 0.00617 : 0);
    const pieces = Math.max(1, Math.round(kg / Math.max(lengthKg, 1)));
    const perBundle = Math.ceil(pieces / 2);
    await run((tx) => recordOutput(tx, {
      batchId: batch.id, quantity: t3(kg), unit: 'kg', pieces,
      bundles: { mode: 'manual', bundles: [{ pieces: perBundle, weightKg: t3(Math.round(kg / 2)) }, { pieces: pieces - perBundle, weightKg: t3(kg - Math.round(kg / 2)) }] },
      completeBatch: flow !== 'running', actor: production, occurredAt: outAt, now: outAt, timeZone: TZ,
    }));
    if (flow === 'running' || flow === 'awaiting') continue;

    const inspectAt = at(daysAgo, 15, 0);
    const insp = await run((tx) => createInspection(tx, { batchId: batch.id, templateId: template[d] }, { actor: lab, now: inspectAt }));
    await run((tx) => saveInspectionValues(tx, insp.id, { samples: [{ sampleNo: 1, values: flow === 'fail' ? BAD : GOOD }] }, { actor: lab, now: inspectAt }));
    await run((tx) => submitInspection(tx, insp.id, { actor: lab, now: at(daysAgo, 15, 20) }));
    if (flow === 'fail' || flow === 'submitted') continue;
    await run((tx) => approveInspection(tx, insp.id, {}, { actor: chief, now: at(daysAgo, 16, 0) }));
    const customer = shipments[0]?.[0] ?? 'CUS-001';
    await run((tx) => issueCertificate(tx, { inspectionId: insp.id, customerPartyId: party[customer], orderRef: `PO-${2600 + k}` }, { actor: chief, now: at(daysAgo, 16, 10) })).catch((e) => console.log(`  certificate for batch ${k} skipped: ${e.code ?? e.message}`));
    let s = 0;
    for (const [cust, tons] of shipments) {
      s += 1;
      const w = await visit({ type: 'sell', daysAgo: Math.max(0, daysAgo - s), hour: 10 + s, code, partyCode: cust, netT: tons });
      const when = at(Math.max(0, daysAgo - s), 11 + s);
      await run(async (tx) => {
        await assertDispatchable(tx, [{ itemId: item[code], quantity: t3(tons), unit: 't', batchId: batch.id }]);
        const posted = await postStockMovement(tx, { kind: 'dispatch', itemId: item[code], quantity: t3(tons), unit: 't', batchId: batch.id, partyId: party[cust], sourceType: WEIGHBRIDGE_SOURCE, sourceId: w.id, actor: store, occurredAt: when, now: when });
        await afterDispatch(tx, posted.movements, { actor: store, now: when });
      });
    }
  }
  step(`${plan.length} production batches: released, dispatched, on hold, awaiting approval, awaiting inspection, in production`);
  console.log('db:demo done.');
} catch (error) {
  const message = error instanceof Error ? error.message.split(/\bparams?:/i)[0] : String(error);
  console.error(`db:demo failed: ${message}`);
  if (error && typeof error === 'object' && 'code' in error) console.error(`  code: ${error.code}`, error.params ? JSON.stringify(error.params) : '');
  process.exitCode = 1;
} finally {
  await client.end({ timeout: 5 });
}
