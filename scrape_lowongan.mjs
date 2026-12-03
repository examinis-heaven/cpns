import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const PDF_ONLY = args.includes('--pdf-only');
const rawTarget = (args.find((a) => !a.startsWith('--')) || 'S-1 TEKNIK INFORMATIKA').trim();
const TARGET_PENDIDIKAN = rawTarget.toUpperCase();

const FOLDER_NAME = rawTarget.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'output';
const SLUG = TARGET_PENDIDIKAN.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const BASE_DIR = process.cwd();
const OUTPUT_DIR = path.join(BASE_DIR, FOLDER_NAME);
const OUT_TXT = path.join(OUTPUT_DIR, `lowongan_${SLUG}_lengkap.txt`);
const OUT_JSON = path.join(OUTPUT_DIR, `lowongan_${SLUG}_lengkap.json`);
const OUT_HTML = path.join(OUTPUT_DIR, `lowongan_${SLUG}_lengkap.html`);
const OUT_PDF = path.join(OUTPUT_DIR, `lowongan_${SLUG}_lengkap.pdf`);
const TEMPLATE_PATH = path.join(BASE_DIR, 'template_laporan.html');

const HEADERS = {
  Accept: '*/*',
  Origin: 'https://sscasn.bkn.go.id',
  Referer: 'https://sscasn.bkn.go.id/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
};

function formatRupiah(num) {
  if (num == null || Number.isNaN(Number(num)) || Number(num) <= 0) return '-';
  return 'Rp ' + Number(num).toLocaleString('id-ID');
}

