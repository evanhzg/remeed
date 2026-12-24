const { withGradleProperties } = require('expo/config-plugins');

// Android caps what the app can save on the phone at 6 MB; past it, nothing more is kept. A full year
// of notes and readings takes more than 1: room for the years after.
const KEY = 'AsyncStorage_db_size_in_MB';

module.exports = (config) =>
  withGradleProperties(config, (c) => {
    c.modResults = [...c.modResults.filter((p) => p.key !== KEY), { type: 'property', key: KEY, value: '100' }];
    return c;
  });
