import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({headless:true}),base='http://127.0.0.1:8765',id='a'.repeat(64);
await mkdir('browser-review',{recursive:true});
try{
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  const page=await browser.newPage({viewport}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const c={id,name:'Candidat Test',email:'test@example.invalid',school:'École fictive',data:{opportunity:'Les deux',project:'Un projet fictif',portfolio:'https://example.invalid'}};
  let followup={version:0,decision:'pending',stage:'to-review',targetRole:'',pitchNotes:'Note fictive',rhNotes:'',ismaelNotes:'',rhDate:'',ismaelDate:''};
  await page.addInitScript(()=>{sessionStorage.setItem('hns_mission_token','synthetic-admin');sessionStorage.setItem('hns_mission_role','admin')});
  await page.route('**/api/mission',async r=>{
   if(r.request().method()==='GET')return r.fulfill({json:{service:'hns-mission'}});
   const b=r.request().postDataJSON();
   if(b.action==='me')return r.fulfill({json:{role:'admin'}});
   if(b.action==='post-talent-list')return r.fulfill({json:{entries:[{...c,opportunity:'Les deux',present:true,projectId:'x',challenge:{id:'availability'},documented:2,guestEvaluationSummary:{count:1,average:84},decision:followup.decision,stage:followup.stage}],enabled:false}});
   if(b.action==='post-talent-detail')return r.fulfill({json:{candidate:c,present:true,project:{workspace:{challenge:{id:'availability'},problem:{summary:'Exemple fictif'}},members:[{alias:c.name}],signals:{documented:2,proof:{challenge:true,problem:true}},score:{total:78},submitted:false},talent:{notes:[{dimension:'data',fact:'Observation fictive'}]},guestEvaluations:[{guest:'Évaluateur fictif',total:84,scores:{problem:80,design:85,build:90,test:80,demo:80},comment:'Commentaire invité fictif',updatedAt:'2026-11-28T15:00:00Z'}],guestEvaluationSummary:{count:1,average:84},followup}});
   if(b.action==='post-talent-save'){assert.equal(b.version,followup.version);assert.equal(b.id,id);followup={...followup,...b,version:b.version+1};return r.fulfill({json:{followup}})}
   return r.fulfill({status:400,json:{error:'Unexpected action '+b.action}});
  });
  await page.goto(base+'/mission-control/?view=talent');
  await page.locator('.crm-eval-stack').first().waitFor();assert.match(await page.locator('.crm-eval-stack').first().textContent(),/Invités\s*84/);await page.locator('.crm-name').first().click();
  await page.locator('dialog.talent-modal[open]').waitFor();
  await page.locator('.profile-title h2').waitFor();assert.equal(await page.locator('.profile-title h2').textContent(),'Candidat Test');
  assert.equal(await page.locator('[data-profile-pane=overview]').isVisible(),true);
  const dimensions=await page.locator('dialog').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,screen:innerWidth}));assert.ok(dimensions.width>=Math.min(1050,dimensions.screen-50));assert.ok(dimensions.scroll<=dimensions.width+1,JSON.stringify(dimensions));
  await page.screenshot({path:'browser-review/candidate-profile-'+viewport.width+'.png',fullPage:true});
  await page.locator('[data-profile-tab=project]').click();assert.equal(await page.locator('[data-profile-pane=project]').isVisible(),true);
  await page.locator('[data-profile-tab=application]').click();await page.getByText('Un projet fictif',{exact:true}).waitFor();
  await page.locator('[data-profile-tab=evaluations]').click();await page.getByText('Observation fictive',{exact:true}).waitFor();await page.getByText('Évaluateur fictif',{exact:true}).waitFor();await page.getByText('Commentaire invité fictif',{exact:true}).waitFor();
  await page.locator('[data-profile-tab=followup]').click();
  await page.locator('#p-decision').selectOption('retain');assert.equal(await page.locator('#p-stage').inputValue(),'rh-to-schedule');
  await page.locator('#p-notes').fill('Nouvelle note fictive');await page.locator('#p-save').click();await page.getByText('Enregistré.',{exact:true}).waitFor();
  await page.locator('[data-profile-tab=overview]').click();await page.getByText('Nouvelle note fictive',{exact:true}).waitFor();assert.equal(await page.locator('#profile-decision-label').textContent(),'Retenu');
  const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&getComputedStyle(e).position!=='absolute').slice(0,12).map(e=>({tag:e.tagName,cls:e.className,rect:e.getBoundingClientRect().right}))}));assert.ok(geometry.scroll<=geometry.width+1,JSON.stringify(geometry));await page.locator('#crm-close').click();await page.locator('.crm-rank').waitFor();assert.equal((await page.locator('.crm-rank').textContent()).trim(),'1.');assert.equal(await page.locator('#p-sort').inputValue(),'priority');assert.equal(await page.locator('dialog').evaluate(el=>el.open),false);await page.locator('.crm-name').first().click();await page.locator('.profile-title h2').waitFor();await page.keyboard.press('Escape');assert.equal(await page.locator('dialog').evaluate(el=>el.open),false);assert.deepEqual(errors,[]);await page.close();
 }
}finally{await browser.close()}
