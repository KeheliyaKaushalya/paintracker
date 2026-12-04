// Dependency-free checks of the actual roster and reminder planning modules.
// Requires Node 22.13+ (built-in TypeScript stripping).
const {stripTypeScriptTypes}=require('node:module');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pt-shifts-'));
async function main(){try{
  for(const rel of ['src/domain/clinical/dates.ts','src/domain/clinical/shifts.ts','src/features/shifts/reminderPlan.ts']){
    const out=path.join(tmp,rel.replace(/\.ts$/,'.mjs'));fs.mkdirSync(path.dirname(out),{recursive:true});
    fs.writeFileSync(out,stripTypeScriptTypes(fs.readFileSync(path.join(root,rel),'utf8')).replace(/(from\s*['"])(\.[^'"]+)(['"])/g,'$1$2.mjs$3'));
  }
  const d=await import(pathToFileURL(path.join(tmp,'src/domain/clinical/shifts.mjs')).href);
  const r=await import(pathToFileURL(path.join(tmp,'src/features/shifts/reminderPlan.mjs')).href);
  const day={id:'day',name:'Day',start_time:'08:00',end_time:'20:00',active:true};
  const night={id:'night',name:'Night',start_time:'20:00',end_time:'08:00',active:false};
  const early={id:'early',name:'Early',start_time:'06:00',end_time:'09:00',active:true};
  const whole={id:'whole',name:'24-hour',start_time:'08:00',end_time:'08:00',active:true};
  const a={id:'a',shift_date:'2026-12-03',template_id:'night',shift_assignment_members:[{profile_id:'a',external_name:null},{profile_id:'b',external_name:null},{profile_id:null,external_name:'Visiting Doctor'}]};
  const b={id:'b',shift_date:'2026-12-04',template_id:'day',shift_assignment_members:[{profile_id:'c',external_name:null}]};
  const prefs={...r.defaultPrefs,enabled:true,offsets:[1440,60,15,0,-1,60]};
  const win=d.shiftWindow('2026-12-03','20:00','08:00');
  const cases=[
    ['multiple registered members',()=>{assert.equal(d.isAssignedTo(a,'a'),true);assert.equal(d.isAssignedTo(a,'b'),true);} ],
    ['external names do not receive account reminders',()=>assert.equal(d.isAssignedTo(a,'Visiting Doctor'),false)],
    ['empty assignment',()=>assert.deepEqual(d.rosterMembers(undefined),[])],
    ['overnight duration',()=>assert.equal(win.end-win.start,12*3600)],
    ['equal times are 24-hour shifts',()=>{const w=d.shiftWindow('2026-12-04',whole.start_time,whole.end_time);assert.equal(w.end-w.start,24*3600);} ],
    ['archived template retained for recorded date',()=>assert.deepEqual(d.visibleTemplates([day,night],[a],'2026-12-03').map(t=>t.id),['day','night'])],
    ['archived template excluded on empty date',()=>assert.deepEqual(d.visibleTemplates([day,night],[a],'2026-12-04').map(t=>t.id),['day'])],
    ['overnight current roster uses previous date',()=>assert.deepEqual(d.runningRoster([day,night],[a],new Date(2026,11,4,7).getTime()).map(x=>x.date),['2026-12-03'])],
    ['touching shifts are not overlapping',()=>assert.equal(d.overlapAssignments([a],[day,night],'2026-12-04',day,['a'],[]).length,0)],
    ['overnight conflict detects registered and normalized external names',()=>assert.equal(d.overlapAssignments([a],[day,night,early],'2026-12-04',early,['b'],[' visiting doctor ']).length,2)],
    ['same shift is excluded from conflicts',()=>assert.equal(d.overlapAssignments([a],[night],'2026-12-03',night,['a'],[]).length,0)],
    ['Monday-based calendar and month navigation',()=>{assert.equal(d.weekStart('2026-12-04'),'2026-11-30');assert.equal(d.monthBounds('2028-02-05').to,'2028-02-29');assert.equal(d.moveMonth('2026-12-31',1),'2027-01-01');}],
    ['reminders for second registered member and deduplicated offsets',()=>assert.deepEqual(r.reminderPlan([a,b],[day,night],'b',prefs).map(n=>n.at),[(win.start-86400)*1000,(win.start-3600)*1000,(win.start-900)*1000,win.start*1000,win.end*1000])],
    ['unassigned account and disabled preferences return no reminders',()=>{assert.deepEqual(r.reminderPlan([a,b],[day,night],'other',prefs),[]);assert.deepEqual(r.reminderPlan([a],[night],'b',r.defaultPrefs),[]);} ],
    ['native identifiers stable, distinct and reserved',()=>{const plan=r.reminderPlan([a],[night],'b',prefs);const ids=r.notificationIds(plan,'sound');assert.deepEqual(ids,r.notificationIds(plan,'sound'));assert.equal(new Set(ids.map(n=>n.id)).size,ids.length);assert.ok(ids.every(n=>r.isShiftNotification(n.id)));assert.notDeepEqual(ids.map(n=>n.id),r.notificationIds(plan,'silent').map(n=>n.id));}],
    ['reminder payload contains no staff identity or external names',()=>{const plan=r.reminderPlan([a],[night],'b',prefs);assert.ok(plan.every(n=>!`${n.title} ${n.body}`.includes('Visiting Doctor')));}],
  ];
  for(const [label,check] of cases){check();console.log('PASS:',label);}console.log(`${cases.length}/${cases.length} shift roster smoke checks passed`);
}finally{fs.rmSync(tmp,{recursive:true,force:true});}}
main().catch(e=>{console.error(e);process.exitCode=1;});
