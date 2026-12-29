import { watchPulls } from './arrivals';
import { startState } from './state';
import { startWatching } from './notices';
/** Starts everything of the Hugging Face side that runs while the app is open. */
export function startHub(): void { startState(); startWatching(); void watchPulls(); }
