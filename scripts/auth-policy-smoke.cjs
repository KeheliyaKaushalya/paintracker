// Independent dependency-light smoke test: runs actual TypeScript policy code with Node asserts.
// Requires Node.js 22.13+ with built-in TypeScript stripping. No browser or backend required.
const { stripTypeScriptTypes } = require('node:module');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'paintracker-auth-'));
const root=path.resolve(__dirname,'..');
async function main() {
try {
  for (const rel of ['src/domain/clinical/constants.ts', 'src/features/auth/accountPolicy.ts']) {
    const output = path.join(tmp, rel.replace(/\.ts$/, '.mjs'));
    fs.mkdirSync(path.dirname(output), { recursive: true });
    const source = fs.readFileSync(path.join(root, rel), 'utf8');
    // Node ESM requires explicit file extensions; only the temporary copy is changed.
    const code = stripTypeScriptTypes(source).replace(/(['"])(\.\.\/\.\.\/domain\/clinical\/constants)\1/g, '$1$2.mjs$1');
    fs.writeFileSync(output, code);
  }
  const p = await import(pathToFileURL(path.join(tmp, 'src/features/auth/accountPolicy.mjs')).href);
  const c = await import(pathToFileURL(path.join(tmp, 'src/domain/clinical/constants.mjs')).href);
  const cases=[
    ['minimum length',()=>assert.equal(p.validatePassword('x'.repeat(c.MIN_PASSWORD_LENGTH-1),'x'.repeat(c.MIN_PASSWORD_LENGTH-1)),`Use at least ${c.MIN_PASSWORD_LENGTH} characters.`)],
    ['valid password',()=>assert.equal(p.validatePassword('x'.repeat(c.MIN_PASSWORD_LENGTH),'x'.repeat(c.MIN_PASSWORD_LENGTH)),null)],
    ['matching confirmation',()=>assert.equal(p.validatePassword('a-long-password','different-password'),'The two passwords do not match.')],
    ['byte cap',()=>assert.match(p.validatePassword('😀'.repeat(19),'😀'.repeat(19)),/72 UTF-8/)],
    ['invite hash',()=>assert.deepEqual(p.readPasswordLink('#token_hash=abc&type=invite',''),{type:'invite',token:'abc'})],
    ['recovery hash',()=>assert.deepEqual(p.readPasswordLink('','?token_hash=abc&type=recovery'),{type:'recovery',token:'abc'})],
    ['malformed access token rejected',()=>assert.equal(p.readPasswordLink('#access_token=abc&refresh_token=def&type=recovery',''),null)],
    ['default recovery fragment',()=>assert.deepEqual(p.readPasswordLink('#access_token=abc.def.sig&refresh_token=xyz&type=recovery',''),{type:'recovery',accessToken:'abc.def.sig'})],
    ['default invite fragment',()=>assert.deepEqual(p.readPasswordLink('#access_token=abc.def.sig&refresh_token=xyz&type=invite',''),{type:'invite',accessToken:'abc.def.sig'})],
    ['query bearer rejected',()=>assert.equal(p.readPasswordLink('','?access_token=abc.def.sig&refresh_token=xyz&type=recovery'),null)],
    ['mixed link rejected',()=>assert.equal(p.readPasswordLink('#access_token=abc.def.sig&refresh_token=xyz&token_hash=abc&type=recovery',''),null)],
    ['duplicate type rejected',()=>assert.equal(p.readPasswordLink('#access_token=abc.def.sig&refresh_token=xyz&type=recovery&type=invite',''),null)],
    ['missing refresh field rejected',()=>assert.equal(p.readPasswordLink('#access_token=abc.def.sig&type=recovery',''),null)],
    ['verified email claims',()=>{const id='11111111-1111-4111-8111-111111111111';const jwt=(methods)=>`header.${Buffer.from(JSON.stringify({sub:id,session_id:id,exp:100,amr:methods.map(method=>({method}))})).toString('base64url')}.sig`;assert.equal(p.isVerifiedEmailSession(jwt(['otp']),id,1000),true);assert.equal(p.isVerifiedEmailSession(jwt(['password']),id,1000),false);assert.equal(p.isVerifiedEmailSession(jwt(['otp','password']),id,1000),false);assert.equal(p.isVerifiedEmailSession(jwt(['otp']),'other',1000),false);assert.equal(p.isVerifiedEmailSession(jwt(['otp']),id,100000),false);}],
    ['other link type rejected',()=>assert.equal(p.readPasswordLink('#token_hash=abc&type=magiclink',''),null)],
    ['error link rejected',()=>assert.equal(p.readPasswordLink('#token_hash=abc&type=recovery','?error_code=otp_expired'),null)],
    ['enumeration-safe login errors',()=>assert.equal(p.readableAuthError({code:'email_not_confirmed'}),p.readableAuthError({code:'invalid_credentials'}))],
    ['banned login error same',()=>assert.equal(p.readableAuthError({code:'user_banned'}),p.readableAuthError({code:'invalid_credentials'}))],
    ['idle boundary',()=>{assert.equal(p.expired(0,0,p.IDLE_MS-1),false);assert.equal(p.expired(0,0,p.IDLE_MS),true);}],
    ['absolute boundary',()=>assert.equal(p.expired(p.ABSOLUTE_MS-1,0,p.ABSOLUTE_MS),true)],
    ['raw token never used as key',()=>assert.equal(p.sessionIdentity('invalid-token'),'unverified')],
    ['session identity parsed',()=>{const sid='11111111-1111-4111-8111-111111111111';assert.equal(p.sessionIdentity(`header.${Buffer.from(JSON.stringify({session_id:sid})).toString('base64url')}.sig`),sid);}]
  ];
  for(const [label,fn] of cases){fn();console.log(`PASS ${label}`);}
  console.log(`${cases.length}/${cases.length} auth policy smoke checks passed`);
} finally {fs.rmSync(tmp,{recursive:true,force:true});}

}
main().catch(error => { console.error(error); process.exitCode = 1; });
