import assert from 'node:assert/strict';
import { safeWebUrl } from '../lib/safe-link';
import { extractSources } from '../lib/research-map';
assert.equal(safeWebUrl('https://example.org/a'), 'https://example.org/a');
for (const unsafe of ['intent://example.org', 'javascript:alert(1)', 'tel:1234', 'file:///etc/passwd', 'https://user:pass@example.org', 'https://example.org/\nfoo', 'http://127.0.0.1', 'http://192.168.1.2', 'http://169.254.1.2', 'http://localhost', 'http://device.local', 'http://internal']) assert.equal(safeWebUrl(unsafe), null);
assert.deepEqual(extractSources('https://user:pass@example.org/a https://example.org/b'), ['https://example.org/b']);
console.log('✓ untrusted links allow only credential-free HTTP(S) URLs');
