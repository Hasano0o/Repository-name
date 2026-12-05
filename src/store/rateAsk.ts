/** تخزين حالة «قيّم Bandly» (bandly.rateAsk) — المنطق في utils/rateAsk.ts */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RateState, addWin, asked, parseRate, shouldAsk } from '../utils/rateAsk';

const KEY = 'bandly.rateAsk';
const get = async (): Promise<RateState> => parseRate(await AsyncStorage.getItem(KEY).catch(() => null), Date.now());
const put = (st: RateState) => AsyncStorage.setItem(KEY, JSON.stringify(st)).catch(() => {});

/** نجاح حقيقي (تثبيت انقبل والإشارة تحسّنت). */
export async function noteWin(): Promise<void> { await put(addWin(await get())); }
export async function rateDue(): Promise<boolean> { return shouldAsk(await get(), Date.now()); }
export async function rateSeen(rated: boolean): Promise<void> { await put(asked(await get(), Date.now(), rated)); }
