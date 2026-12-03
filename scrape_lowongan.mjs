import fs from 'node:fs/promises';
import path from 'node:path';

const TARGET_PENDIDIKAN = (process.argv[2] || 'S-1 TEKNIK INFORMATIKA').toUpperCase();
const OUTPUT_DIR = process.cwd();
const OUT_TXT = path.join(OUTPUT_DIR, 'lowongan_s1_teknik_informatika_lengkap.txt');
const OUT_JSON = path.join(OUTPUT_DIR, 'lowongan_s1_teknik_informatika_lengkap.json');

const HEADERS = {
  Accept: '*/*',
  Origin: 'https://sscasn.bkn.go.id',
  Referer: 'https://sscasn.bkn.go.id/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
};

function formatRupiah(num) {
  if (num == null || Number.isNaN(Number(num))) return '-';
  return 'Rp ' + Number(num).toLocaleString('id-ID');
}

function matchesPendidikan(namaPendidikan, target) {
  if (!namaPendidikan) return false;
  const tokens = namaPendidikan
    .split('|')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  return tokens.some((t) => t === target || t === `D-IV/S-1 ${target.replace(/^S-1\s+/, '')}`);
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} saat mengambil ${url}`);
  }
  return res.json();
}

async function main() {
  console.log(`Mengambil daftar event SSCASN...`);
  const eventRes = await fetchJson('https://api-rekrutmen.bkn.go.id/portal/api/event');
  const events = eventRes.data || [];
  console.log(`Ditemukan ${events.length} event.`);

  const allMatches = [];
  const eventSummaries = [];

  for (const ev of events) {
    console.log(`Mengambil formasi untuk event: ${ev.nama_event} (${ev.event_id})...`);
    const spfRes = await fetchJson(`https://api-rekrutmen.bkn.go.id/portal/api/spf/${ev.event_id}`);
    const rows = Array.isArray(spfRes.data) ? spfRes.data : [];
    const matched = rows.filter((item) => matchesPendidikan(item.nama_pendidikan, TARGET_PENDIDIKAN));

    console.log(`  Total formasi: ${rows.length} | Cocok (${TARGET_PENDIDIKAN}): ${matched.length}`);
    eventSummaries.push({
      event_id: ev.event_id,
      nama_event: ev.nama_event,
      total_semua: rows.length,
      total_cocok: matched.length,
    });

    for (const item of matched) {
      allMatches.push({
        ...item,
        _event_nama: ev.nama_event,
      });
    }
  }

  // Group by instansi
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

  // Build TXT output
  const lines = [];
  lines.push(`DAFTAR LENGKAP LOWONGAN CASN 2026 - KUALIFIKASI: ${TARGET_PENDIDIKAN}`);
  lines.push(`Sumber   : Portal SSCASN (api-rekrutmen.bkn.go.id)`);
  lines.push(`Tanggal  : ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}`);
  lines.push(`Total    : ${allMatches.length} formasi (${totalKebutuhan} kebutuhan) di ${sortedInstansi.length} instansi`);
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
      lines.push(`  [${j + 1}] ${item.nama_jabatan || '-'} (${item.jabatan_kode || '-'})`);
      lines.push(`      Event         : ${item._event_nama || item.nama_event || '-'}`);
      lines.push(`      Pengadaan     : ${item.jenis_pengadaan || '-'} - ${item.jenis_formasi || '-'}`);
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

  await fs.writeFile(OUT_TXT, lines.join('\n'), 'utf8');
  await fs.writeFile(OUT_JSON, JSON.stringify(allMatches, null, 2), 'utf8');

  console.log(`\nSelesai!`);
  console.log(`- File TXT : ${OUT_TXT}`);
  console.log(`- File JSON: ${OUT_JSON}`);
  console.log(`- Total    : ${allMatches.length} formasi (${totalKebutuhan} kebutuhan) di ${sortedInstansi.length} instansi.`);
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
