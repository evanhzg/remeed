import { type AccountPrefs } from './accountPrefs';
import { useNavPrefs } from './navPrefsStore';
import { usePrefs } from './prefs';
import { useWriting } from './writingPrefs';

/** This device's choices, as the account keeps them (lib/accountPrefs.ts). */
export function readPrefs(): AccountPrefs {
  const n = useNavPrefs.getState();
  return {
    tabs: n.tabs,
    topics: n.topics,
    stockList: n.stockList,
    stockSort: n.stockSort,
    setupDone: n.setupDone,
    theme: usePrefs.getState().theme,
    capitalize: useWriting.getState().capitalize,
  };
}

export function applyPrefs(p: AccountPrefs) {
  const { theme, capitalize, ...nav } = p;
  useNavPrefs.setState(nav);
  if (usePrefs.getState().theme !== theme) usePrefs.getState().setTheme(theme);
  if (useWriting.getState().capitalize !== capitalize) useWriting.setState({ capitalize });
}
