/**
 * صيغة كلمة الدخول من config.js صفحة الراوتر نفسها (٢٩ نوفمبر — Olax KF110، ملف «مو مدعوم؟»):
 * service.js في كل واجهات ZTE/goform يختار الصيغة من config.js:
 *   WEB_ATTR_IF_SUPPORT_SHA256 = "2" ← sha256(sha256(كلمة)+LD) · "1" ← sha256(base64(كلمة)) · غيره ← base64(كلمة)
 *   PASSWORD_ENCODE: false (وبدون SHA256) ← الكلمة كما هي
 * قبل: نرش الصيغ بالترتيب (sha أول) — Olax (base64، ٥ محاولات بس) ينقفل قبل ما نوصل لصيغته.
 */
export type ZteHint = { names: string[]; src: string } | null;

export function zteLoginHint(configJs: string): ZteHint {
  if (!configJs || configJs.length < 50) return null;
  const sha = configJs.match(/WEB_ATTR_IF_SUPPORT_SHA256\s*[:=]\s*["']?(\d)["']?/)?.[1];
  const enc = configJs.match(/PASSWORD_ENCODE\s*[:=]\s*(true|false|["']?[01]["']?)/)?.[1];
  if (sha === '2') return { names: ['sha2(sha2(pw)+LD)'], src: 'SHA256=2' };
  if (sha === '1') return { names: ['sha2(b64).up', 'sha2(b64).lo'], src: 'SHA256=1' };
  if (sha === '0' || enc) {
    const on = !enc || /true|1/.test(enc);
    return on ? { names: ['b64(pw)'], src: sha ? 'SHA256=0' : 'PASSWORD_ENCODE' } : { names: ['plain'], src: 'PASSWORD_ENCODE=false' };
  }
  return null;
}

/**
 * service.js: الدخول باسم مستخدم؟ (G5C نسخة Ooredoo، ١٩ ديسمبر):
 *   goformId:"LOGIN_MULTI_USER", user, password — بدل goformId:"LOGIN". الأمر القديم يرد {"result":"failure"} وما ينقص العدّاد.
 */
export const zteMultiUserPage = (serviceJs: string): boolean =>
  /goformId\s*[:=]\s*["']LOGIN_MULTI_USER["']/.test(serviceJs) && !/goformId\s*[:=]\s*["']LOGIN["']/.test(serviceJs);

/** يقدّم الصيغ اللي تقولها الصفحة (بنفس ترتيبها) ويخلي الباقي وراها */
export function orderByHint<T extends { name: string }>(list: T[], hint: ZteHint): T[] {
  if (!hint) return list;
  const first = hint.names.map(n => list.find(c => c.name === n)).filter((c): c is T => !!c);
  return [...first, ...list.filter(c => !first.includes(c))];
}