function formatRupiahCompact(num) {
  if (num == null || Number.isNaN(Number(num)) || Number(num) <= 0) return '-';
  const jt = Number(num) / 1_000_000;
  return `Rp ${jt.toFixed(1).replace('.', ',')} jt`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeEdu(str) {
  return String(str || '')
    .toUpperCase()
    .replace(/\bS[\s-]*1\b/g, 'S-1')
    .replace(/\bD[\s-]*4\b/g, 'D-IV')
    .replace(/\bD[\s-]*IV\b/g, 'D-IV')
    .replace(/\s*-\s*/g, ' ')
    .replace(/\bS\s+1\b/g, 'S-1')
    .replace(/\bD\s+IV\b/g, 'D-IV')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesPendidikan(namaPendidikan, target) {
  if (!namaPendidikan) return false;
  const normTarget = normalizeEdu(target);
  const tokens = namaPendidikan
    .split('|')
    .map((s) => normalizeEdu(s))
    .filter(Boolean);
  return tokens.some((t) => t === normTarget || t === `D-IV/S-1 ${normTarget.replace(/^S-1\s+/, '')}`);
}

function findBrowserExecutable() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  for (const exe of candidates) {
    if (fsSync.existsSync(exe)) return exe;
  }
  throw new Error('Tidak ditemukan Microsoft Edge atau Google Chrome untuk merender PDF.');
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} saat mengambil ${url}`);
  }
  return res.json();
}

function getBadgeClass(jenisFormasi) {
  const jf = (jenisFormasi || '').toUpperCase();
  if (jf.includes('TERBAIK')) return 'badge badge-terbaik';
  if (jf.includes('DISABILITAS')) return 'badge badge-disabilitas';
  if (jf.includes('PAPUA')) return 'badge badge-papua';
  return 'badge badge-umum';
}

function isSpecialRequirement(nama) {
  return /toefl|ielts|toeic|bahasa|skck|narkoba|napza|kesehatan|jasmani|rohani|akreditasi|tinggi badan|buta warna|sertifikat/i.test(
    nama || ''
  );
}

function detectLanguageRequirements(item) {
  const texts = [
    item.jobdesc || '',
    ...(Array.isArray(item.persyaratan) ? item.persyaratan.map((p) => p.nama || '') : []),
  ].join(' ');
  const matches = texts.match(/\b(toefl|ielts|toeic|ept)\b/gi);
  if (!matches) {
    return { butuh_toefl_ielts: false, syarat_bahasa: [], label_bahasa: null };
  }
  const unique = [...new Set(matches.map((m) => m.toUpperCase()))];
  return {
    butuh_toefl_ielts: true,
    syarat_bahasa: unique,
    label_bahasa: `BUTUH ${unique.join('/')}`,
  };
}

function highlightEducation(namaPendidikan, target) {
  if (!namaPendidikan) return '-';
  const normTarget = normalizeEdu(target);
  const tokens = namaPendidikan.split('|').map((s) => s.trim()).filter(Boolean);
  return tokens
    .map((t) => {
      const norm = normalizeEdu(t);
      if (norm === normTarget || norm === `D-IV/S-1 ${normTarget.replace(/^S-1\s+/, '')}`) {
        return `<span class="edu-match">${escapeHtml(t)}</span>`;
      }
      return escapeHtml(t);
    })
    .join(' | ');
}

function buildTxt(allMatches, eventSummaries, sortedInstansi, totalKebutuhan) {
  const totalToefl = allMatches.filter((m) => m._butuh_toefl_ielts).length;
  const lines = [];
  lines.push(`DAFTAR LENGKAP LOWONGAN CASN 2026 - KUALIFIKASI: ${TARGET_PENDIDIKAN}`);
  lines.push(`Sumber   : Portal SSCASN (api-rekrutmen.bkn.go.id)`);
  lines.push(`Tanggal  : ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}`);
  lines.push(`Total    : ${allMatches.length} formasi (${totalKebutuhan} kebutuhan) di ${sortedInstansi.length} instansi | Butuh TOEFL/IELTS: ${totalToefl} formasi`);
  lines.push('');
  lines.push('='.repeat(80));
  lines.push('RINGKASAN PER EVENT');
  lines.push('='.repeat(80));
  for (const es of eventSummaries) {
    lines.push(`- ${es.nama_event}: ${es.total_cocok} formasi cocok (dari ${es.total_semua} total formasi)`);
  }

  lines.push('');
  lines.push('='.repeat(80));
  lines.push('RINGKASAN PER INSTANSI');
  lines.push('='.repeat(80));
  sortedInstansi.forEach(([inst, group], idx) => {
    lines.push(
      `${String(idx + 1).padStart(2, ' ')}. ${inst} : ${group.items.length} formasi (${group.kebutuhan} kebutuhan)`
    );
  });

  lines.push('');
  lines.push('='.repeat(80));
  lines.push('DETAIL LENGKAP FORMASI PER INSTANSI');
  lines.push('='.repeat(80));

  sortedInstansi.forEach(([inst, group], idx) => {
    lines.push('');
    lines.push(`${idx + 1}. ${inst.toUpperCase()} (${group.items.length} Formasi | ${group.kebutuhan} Kebutuhan)`);
    lines.push('-'.repeat(80));

    group.items.forEach((item, j) => {
      const langTag = item._label_bahasa ? ` [${item._label_bahasa}]` : '';
      lines.push(`  [${j + 1}] ${item.nama_jabatan || '-'} (${item.jabatan_kode || '-'})${langTag}`);
      lines.push(`      Event         : ${item._event_nama || item.nama_event || '-'}`);
      lines.push(`      Pengadaan     : ${item.jenis_pengadaan || '-'} - ${item.jenis_formasi || '-'}`);
      if (item._label_bahasa) {
        lines.push(`      Label Bahasa  : ${item._label_bahasa}`);
      }
      lines.push(`      Lokasi        : ${item.lokasi_formasi || '-'}`);
      lines.push(`      Kebutuhan     : ${item.jumlah ?? '-'}`);
      lines.push(`      Usia          : ${item.usia_min ?? '-'} - ${item.usia_max ?? '-'} tahun`);
      lines.push(`      Gaji          : ${formatRupiah(item.penghasilan_min)} - ${formatRupiah(item.penghasilan_max)}`);
      lines.push(`      Pendidikan    : ${item.nama_pendidikan || '-'}`);
      if (item.jobdesc) {
        lines.push(`      Uraian Tugas  : ${item.jobdesc.replace(/\s+/g, ' ').trim()}`);
      }
      if (Array.isArray(item.persyaratan) && item.persyaratan.length > 0) {
        lines.push(`      Persyaratan   :`);
        item.persyaratan.forEach((p, k) => {
          const wajib = p.mandatory === 1 ? '[Wajib]' : '[Opsional]';
          lines.push(`        ${k + 1}. ${wajib} ${(p.nama || '').replace(/\s+/g, ' ').trim()}`);
        });
      }
      lines.push('');
    });
  });

  return lines.join('\n');
}

async function buildPdf(allMatches, sortedInstansi, totalKebutuhan, totalNasional) {
  const template = await fs.readFile(TEMPLATE_PATH, 'utf8');

  let globalMinSalary = Infinity;
  let globalMaxSalary = 0;
  const jabatanMap = new Map();

  for (const item of allMatches) {
    const sMin = Number(item.penghasilan_min);
    const sMax = Number(item.penghasilan_max);
    if (sMin > 0 && sMin < globalMinSalary) globalMinSalary = sMin;
    if (sMax > globalMaxSalary) globalMaxSalary = sMax;

    const jab = item.nama_jabatan || 'Lainnya';
    if (!jabatanMap.has(jab)) jabatanMap.set(jab, { formasi: 0, kebutuhan: 0 });
    const jg = jabatanMap.get(jab);
    jg.formasi += 1;
    jg.kebutuhan += Number(item.jumlah) || 0;
  }

  const salaryRangeText =
    globalMinSalary < Infinity && globalMaxSalary > 0
      ? `${formatRupiahCompact(globalMinSalary)} - ${formatRupiahCompact(globalMaxSalary)}`
      : '-';

  const summaryRows = sortedInstansi
    .map(([inst, group], idx) => {
      let minS = Infinity;
      let maxS = 0;
      let toeflCount = 0;
      const formasiSet = new Set();
      for (const it of group.items) {
        const s1 = Number(it.penghasilan_min);
        const s2 = Number(it.penghasilan_max);
        if (s1 > 0 && s1 < minS) minS = s1;
        if (s2 > maxS) maxS = s2;
        if (it.jenis_formasi) formasiSet.add(it.jenis_formasi);
        if (it._butuh_toefl_ielts) toeflCount += 1;
      }
      const sRange = minS < Infinity && maxS > 0 ? `${formatRupiahCompact(minS)} - ${formatRupiahCompact(maxS)}` : '-';
      const langCell = toeflCount > 0 ? `<span class="badge badge-bahasa">${toeflCount} TOEFL/IELTS</span>` : '-';
      return `
      <tr>
        <td class="num">${idx + 1}</td>
        <td><strong>${escapeHtml(inst)}</strong></td>
        <td class="num">${group.items.length.toLocaleString('id-ID')}</td>
        <td class="num">${group.kebutuhan.toLocaleString('id-ID')}</td>
        <td>${escapeHtml(sRange)}</td>
        <td>${escapeHtml([...formasiSet].join(', '))}</td>
        <td>${langCell}</td>
      </tr>`;
    })
    .join('\n');

  const topJabatan = [...jabatanMap.entries()]
    .sort((a, b) => b[1].kebutuhan - a[1].kebutuhan)
    .slice(0, 15);

  const jabatanRows = topJabatan
    .map(
      ([jab, stat], idx) => `
      <tr>
        <td class="num">${idx + 1}</td>
        <td>${escapeHtml(jab)}</td>
        <td class="num">${stat.formasi.toLocaleString('id-ID')}</td>
        <td class="num">${stat.kebutuhan.toLocaleString('id-ID')}</td>
      </tr>`
    )
    .join('\n');

  const instansiSections = sortedInstansi
    .map(([inst, group], idx) => {
      const cards = group.items
        .map((item, j) => {
          const jenisFormasi = item.jenis_formasi || 'UMUM';
          const badgeClass = getBadgeClass(jenisFormasi);
          const reqItems = Array.isArray(item.persyaratan)
            ? item.persyaratan
                .map((p) => {
                  const tag = p.mandatory === 1 ? '[Wajib]' : '[Opsional]';
                  const text = (p.nama || '').replace(/\s+/g, ' ').trim();
                  const cls = isSpecialRequirement(text) ? ' class="req-special"' : '';
                  return `<li${cls}><strong>${tag}</strong> ${escapeHtml(text)}</li>`;
                })
                .join('')
            : '';

          return `
          <div class="card">
            <div class="card-header">
              <div class="card-title">
                ${j + 1}. ${escapeHtml(item.nama_jabatan || '-')}
                <span class="card-code">(${escapeHtml(item.jabatan_kode || '-')})</span>
              </div>
              <div class="badges">
                ${item._label_bahasa ? `<span class="badge badge-bahasa">${escapeHtml(item._label_bahasa)}</span>` : ''}
                <span class="${badgeClass}">${escapeHtml(item.jenis_pengadaan || 'CPNS')} - ${escapeHtml(jenisFormasi)}</span>
                <span class="badge badge-kuota">${escapeHtml(item.jumlah ?? 0)} Kuota</span>
              </div>
            </div>
            <div class="info-strip">
              <div>
                <span class="info-label">Lokasi / Unit Kerja</span>
                <span class="info-val">${escapeHtml(item.lokasi_formasi || '-')}</span>
              </div>
              <div>
                <span class="info-label">Estimasi Gaji</span>
                <span class="info-val">${escapeHtml(formatRupiah(item.penghasilan_min))} - ${escapeHtml(formatRupiah(item.penghasilan_max))}</span>
              </div>
              <div>
                <span class="info-label">Rentang Usia</span>
                <span class="info-val">${escapeHtml(item.usia_min ?? '-')} - ${escapeHtml(item.usia_max ?? '-')} th</span>
              </div>
            </div>
            <div class="sub-row"><strong>Pendidikan:</strong> ${highlightEducation(item.nama_pendidikan, TARGET_PENDIDIKAN)}</div>
            ${
              item.jobdesc
                ? `<div class="sub-row"><strong>Uraian Tugas:</strong> ${escapeHtml(item.jobdesc.replace(/\s+/g, ' ').trim())}</div>`
                : ''
            }
            ${
              reqItems
                ? `<div class="req-box"><strong>Persyaratan Dokumen:</strong><ul>${reqItems}</ul></div>`
                : ''
            }
          </div>`;
        })
        .join('\n');

      return `
      <div class="instansi-section">
        <div class="instansi-banner">
          <div class="inst-name">${idx + 1}. ${escapeHtml(inst)}</div>
          <div class="inst-stats">${group.items.length} Formasi &bull; ${group.kebutuhan.toLocaleString('id-ID')} Kebutuhan</div>
        </div>
        ${cards}
      </div>`;
    })
    .join('\n');

  const totalToeflIelts = allMatches.filter((m) => m._butuh_toefl_ielts).length;

  const html = template
    .replaceAll('{{TITLE}}', 'Daftar Formasi CASN 2026')
    .replaceAll('{{TARGET_PENDIDIKAN}}', escapeHtml(TARGET_PENDIDIKAN))
    .replaceAll('{{GENERATED_AT}}', escapeHtml(new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })))
    .replaceAll('{{TOTAL_FORMASI}}', allMatches.length.toLocaleString('id-ID'))
    .replaceAll('{{TOTAL_NASIONAL}}', totalNasional.toLocaleString('id-ID'))
    .replaceAll('{{TOTAL_KEBUTUHAN}}', totalKebutuhan.toLocaleString('id-ID'))
    .replaceAll('{{TOTAL_INSTANSI}}', sortedInstansi.length.toLocaleString('id-ID'))
    .replaceAll('{{TOTAL_TOEFL_IELTS}}', totalToeflIelts.toLocaleString('id-ID'))
    .replaceAll('{{SALARY_RANGE}}', escapeHtml(salaryRangeText))
    .replace('{{SUMMARY_ROWS}}', summaryRows)
    .replace('{{JABATAN_ROWS}}', jabatanRows)
    .replace('{{INSTANSI_SECTIONS}}', instansiSections);

  await fs.writeFile(OUT_HTML, html, 'utf8');

  const browserExe = findBrowserExecutable();
  const fileUrl = `file:///${OUT_HTML.replace(/\\/g, '/')}`;

  execFileSync(
    browserExe,
    ['--headless', '--disable-gpu', '--no-sandbox', '--log-level=3', `--print-to-pdf=${OUT_PDF}`, fileUrl],
    { stdio: 'pipe' }
  );

  await fs.unlink(OUT_HTML).catch(() => {});
}

