/** «حجب التطبيقات» تحت قفل راوتر واحد (routerWrite) عشان ما يتداخل مع أمر ثاني. المنطق في utils/appBlockCore */
import type { RouterExtras } from '../drivers/types';
import type { SavedRouter } from '../store/routers';
import { routerWrite } from '../store/sessions';
import { enableFilter, saveBlocks, UrlBlock } from '../utils/appBlockCore';

export const saveAppBlocks = (r: SavedRouter, make: (cur: UrlBlock[], ex: RouterExtras) => UrlBlock[]) =>
  routerWrite(r, d => saveBlocks(d, make), { label: 'حجب التطبيقات' });
export const turnOnFilter = (r: SavedRouter) => routerWrite(r, d => enableFilter(d), { label: 'تشغيل فلتر المواقع' });
