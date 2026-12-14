import assert from 'node:assert/strict';
import worker from '../worker.js';
const get=env=>worker.fetch(new Request('https://example.test/health/version'),env).then(r=>r.json());
assert.equal((await get({JONAXI_TEST_MODE:'true'})).dashboardEstimateDisplay,'missing-distinct-01');
assert.equal((await get({})).dashboardEstimateDisplay,undefined);
console.log('Marqueur du correctif réservé à TEST.');