async function main() {
  let allMatches = [];
  let eventSummaries = [];
  let totalNasional = 0;

  if (PDF_ONLY) {
    console.log(`Mode --pdf-only: membaca ${OUT_JSON}...`);
    const raw = await fs.readFile(OUT_JSON, 'utf8');
    allMatches = JSON.parse(raw);
    totalNasional = allMatches.length;
  } else {
    console.log(`Mengambil daftar event SSCASN...`);
    const eventRes = await fetchJson('https://api-rekrutmen.bkn.go.id/portal/api/event');
    const events = eventRes.data || [];
    console.log(`Ditemukan ${events.length} event.`);

    for (const ev of events) {
      console.log(`Mengambil formasi untuk event: ${ev.nama_event} (${ev.event_id})...`);
      const spfRes = await fetchJson(`https://api-rekrutmen.bkn.go.id/portal/api/spf/${ev.event_id}`);
      const rows = Array.isArray(spfRes.data) ? spfRes.data : [];
      totalNasional += rows.length;
      const matched = rows.filter((item) => matchesPendidikan(item.nama_pendidikan, TARGET_PENDIDIKAN));

      console.log(`  Total formasi: ${rows.length} | Cocok (${TARGET_PENDIDIKAN}): ${matched.length}`);
      eventSummaries.push({
        event_id: ev.event_id,
        nama_event: ev.nama_event,
        total_semua: rows.length,
        total_cocok: matched.length,
      });

      for (const item of matched) {
        const langInfo = detectLanguageRequirements(item);
        allMatches.push({
          ...item,
          _event_nama: ev.nama_event,
          _butuh_toefl_ielts: langInfo.butuh_toefl_ielts,
          _syarat_bahasa: langInfo.syarat_bahasa,
          _label_bahasa: langInfo.label_bahasa,
        });
      }
    }
  }

  const byInstansi = new Map();
  let totalKebutuhan = 0;
  for (const item of allMatches) {
    const inst = item.instansi || 'Tanpa Instansi';
    if (!byInstansi.has(inst)) {
      byInstansi.set(inst, { items: [], kebutuhan: 0 });
    }
    const group = byInstansi.get(inst);
    group.items.push(item);
    const jml = Number(item.jumlah) || 0;
    group.kebutuhan += jml;
    totalKebutuhan += jml;
  }
  const sortedInstansi = [...byInstansi.entries()].sort((a, b) => a[0].localeCompare(b[0], 'id'));

  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  if (!PDF_ONLY) {
    const txtContent = buildTxt(allMatches, eventSummaries, sortedInstansi, totalKebutuhan);
    await fs.writeFile(OUT_TXT, txtContent, 'utf8');
    await fs.writeFile(OUT_JSON, JSON.stringify(allMatches, null, 2), 'utf8');
  }

  console.log(`Merender PDF menggunakan template_laporan.html...`);
  await buildPdf(allMatches, sortedInstansi, totalKebutuhan, totalNasional);

  console.log(`\nSelesai!`);
  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  if (!PDF_ONLY) {
    console.log(`- File TXT : ${OUT_TXT}`);
    console.log(`- File JSON: ${OUT_JSON}`);
  }
  console.log(`- File PDF : ${OUT_PDF}`);
  console.log(`- Total    : ${allMatches.length} formasi (${totalKebutuhan} kebutuhan) di ${sortedInstansi.length} instansi.`);
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
