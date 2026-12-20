import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const read = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');
const source = stripTypeScriptTypes(read('recovery.ts')
  .replace(/^import .*;\n/m, '')
  .replace(/export async function/, 'async function')
  .replace(/import\.meta\.env/g, 'env'));
async function openRecovery({valid = true, tokens = true} = {}) {
  const status = {}, button = {}, calls = [];
  const form = {
    hidden: true, fields: {},
    querySelector: () => button, reset() { this.fields = {}; },
    addEventListener(_, handler) { this.submit = () => handler({preventDefault(){}}); },
  };
  const root = {querySelector: selector => selector === 'form' ? form : status};
  const context = vm.createContext({
    document: {querySelector: () => root},
    env: {VITE_SUPABASE_URL:'https://example.invalid', VITE_SUPABASE_PUBLISHABLE_KEY:'dummy'},
    createClient(_url, _key, options) {
      assert.equal(options.auth.persistSession, false);
      assert.equal(options.auth.detectSessionInUrl, false);
      assert.equal(options.auth.autoRefreshToken, false);
      assert.equal(options.auth.storageKey, 'finish-room-password-recovery');
      return {auth:{
        async setSession() { calls.push('verify'); return valid ? {data:{session:{}},error:null} : {data:{},error:{}}; },
        async updateUser({password}) { calls.push(password); return {error:null}; },
      }};
    },
    FormData: class {constructor(form) {this.fields=form.fields;} get(key){return this.fields[key];}},
  });
  const showRecovery = vm.runInContext(source + '\nshowRecovery;', context);
  await showRecovery(new URLSearchParams(tokens ? 'access_token=dummy&refresh_token=dummy' : ''));
  return {status, form, calls};
}

test('recovery dispatch removes the fragment and never starts the normal app', async () => {
  const route = read('entry.ts').replace(/import\(/g,'load(');
  const actions=[];
  vm.runInNewContext(route,{
    URLSearchParams, window:{location:{hash:'#type=recovery&access_token=dummy',pathname:'/'},history:{replaceState:()=>actions.push('strip')}},
    load: async name => {actions.push(name); return {showRecovery: params => actions.push(params.get('access_token'))};},
  });
  await Promise.resolve();
  assert.deepEqual(actions,['strip','./recovery','dummy']);
});
test('invalid or missing recovery sessions cannot set a password', async () => {
  for (const options of [{valid:false},{tokens:false}]) {
    const {form,status,calls}=await openRecovery(options);
    assert.equal(form.hidden,true);
    assert.match(status.textContent,/invalid/);
    assert.ok(calls.length<=1);
  }
});
test('a new password is submitted only for a validated recovery session and matching inputs', async () => {
  const {form,status,calls}=await openRecovery();
  assert.equal(form.hidden,false);
  form.fields={password:'new-example-password',confirm:'typo-password'};
  await form.submit();
  assert.deepEqual(calls,['verify']);
  form.fields.confirm=form.fields.password;
  await form.submit();
  assert.deepEqual(calls,['verify','new-example-password']);
  assert.equal(form.hidden,true);
  assert.match(status.textContent,/Password updated/);
});
