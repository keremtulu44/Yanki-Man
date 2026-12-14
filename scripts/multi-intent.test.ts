import assert from 'node:assert/strict';
import { explicitFeatureIntent, splitIndependentIntents } from '../lib/multi-intent';

assert.equal(explicitFeatureIntent('10 dk sonra su içmeyi hatırlat'), 'reminder');
assert.equal(explicitFeatureIntent('hatırlatma kur: 10 dk sonra su'), 'reminder');
assert.equal(explicitFeatureIntent('rutin oluştur: her sabah hava'), 'routine');
assert.equal(explicitFeatureIntent('doları takip et'), 'observer');
assert.equal(explicitFeatureIntent('notlarıma bak'), 'record');
assert.equal(explicitFeatureIntent('araştır güneş enerjisi'), 'research');
assert.deepEqual(splitIndependentIntents('10 dk sonra su içmeyi hatırlat ve market notu ekle'), ['10 dk sonra su içmeyi hatırlat', 'market notu ekle']);
assert.deepEqual(splitIndependentIntents('her sabah 08:00 rutin oluştur, ayrıca doları takip et'), ['her sabah 08:00 rutin oluştur', 'doları takip et']);
assert.deepEqual(splitIndependentIntents('10 dk sonra su ve ilaç hatırlat ve notlarıma bak'), ['10 dk sonra su ve ilaç hatırlat', 'notlarıma bak']);
assert.deepEqual(splitIndependentIntents('notlarıma bak; bir de doları takip et ve rutin oluştur'), ['notlarıma bak', 'doları takip et', 'rutin oluştur']);
assert.equal(splitIndependentIntents('10 dk sonra su ve ilaç hatırlat'), null, 'a subject containing ve is never split');
assert.equal(splitIndependentIntents('hatırlatma kur: su ve ilaç'), null);
assert.equal(splitIndependentIntents('notlarıma bak ve bugün nasılsın'), null, 'an unclassified ambiguous clause remains whole');
assert.equal(splitIndependentIntents('notlarıma bak ve doları takip et ve rutin oluştur ve araştır güneş ve 10 dk sonra su hatırlat'), null, 'more than four explicit clauses must not be partially split');
console.log('✓ multi-intent: independent features, ambiguous subjects and four-clause limit');
