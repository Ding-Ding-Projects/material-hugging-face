import { startCoding } from '../coding/state';
import { startRemoteDriver } from '../remote/driver';
import { watchPulls } from './arrivals';
import { startBackups } from './backup';
import { startState } from './state';
import { startWatching } from './notices';
/** Starts everything of the Hugging Face side that runs while the app is open. */
export function startHub(): void { startState(); startBackups(); startWatching(); void watchPulls(); startCoding(); startRemoteDriver(); }
