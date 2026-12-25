/** لون العضو على بطاقات صفحة الراوتر («رتّب صفحتي»): إطار بلونه + تدرّج لأيقونتها */
import { shade } from './Cards';

export const tintEdge = (tint?: string) => (tint ? { borderColor: tint, borderWidth: 2 } : null);
export const tintGrad = (tint: string | undefined, def: readonly [string, string]): [string, string] => (tint ? [tint, shade(tint)] : [def[0], def[1]]);
