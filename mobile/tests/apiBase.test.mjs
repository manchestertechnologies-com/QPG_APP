import test from 'node:test';
import assert from 'node:assert/strict';
import { apiBase } from '../src/utils/apiBase.js';

test('apiBase: the address the requests are built on', () => {
    assert.equal(apiBase('https://api.example.com'), 'https://api.example.com');
    assert.equal(apiBase('https://api.example.com/'), 'https://api.example.com');
    assert.equal(apiBase('https://api.example.com/api'), 'https://api.example.com');
    assert.equal(apiBase('https://api.example.com/api/'), 'https://api.example.com');
    assert.equal(apiBase(' https://api.example.com/API '), 'https://api.example.com');
    assert.equal(apiBase('https://api.example.com/apis'), 'https://api.example.com/apis');
    assert.equal(apiBase(''), '');
    assert.equal(apiBase(undefined), '');
});
