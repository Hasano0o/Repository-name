/**
 * سبب رفض /UserLogin — من app.js (NR5103EV2، ٢٧ ديسمبر) fnFailure: يقارن responseJSON.result بالنص، وكلها 401:
 * «Invalid Username or Password» · «Locked User» (replyMsg «…=<ثواني>») · «Duplicated login» · «Maxium number of login account has reached».
 */
export function zxLoginFail(j: any): { kind: 'password' | 'locked' | 'busy' | 'other'; secs?: number } {
  const res = String(j?.result ?? '');
  if (/locked user/i.test(res)) {
    const secs = parseInt(String(j?.replyMsg ?? j?.ReplyMsg ?? '').split('=')[1] ?? '', 10);
    return { kind: 'locked', secs: secs > 0 ? secs : undefined };
  }
  if (/duplicated login|number of login account/i.test(res)) return { kind: 'busy' };
  if (/invalid username or password/i.test(res)) return { kind: 'password' };
  return { kind: 'other' };
}
