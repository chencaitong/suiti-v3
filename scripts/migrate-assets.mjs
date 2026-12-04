import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const SOURCE_DIST = process.env.SUITI_LEGACY_DIST || path.resolve(import.meta.dirname, '../../suiti-study-site/dist');
const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const MOBILE_PUBLIC = path.join(ROOT, 'apps/mobile/public');

// Exact 14-chapter classification matching 章节练习Word directory structure
const CATEGORIES = [
  { id: '01-intro', code: '01', name: '绪论', shortName: '绪论', color: '#475569', desc: '解剖学方位术语与总论' },
  { id: '02-basic-tissue', code: '02', name: '基本组织', shortName: '基本组织', color: '#0d9488', desc: '上皮、结缔、肌与神经组织' },
  { id: '03-locomotor', code: '03', name: '运动系统', shortName: '运动系统', color: '#2563eb', desc: '骨学、关节学与肌学' },
  { id: '04-digestive', code: '04', name: '消化系统', shortName: '消化系统', color: '#d97706', desc: '消化管与消化腺' },
  { id: '06-respiratory', code: '06', name: '呼吸系统', shortName: '呼吸系统', color: '#0284c7', desc: '呼吸道与肺' },
  { id: '07-urinary', code: '07', name: '泌尿系统', shortName: '泌尿系统', color: '#0891b2', desc: '肾、输尿管、膀胱与尿道' },
  { id: '08-male-repro', code: '08', name: '男性生殖系统', shortName: '男性生殖', color: '#4f46e5', desc: '内生殖器与外生殖器' },
  { id: '09-female-repro', code: '09', name: '女性生殖系统', shortName: '女性生殖', color: '#db2777', desc: '卵巢、输卵管、子宫与阴道' },
  { id: '10-peritoneum', code: '10', name: '腹膜', shortName: '腹膜', color: '#65a30d', desc: '腹膜腔、网膜与系膜' },
  { id: '12-cardiovascular', code: '12', name: '心血管系统', shortName: '心血管', color: '#dc2626', desc: '心、动脉、毛细血管与静脉' },
  { id: '13-lymphatic', code: '13', name: '淋巴系统', shortName: '淋巴系统', color: '#059669', desc: '淋巴管道、淋巴结与脾' },
  { id: '14-nervous', code: '14', name: '神经系统', shortName: '神经系统', color: '#7c3aed', desc: '概述、中枢、周围与传导通路' },
  { id: '15-endocrine', code: '15', name: '内分泌系统', shortName: '内分泌', color: '#ea580c', desc: '垂体、甲状腺、肾上腺等' },
  { id: '16-sensory', code: '16', name: '感觉器官', shortName: '感觉器官', color: '#9333ea', desc: '视器与前庭蜗器' },
];

const CATEGORY_ID_BY_NAME = Object.fromEntries(CATEGORIES.map((c) => [c.name, c.id]));

// 01_绪论 questions (anatomical orientation terms)
const INTRO_KEYS = new Set(['1:34', '1:128', '2:60']);

// Bank 1 basic tissue IDs (excluding 34 and 128 which are in 01_绪论)
const B1_BASIC_TISSUE_IDS = new Set([
  1, 2, 4, 6, 9, 11, 12, 32, 38,
  52, 53, 61, 62, 88, 94, 99, 101, 103, 104,
  109, 112, 114, 115, 116, 117, 120, 124, 131,
  132, 134, 135, 151, 154, 156, 165, 166, 167, 171,
  172, 173, 174, 175, 180, 181, 182, 185, 187,
]);

const B3_CHAPTER_MAP = {
  '基本组织': '基本组织',
  '呼吸系统': '呼吸系统',
  '泌尿系统': '泌尿系统',
  '男性生殖系统': '男性生殖系统',
  '女性生殖系统': '女性生殖系统',
  '心血管系统': '心血管系统',
  '淋巴系统': '淋巴系统',
  '神经系统': '神经系统',
  '内分泌系统': '内分泌系统',
  '感觉器官': '感觉器官',
  '腹膜': '腹膜',
};

function detectSubchapter(q) {
  const doc = Array.isArray(q.provenance)
    ? q.provenance[0]?.document || ''
    : q.provenance?.document || '';
  if (doc.includes('神经系统概述')) return '神经系统概述';
  if (doc.includes('中枢神经系统')) return '中枢神经系统';
  if (doc.includes('周围神经系统')) return '周围神经系统';
  if (doc.includes('神经系统传导通路')) return '神经系统传导通路';
  if (doc.includes('视器')) return '视器';
  if (doc.includes('前庭蜗器')) return '前庭蜗器';
  return undefined;
}

