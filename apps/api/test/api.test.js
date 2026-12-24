import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';

async function startTestServer({ sendOtp } = {}) {
  const { app, db } = createApp({ dbPath: ':memory:', seed: true, sendOtp });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;
  return {
    baseUrl,
    close: () => {
      server.close();
      db.close();
    }
  };
}

test('Public directory endpoints return mandals, institutions, and emergency info separately', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.ok(health.activeInstitutions >= 10);

    const metaRes = await fetch(`${baseUrl}/meta`);
    const meta = await metaRes.json();
    assert.equal(meta.categories.length, 7);
    assert.ok(meta.emergency_numbers.some((e) => e.number === '112'));

    const mandalsRes = await fetch(`${baseUrl}/mandals?q=paderu`);
    const mandals = await mandalsRes.json();
    assert.equal(mandals.mandals.length, 1);
    assert.equal(mandals.mandals[0].mandal_id, 'mdl-paderu');
    assert.equal(mandals.mandals[0].pincode, '531024');

    const mandalDetailRes = await fetch(`${baseUrl}/mandals/mdl-paderu`);
    assert.equal(mandalDetailRes.status, 200);
    const mandalDetail = await mandalDetailRes.json();
    assert.equal(mandalDetail.mandal.pincode, '531024');
    assert.ok(mandalDetail.gram_panchayats.length >= 1);

    const instRes = await fetch(`${baseUrl}/institutions?mandal_id=mdl-paderu&category=hospital`);
    const instData = await instRes.json();
    assert.ok(instData.institutions.length >= 1);
    assert.equal(instData.institutions[0].category, 'hospital');
  } finally {
    close();
  }
});

test('Correction submission rejects sensitive Aadhaar patterns and accepts valid reports', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const badRes = await fetch(`${baseUrl}/corrections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_id: 'inst-pdr-hosp-005',
        field_name: 'public_phone',
        suggested_value: '1234 5678 9012'
      })
    });
    assert.equal(badRes.status, 400);

    const okRes = await fetch(`${baseUrl}/corrections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        institution_id: 'inst-pdr-hosp-005',
        field_name: 'office_hours',
        suggested_value: 'OP 9:00 AM - 2:00 PM; Casualty 24 Hours',
        evidence_note: 'Posted on hospital notice board'
      })
    });
    assert.equal(okRes.status, 201);
  } finally {
    close();
  }
});

test('RBAC prevents data_entry from verifying records while reviewer can verify and audit log records it', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const opLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'operator@asrdirectory.local', password: 'Operator@ASR2026!' })
    });
    const opToken = (await opLogin.json()).token;

    const forbiddenVerify = await fetch(`${baseUrl}/admin/institutions/inst-pdr-mpdo-002/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_url: 'https://allurisitharamaraju.ap.gov.in' })
    });
    assert.equal(forbiddenVerify.status, 403);

    const revLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reviewer@asrdirectory.local', password: 'Reviewer@ASR2026!' })
    });
    const revToken = (await revLogin.json()).token;

    const verifyRes = await fetch(`${baseUrl}/admin/institutions/inst-pdr-mpdo-002/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${revToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_url: 'https://allurisitharamaraju.ap.gov.in' })
    });
    assert.equal(verifyRes.status, 200);
    const verifiedBody = await verifyRes.json();
    assert.equal(verifiedBody.institution.verification_status, 'verified');
    assert.ok(verifiedBody.institution.last_verified_at);

    const auditRes = await fetch(`${baseUrl}/admin/audit-logs`, {
      headers: { Authorization: `Bearer ${revToken}` }
    });
    const auditBody = await auditRes.json();
    assert.ok(auditBody.logs.some((l) => l.entity_id === 'inst-pdr-mpdo-002' && l.action === 'verify'));
  } finally {
    close();
  }
});

test('CSV bulk import validates rows and skips duplicates', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const adminLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@asrdirectory.local', password: 'Admin@ASR2026!' })
    });
    const token = (await adminLogin.json()).token;

    const csvText = [
      'institution_id,official_code,official_name_en,official_name_te,category,subcategory,district_id,mandal_id,village_name_en,address,public_phone,office_hours,services,latitude,longitude,website,source_url,verification_status,notes',
      'inst-test-001,TEST-001,Chintapalli PHC,చింతపల్లి పిహెచ్‌సి,hospital,PHC,asr-district,mdl-chintapalli,Chintapalli,Main Road,Not published,24 Hours,Primary Health,17.8712,82.3547,,https://allurisitharamaraju.ap.gov.in,submitted,Imported test row',
      'inst-test-dup,DRAFT-MRO-PDR,Duplicate MRO,,mandal_office,MRO,asr-district,mdl-paderu,Paderu,Main Road,Not published,10-5,Revenue,,,,,submitted,Should skip duplicate code'
    ].join('\n');

    const res = await fetch(`${baseUrl}/admin/import/csv`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText })
    });
    assert.equal(res.status, 200);
    const result = await res.json();
    assert.equal(result.imported, 1);
    assert.equal(result.skipped, 1);
  } finally {
    close();
  }
});

test('App login page supports sravanpangi/599544847145, new user registration, and real OTP delivery flow', async () => {
  const deliveredOtps = [];
  const { baseUrl, close } = await startTestServer({
    sendOtp: async ({ account, otp }) => {
      deliveredOtps.push({ email: account.email, otp });
      return { channel: 'email', destination: 're***@example.com' };
    }
  });
  try {
    const loginRes = await fetch(`${baseUrl}/auth/app-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'sravanpangi', password: '599544847145' })
    });
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    assert.equal(loginBody.account.username, 'sravanpangi');
    assert.ok(loginBody.token);

    const meRes = await fetch(`${baseUrl}/auth/app-me`, {
      headers: { Authorization: `Bearer ${loginBody.token}` }
    });
    assert.equal(meRes.status, 200);

    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Test Resident',
        username: 'resident_01',
        contact: 'resident01@example.com',
        password: 'Pass@1234'
      })
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    assert.equal(regBody.account.username, 'resident_01');

    const otpReqRes = await fetch(`${baseUrl}/auth/otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'resident01@example.com' })
    });
    assert.equal(otpReqRes.status, 200);
    const otpReqBody = await otpReqRes.json();
    assert.equal(otpReqBody.demoOtp, undefined);
    assert.equal(otpReqBody.channel, 'email');
    assert.equal(otpReqBody.destination, 're***@example.com');
    assert.equal(deliveredOtps.length, 1);
    assert.ok(/^\d{6}$/.test(deliveredOtps[0].otp));

    const otpVerifyRes = await fetch(`${baseUrl}/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'resident01@example.com', otp: deliveredOtps[0].otp })
    });
    assert.equal(otpVerifyRes.status, 200);
    const otpVerifyBody = await otpVerifyRes.json();
    assert.equal(otpVerifyBody.account.username, 'resident_01');
  } finally {
    close();
  }
});
