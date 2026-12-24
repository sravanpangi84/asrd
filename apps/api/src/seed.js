import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { config, DISCLAIMER, ROOT_DIR } from './config.js';
import { parseCsv } from './csv.js';
import { openDatabase } from './db.js';

export function seedDatabase(db) {
  const now = new Date().toISOString();

  db.prepare(`
    INSERT OR IGNORE INTO districts (
      district_id, official_name_en, official_name_te, headquarters_en, headquarters_te,
      official_website, key_contacts_json, administrative_profile_json, disclaimer_note, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'asr-district',
    'Alluri Sitharama Raju (ASR) District',
    'అల్లూరి సీతారామరాజు జిల్లా',
    'Paderu',
    'పాడేరు',
    'https://allurisitharamaraju.ap.gov.in',
    JSON.stringify({
      collectorate_phone: 'Not published (verify on official district portal)',
      control_room: 'Not published'
    }),
    JSON.stringify({
      state: 'Andhra Pradesh',
      headquarters: 'Paderu',
      note: 'Confirm mandal boundaries and department directories against latest Government of Andhra Pradesh notifications.'
    }),
    DISCLAIMER.en,
    now
  );

  // Seed demo users (dev only — change passwords before deployment)
  const demoUsers = [
    {
      user_id: 'usr-admin-001',
      email: 'admin@asrdirectory.local',
      full_name: 'District Data Administrator',
      role: 'administrator',
      password: 'Admin@ASR2026!'
    },
    {
      user_id: 'usr-reviewer-001',
      email: 'reviewer@asrdirectory.local',
      full_name: 'Department Reviewer',
      role: 'reviewer',
      password: 'Reviewer@ASR2026!'
    },
    {
      user_id: 'usr-operator-001',
      email: 'operator@asrdirectory.local',
      full_name: 'Mandal Data-Entry Operator',
      role: 'data_entry',
      password: 'Operator@ASR2026!'
    },
    {
      user_id: 'usr-admin-002',
      email: 'majjijohn403@gmail.com',
      full_name: 'John Majji',
      role: 'administrator',
      password: 'John@1432'
    }
  ];

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (user_id, email, full_name, role, password_hash, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, 1, ?)
  `);
  for (const user of demoUsers) {
    const hash = bcrypt.hashSync(user.password, 10);
    insertUser.run(user.user_id, user.email, user.full_name, user.role, hash, now);
  }

  // Seed default app login account (sravanpangi / 599544847145)
  const defaultAppHash = bcrypt.hashSync('599544847145', 10);
  db.prepare(`
    INSERT OR IGNORE INTO app_accounts (
      account_id, username, email, phone, full_name, password_hash, is_active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `).run('acc-sravanpangi-001', 'sravanpangi', null, null, 'sravanpangi', defaultAppHash, now);

  // Seed draft mandals from data/pilot/mandals_asr_draft.csv
  const mandalsCsvPath = path.join(ROOT_DIR, 'data', 'pilot', 'mandals_asr_draft.csv');
  if (fs.existsSync(mandalsCsvPath)) {
    const mandals = parseCsv(fs.readFileSync(mandalsCsvPath, 'utf8'));
    const insertMandal = db.prepare(`
      INSERT OR IGNORE INTO mandals (
        mandal_id, district_id, official_mandal_code, official_name_en, official_name_te,
        headquarters_en, headquarters_te, pincode, latitude, longitude, source_url, boundary_status, is_active, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    const updateMandalMeta = db.prepare(`
      UPDATE mandals
      SET official_name_en = ?, official_name_te = ?, headquarters_en = ?, headquarters_te = ?
      WHERE mandal_id = ?
    `);
    const updateMandalPin = db.prepare(`
      UPDATE mandals SET pincode = ? WHERE mandal_id = ? AND (pincode IS NULL OR pincode = '')
    `);
    for (const m of mandals) {
      insertMandal.run(
        m.mandal_id,
        m.district_id || 'asr-district',
        m.official_mandal_code || null,
        m.official_name_en,
        m.official_name_te || null,
        m.headquarters_en || null,
        m.headquarters_te || null,
        m.pincode || null,
        m.latitude ? Number(m.latitude) : null,
        m.longitude ? Number(m.longitude) : null,
        m.source_url || null,
        m.boundary_status || 'draft_pending_go_confirmation',
        now
      );
      updateMandalMeta.run(
        m.official_name_en,
        m.official_name_te || null,
        m.headquarters_en || null,
        m.headquarters_te || null,
        m.mandal_id
      );
      if (m.pincode) {
        updateMandalPin.run(m.pincode, m.mandal_id);
      }
    }

    // Remove draft mandals that were dropped from the CSV and have no linked records
    const activeIds = new Set(mandals.map((m) => m.mandal_id));
    const existingMandals = db.prepare("SELECT mandal_id FROM mandals WHERE boundary_status = 'draft_pending_go_confirmation'").all();
    for (const row of existingMandals) {
      if (!activeIds.has(row.mandal_id)) {
        const hasRefs =
          db.prepare('SELECT 1 FROM institutions WHERE mandal_id = ? LIMIT 1').get(row.mandal_id) ||
          db.prepare('SELECT 1 FROM villages WHERE mandal_id = ? LIMIT 1').get(row.mandal_id) ||
          db.prepare('SELECT 1 FROM gram_panchayats WHERE mandal_id = ? LIMIT 1').get(row.mandal_id);
        if (!hasRefs) {
          db.prepare('DELETE FROM mandals WHERE mandal_id = ?').run(row.mandal_id);
        }
      }
    }
  }

  // Seed pilot institutions idempotently (INSERT OR IGNORE preserves existing edits)
  const instCsvPath = path.join(ROOT_DIR, 'data', 'pilot', 'sample_institutions_pilot.csv');
  if (fs.existsSync(instCsvPath)) {
    const records = parseCsv(fs.readFileSync(instCsvPath, 'utf8'));
    const insertInst = db.prepare(`
      INSERT OR IGNORE INTO institutions (
        institution_id, official_code, official_name_en, official_name_te, category, subcategory,
        district_id, mandal_id, village_name_en, address, public_phone, office_hours, services,
        extra_metadata_json, latitude, longitude, website, source_url, verification_status,
        last_verified_at, verified_by, is_active, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `);
    for (const r of records) {
      const status = r.verification_status || 'unverified';
      const extraMeta = { pilot_sample: true };
      if (r.category === 'police_station') {
        extraMeta.si_official_contact = 'Not published';
        extraMeta.head_constable_contact = 'Not published';
      } else if (r.category === 'hospital') {
        extraMeta.hospital_head_contact = 'Not published';
      }
      insertInst.run(
        r.institution_id,
        r.official_code || null,
        r.official_name_en,
        r.official_name_te || null,
        r.category,
        r.subcategory || null,
        r.district_id || 'asr-district',
        r.mandal_id,
        r.village_name_en || null,
        r.address || 'Not published',
        r.public_phone || 'Not published',
        r.office_hours || 'Not yet verified',
        r.services || null,
        JSON.stringify(extraMeta),
        r.latitude ? Number(r.latitude) : null,
        r.longitude ? Number(r.longitude) : null,
        r.website || null,
        r.source_url || null,
        status,
        status === 'verified' ? now : null,
        status === 'verified' ? 'usr-reviewer-001' : null,
        r.notes || null,
        now,
        now
      );
    }
    // Sync Paderu PS official portal phone if still 'Not published'
    db.prepare(`
      UPDATE institutions
      SET public_phone = '08931-250233', website = 'https://allurisitharamaraju.ap.gov.in', source_url = 'https://allurisitharamaraju.ap.gov.in'
      WHERE institution_id = 'inst-pdr-pol-004' AND public_phone = 'Not published'
    `).run();
  }

  // Seed initial public notice
  const noticeCount = db.prepare('SELECT COUNT(*) AS cnt FROM public_notices').get().cnt;
  if (noticeCount === 0) {
    db.prepare(`
      INSERT INTO public_notices (notice_id, title_en, title_te, body_en, body_te, source_url, is_active, published_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      'notice-pilot-001',
      'Pilot Directory Notice — Verify Before Relying',
      'పైలట్ డైరెక్టరీ గమనిక — సమాచారాన్ని నిర్ధారించుకోండి',
      'Sample records for Paderu and Araku Valley are loaded for pilot testing. Records marked "Unverified" or "Submitted" are awaiting official department sign-off.',
      'పాడేరు మరియు అరకు లోయ మండలాల నమూనా వివరాలు పైలట్ పరీక్ష కోసం ఉంచబడ్డాయి. "నిర్ధారించబడని" వివరాలు అధికారిక ధృవీకరణ కోసం వేచి ఉన్నాయి.',
      'https://allurisitharamaraju.ap.gov.in',
      now
    );
  }
}

// Allow running directly via `node src/seed.js`
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const db = openDatabase(config.sqlitePath);
  seedDatabase(db);
  const counts = {
    mandals: db.prepare('SELECT COUNT(*) AS c FROM mandals').get().c,
    institutions: db.prepare('SELECT COUNT(*) AS c FROM institutions').get().c,
    users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c
  };
  console.log('Seeded SQLite database:', config.sqlitePath, counts);
  db.close();
}