// Verified medical corrections from full 1177-question audit (人卫第9版《系统解剖学》《组织学与胚胎学》)
function applyMedicalFixes(item) {
  if (item.key === '3:24') {
    item.correct = [1, 4]; // BE (平滑肌不含肌原纤维，A错误)
    item.explanation =
      '三种肌纤维表面均包有基膜（B对），收缩均依赖钙离子触发（E对）。仅骨骼肌纤维和心肌纤维含肌原纤维，平滑肌纤维不含肌原纤维（A错）；平滑肌线粒体较少且无横纹（C、D错）。故正确选项为 B、E。';
  } else if (item.key === '3:315') {
    item.correct = [3]; // D (排卵前36～48小时)
    item.explanation =
      '依据人卫第9版《组织学与胚胎学》，初级卵母细胞在排卵前36～48小时恢复并完成第一次减数分裂，形成一个次级卵母细胞和一个第一极体。故正确选项为 D。';
  } else if (item.key === '3:145') {
    item.reference =
      '锁骨中线：肺下界第6肋，胸膜下界第8肋；\n腋中线：肺下界第8肋，胸膜下界第10肋；\n肩胛线：肺下界第10肋，胸膜下界第11肋；\n后正中线：肺下界平第10胸椎棘突，胸膜下界平第12胸椎棘突。';
  } else if (item.key === '3:356' && Array.isArray(item.options)) {
    item.options = item.options.map((o) => o.replace('房室外交点', '房室交点'));
  }
  return item;
}

function loadLegacyBank(filename, globalKey) {
  const code = fs.readFileSync(path.join(SOURCE_DIST, filename), 'utf8');
  const ctx = { window: {} };
  vm.runInNewContext(code, ctx);
  const arr = ctx.window[globalKey];
  if (!Array.isArray(arr)) throw new Error(`Expected array for ${globalKey} in ${filename}`);
  return arr;
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) count += copyDir(s, d);
    else {
      fs.copyFileSync(s, d);
      count++;
    }
  }
  return count;
}

function main() {
  const b1 = loadLegacyBank('bank.js', 'QUESTION_BANK');
  const b2 = loadLegacyBank('bank2.js', 'QUESTION_BANK_2');
  const b3 = loadLegacyBank('bank3.js', 'QUESTION_BANK_3');

  const questions = [];
  const normalizeItem = (q, bankId, categoryName) => {
    const key = `${bankId}:${q.id}`;
    const finalCat = INTRO_KEYS.has(key) ? '绪论' : categoryName;
    const categoryId = CATEGORY_ID_BY_NAME[finalCat];
    if (!categoryId) throw new Error(`Unknown category: ${finalCat}`);
    const subchapter = detectSubchapter(q);
    return applyMedicalFixes({
      ...q,
      bankId,
      key,
      category: finalCat,
      categoryId,
      ...(subchapter ? { subchapter } : {}),
    });
  };

  for (const q of b1) {
    const cat = B1_BASIC_TISSUE_IDS.has(q.id) ? '基本组织' : '消化系统';
    questions.push(normalizeItem(q, '1', cat));
  }
  for (const q of b2) {
    questions.push(normalizeItem(q, '2', '运动系统'));
  }
  for (const q of b3) {
    const cat = B3_CHAPTER_MAP[q.chapter];
    if (!cat) throw new Error(`Unmapped bank3 chapter: ${q.chapter}`);
    questions.push(normalizeItem(q, '3', cat));
  }

  const figCount = copyDir(path.join(SOURCE_DIST, 'fig'), path.join(MOBILE_PUBLIC, 'fig'));
  const origCount = copyDir(path.join(SOURCE_DIST, 'original'), path.join(MOBILE_PUBLIC, 'original'));

  const categorySummary = CATEGORIES.map((c) => {
    const items = questions.filter((q) => q.categoryId === c.id);
    const byType = {};
    const subMap = {};
    for (const q of items) {
      byType[q.type] = (byType[q.type] || 0) + 1;
      if (q.subchapter) subMap[q.subchapter] = (subMap[q.subchapter] || 0) + 1;
    }
    const subchapters = Object.entries(subMap).map(([name, count]) => ({ name, count }));
    return { ...c, count: items.length, byType, subchapters };
  });

  const bankDir = path.join(MOBILE_PUBLIC, 'banks');
  fs.mkdirSync(bankDir, { recursive: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const manifest = {
    version: 3.1,
    total: questions.length,
    categories: categorySummary,
    banks: [
      { id: '1', name: '基本组织与消化', count: b1.length },
      { id: '2', name: '运动系统', count: b2.length },
      { id: '3', name: '新增章节练习', count: b3.length },
    ],
  };

  fs.writeFileSync(path.join(bankDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  fs.writeFileSync(path.join(bankDir, 'questions.json'), JSON.stringify(questions), 'utf8');
  fs.writeFileSync(
    path.join(DATA_DIR, 'classified-questions.json'),
    JSON.stringify({ ...manifest, questions }, null, 2),
    'utf8'
  );

  if (questions.length !== 1177) throw new Error(`Expected 1177 questions, got ${questions.length}`);
  console.log(`Migration v3.1 OK: ${questions.length} questions, ${CATEGORIES.length} chapters, ${figCount} fig + ${origCount} original images.`);
  for (const c of categorySummary) {
    const subStr = c.subchapters.length ? ' -> ' + c.subchapters.map((s) => `${s.name}(${s.count})`).join(', ') : '';
    console.log(`  ${c.code}_${c.name}: ${c.count}${subStr}`);
  }
}

main();
