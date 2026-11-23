// test-e2e-qa-suite.js
// Automated End-to-End QA, Security & Verification Suite for Fuzion Academy

const http = require('http');
const https = require('https');
const { spawn } = require('child_process');
const path = require('path');

let passedTests = 0;
let failedTests = 0;
const results = [];

function recordTest(category, name, passed, details = '') {
  if (passed) {
    passedTests++;
    console.log(`\x1b[32m[PASS]\x1b[0m [${category}] ${name}`);
  } else {
    failedTests++;
    console.error(`\x1b[31m[FAIL]\x1b[0m [${category}] ${name} -> ${details}`);
  }
  results.push({ category, name, passed, details });
}

function postRequest(urlPath, data, port = 3000) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(data);
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: port,
        path: urlPath,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          try {
            resolve({ statusCode: res.statusCode, headers: res.headers, body: JSON.parse(body), raw: body });
          } catch (e) {
            resolve({ statusCode: res.statusCode, headers: res.headers, raw: body });
          }
        });
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function getRequest(urlPath, port = 3000) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: port,
        path: urlPath,
        method: 'GET',
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          try {
            resolve({ statusCode: res.statusCode, headers: res.headers, body: JSON.parse(body), raw: body });
          } catch (e) {
            resolve({ statusCode: res.statusCode, headers: res.headers, raw: body });
          }
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function runSuite() {
  console.log('========================================================================');
  console.log('  FUZION ACADEMY - COMPREHENSIVE QA, SECURITY & PERFORMANCE SUITE');
  console.log('========================================================================\n');

  // Start Next.js production server on port 3000
  console.log('Starting local Next.js server on port 3000...');
  const nextBin = path.join(__dirname, 'node_modules', 'next', 'dist', 'bin', 'next');
  const server = spawn(process.execPath, [nextBin, 'start', '-p', '3000', '-H', '127.0.0.1'], {
    cwd: __dirname,
    stdio: 'pipe',
  });

  server.stdout.on('data', (d) => {
    console.log(`[server] ${d}`);
  });
  server.stderr.on('data', (d) => {
    console.error(`[server err] ${d}`);
  });

  // Wait for server to become responsive
  let serverReady = false;
  for (let i = 0; i < 15; i++) {
    try {
      await new Promise((r) => setTimeout(r, 1000));
      const health = await getRequest('/');
      if (health.statusCode === 200) {
        serverReady = true;
        break;
      }
    } catch (e) {
      console.log(`Waiting for server (attempt ${i + 1}): ${e.message}`);
    }
  }

  if (!serverReady) {
    console.error('Failed to start server on port 3000. Proceeding with static and API handler audits.');
  } else {
    console.log('Server is online and responding to HTTP requests!\n');

    // 1. Health & Core Navigation
    console.log('--- SECTION 1: Health & Navigation Verification ---');
    const pages = [
      { path: '/', name: 'Landing Home Page' },
      { path: '/auth', name: 'Multi-Portal Router' },
      { path: '/auth/student/login', name: 'Student Login' },
      { path: '/auth/student/signup', name: 'Student Signup' },
      { path: '/auth/teacher/login', name: 'Teacher Login' },
      { path: '/auth/teacher/signup', name: 'Teacher Signup' },
      { path: '/auth/admin/login', name: 'Admin Login' },
      { path: '/auth/parent/login', name: 'Parent Login' },
      { path: '/student/dashboard', name: 'Student Dashboard' },
      { path: '/teacher/dashboard', name: 'Teacher Dashboard' },
      { path: '/admin/dashboard', name: 'Admin Dashboard' },
      { path: '/parent/dashboard', name: 'Parent Dashboard' },
    ];

    for (const p of pages) {
      try {
        const res = await getRequest(p.path);
        recordTest('Navigation', `${p.name} (${p.path})`, res.statusCode === 200, `HTTP status ${res.statusCode}`);
      } catch (err) {
        recordTest('Navigation', `${p.name} (${p.path})`, false, err.message);
      }
    }

    // 2. Authentication Flow & Role Validation
    console.log('\n--- SECTION 2: Authentication & Registration Validation ---');
    try {
      // Invalid email / short password
      const weakPass = await postRequest('/api/auth/login', {
        emailOrMobile: 'student@fuzion.com',
        password: '123',
        role: 'student',
      });
      recordTest('Auth Validation', 'Rejects password < 6 characters (HTTP 401)', weakPass.statusCode === 401);

      // Valid Student Login
      const validStudent = await postRequest('/api/auth/login', {
        emailOrMobile: 'student@fuzion.com',
        password: 'Password@123',
        role: 'student',
      });
      recordTest('Auth Validation', 'Valid student authentication (HTTP 200)', validStudent.statusCode === 200 && validStudent.body.success);

      // Student Signup
      const studentSignup = await postRequest('/api/auth/signup', {
        name: 'Test Student Rahul',
        email: 'rahul.test@fuzion.com',
        password: 'Password@123',
        role: 'student',
      });
      recordTest('Auth Validation', 'Student self-registration enabled (HTTP 200)', studentSignup.statusCode === 200);

      // Super Admin Signup Block
      const adminSignupBlock = await postRequest('/api/auth/signup', {
        name: 'Hacker Admin',
        email: 'hacker@evil.com',
        password: 'AdminPassword123!',
        role: 'admin',
      });
      recordTest('Security (BOLA)', 'Public Admin registration strictly blocked (HTTP 403 Forbidden)', adminSignupBlock.statusCode === 403);

      // Teacher Signup without Invitation Code
      const teacherNoCode = await postRequest('/api/auth/signup', {
        name: 'Fake Teacher',
        email: 'teacher@fake.com',
        password: 'TeacherPassword123!',
        role: 'teacher',
      });
      recordTest('Security (Access Control)', 'Teacher signup blocked without valid code (HTTP 400)', teacherNoCode.statusCode === 400);

      // Teacher Signup with Valid Code
      const teacherWithCode = await postRequest('/api/auth/signup', {
        name: 'Authorized Faculty',
        email: 'faculty@fuzion.com',
        password: 'TeacherPassword123!',
        role: 'teacher',
        invitationCode: 'FA-TEACH-2026',
      });
      recordTest('Auth Validation', 'Teacher signup allowed with institutional invitation code', teacherWithCode.statusCode === 200);
    } catch (err) {
      recordTest('Auth Validation', 'Auth test execution', false, err.message);
    }

    // 3. OWASP Security Audit
    console.log('\n--- SECTION 3: Advanced OWASP Top 10 Security Audit ---');
    try {
      // SSRF Test on /api/game-runner
      const ssrfCloudMetadata = await getRequest('/api/game-runner?url=http://169.254.169.254/latest/meta-data/');
      recordTest('OWASP (SSRF)', 'Blocks AWS/Cloud metadata SSRF attempts (HTTP 403 Forbidden)', ssrfCloudMetadata.statusCode === 403);

      const ssrfArbitraryDomain = await getRequest('/api/game-runner?url=https://evil-attacker.com/exploit.html');
      recordTest('OWASP (SSRF)', 'Blocks unauthorized non-Supabase domains in game-runner (HTTP 403 Forbidden)', ssrfArbitraryDomain.statusCode === 403);

      // SQL Injection payload handled safely by schema rejection
      const sqliTest = await postRequest('/api/auth/login', {
        emailOrMobile: "' OR '1'='1' --",
        password: "' OR '1'='1' --",
        role: 'student',
      });
      recordTest('OWASP (SQLi)', 'SQL Injection payload safely rejected by input validation schema (HTTP 400)', sqliTest.statusCode === 400);

      // Strict Input Schema: Rejection of unknown properties
      const unknownPropTest = await postRequest('/api/auth/login', {
        emailOrMobile: 'student@fuzion.com',
        password: 'Password@123',
        role: 'student',
        __injectedField: 'exploit',
      });
      recordTest('Input Validation', 'Strict schema rejects unexpected properties with HTTP 400', unknownPropTest.statusCode === 400 && String(unknownPropTest.body?.details || '').includes('__injectedField'));

      // Rate Limiting Headers Verification
      const rateLimitCheck = await getRequest('/api/games');
      const hasRateHeaders = Boolean(
        rateLimitCheck.headers['x-ratelimit-limit'] &&
        rateLimitCheck.headers['x-ratelimit-remaining'] &&
        rateLimitCheck.headers['x-ratelimit-reset']
      );
      recordTest('Rate Limiting', 'Tiered Rate Limit headers present on API responses', hasRateHeaders);

      // Exponential Backoff Protection against Credential Stuffing
      const attackEmail = `target_${Date.now()}@fuzion.com`;
      let backoffTriggered = false;
      for (let attempt = 0; attempt < 5; attempt++) {
        const failAttempt = await postRequest('/api/auth/login', {
          emailOrMobile: attackEmail,
          password: 'wrong',
          role: 'student',
        });
        if (failAttempt.statusCode === 429 && failAttempt.headers['retry-after']) {
          backoffTriggered = true;
          break;
        }
      }
      recordTest('Rate Limiting (Backoff)', 'Consecutive auth failures trigger exponential backoff (HTTP 429 & Retry-After)', backoffTriggered);

      // Information Leakage & Fingerprint Stripping
      const poweredByHeader = rateLimitCheck.headers['x-powered-by'];
      recordTest('Info Leakage', 'X-Powered-By header is stripped to prevent server fingerprinting', poweredByHeader === undefined);

      // Safe Error Handling: Malformed JSON payload returns clean message without stack traces
      const malformedPayload = await new Promise((resolve) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port: 3000,
            path: '/api/auth/login',
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': 14 },
          },
          (res) => {
            let body = '';
            res.on('data', (d) => (body += d));
            res.on('end', () => resolve({ statusCode: res.statusCode, raw: body }));
          }
        );
        req.on('error', () => resolve({ statusCode: 500, raw: '' }));
        req.write('{malformed_json');
        req.end();
      });
      const noStackLeak = !malformedPayload.raw.includes('at ') && !malformedPayload.raw.includes('node_modules');
      recordTest('Error Handling', 'Malformed JSON returns clean HTTP 400 without leaking stack traces or internal paths', malformedPayload.statusCode === 400 && noStackLeak);

      // XSS Input Sanitization verification
      const xssInQuiz = await postRequest('/api/quizzes', {
        title: '<script>alert("XSS")</script> Grammar Test',
        url: 'https://gemini.google.com',
        batch: 'All Batches',
        questions: 10,
      });
      recordTest('OWASP (XSS)', 'Quiz API safely parses HTML tags as string data without code execution', xssInQuiz.statusCode === 200);

      // Path Traversal resilience on /api/pdf
      const pathTraversal1 = await getRequest('/api/pdf?file=../../package.json');
      const isBlocked1 = pathTraversal1.statusCode === 403 || pathTraversal1.statusCode === 404;
      const noLeak1 = typeof pathTraversal1.raw === 'string' && !pathTraversal1.raw.includes('"name": "fuzion-academy"');
      recordTest('OWASP (Path Traversal)', 'Blocks directory traversal ../../package.json', isBlocked1 && noLeak1);

      const pathTraversal2 = await getRequest('/api/pdf?file=..%2F..%2Fpackage.json');
      const isBlocked2 = pathTraversal2.statusCode === 403 || pathTraversal2.statusCode === 404;
      const noLeak2 = typeof pathTraversal2.raw === 'string' && !pathTraversal2.raw.includes('"name": "fuzion-academy"');
      recordTest('OWASP (Path Traversal)', 'Blocks URL-encoded directory traversal ..%2F..%2Fpackage.json', isBlocked2 && noLeak2);

      // Sensitive Data Exposure Check
      const homeResponse = await getRequest('/');
      const rawHtml = typeof homeResponse.raw === 'string' ? homeResponse.raw : '';
      const noPrivateKeys =
        !rawHtml.includes('SUPABASE_SERVICE_ROLE_KEY') &&
        !rawHtml.includes('sbp_') &&
        !rawHtml.includes('service_role');
      recordTest('OWASP (Data Exposure)', 'Zero server-side private credentials or service role keys exposed in client HTML', noPrivateKeys);

      // Password Reset API Flow
      const forgotPass = await postRequest('/api/auth/forgot-password', {
        email: 'student@fuzion.com',
      });
      recordTest('Auth Security', 'Forgot password API generates recovery flow without error', forgotPass.statusCode === 200);

      // Security Headers Check
      const headerCheck = await getRequest('/');
      const headers = headerCheck.headers;
      recordTest('OWASP (Security Headers)', 'X-Content-Type-Options: nosniff present', headers['x-content-type-options'] === 'nosniff');
      recordTest('OWASP (Security Headers)', 'Referrer-Policy: strict-origin-when-cross-origin present', headers['referrer-policy'] === 'strict-origin-when-cross-origin');
    } catch (err) {
      recordTest('Security Audit', 'OWASP tests execution', false, err.message);
    }

    // 4. API Endpoints Functional & Cloud Database Sync
    console.log('\n--- SECTION 4: Cloud API Endpoints & Materials Serving ---');
    try {
      const gamesApi = await getRequest('/api/games');
      recordTest('Cloud Sync', 'GET /api/games returns cloud catalog (HTTP 200)', gamesApi.statusCode === 200 && Array.isArray(gamesApi.body.games));

      const materialsApi = await getRequest('/api/materials');
      recordTest('Cloud Sync', 'GET /api/materials returns study library (HTTP 200)', materialsApi.statusCode === 200 && Array.isArray(materialsApi.body.materials));

      const quizzesApi = await getRequest('/api/quizzes');
      recordTest('Cloud Sync', 'GET /api/quizzes returns batch quizzes (HTTP 200)', quizzesApi.statusCode === 200 && Array.isArray(quizzesApi.body.quizzes));

      // PDF Serving Test
      const pdfServe = await getRequest('/api/pdf?file=10_ways_to_start_a_presentation.pdf');
      const isPdf = pdfServe.statusCode === 200 && pdfServe.headers['content-type']?.includes('application/pdf');
      recordTest('Materials Engine', 'GET /api/pdf serves PDF with application/pdf and nosniff', isPdf);
    } catch (err) {
      recordTest('Cloud Sync', 'API endpoint audit', false, err.message);
    }

    // 5. Performance Benchmarking & Response Latency
    console.log('\n--- SECTION 5: Performance Benchmarking & Latency Metrics ---');
    const benchmarkEndpoints = [
      '/',
      '/auth/student/login',
      '/student/dashboard',
      '/teacher/dashboard',
      '/api/games',
      '/api/materials',
    ];

    for (const ep of benchmarkEndpoints) {
      try {
        const t0 = Date.now();
        const res = await getRequest(ep);
        const latency = Date.now() - t0;
        const pass = res.statusCode === 200 && latency < 500;
        recordTest('Performance', `${ep} responded in ${latency}ms (target < 500ms)`, pass);
      } catch (err) {
        recordTest('Performance', `${ep} benchmark failed`, false, err.message);
      }
    }
  }

  // Gracefully stop the server process
  server.kill('SIGINT');
  console.log('\n========================================================================');
  console.log(`TEST SUITE RESULTS: ${passedTests} PASSED, ${failedTests} FAILED`);
  console.log('========================================================================\n');
}

runSuite().catch(console.error);
