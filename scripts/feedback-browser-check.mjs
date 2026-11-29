import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({headless:true}),base='http://127.0.0.1:8765',token='a'.repeat(64);
await mkdir('browser-review',{recursive:true});
try{
 for(const viewport of [{width:320,height:700},{width:390,height:844},{width:1440,height:900}]){
  const page=await browser.newPage({viewport}),errors=[];let saved=false,attempts=0;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/mission',async r=>{const b=r.request().postDataJSON();assert.equal(b.token,token);
   if(b.action==='post-feedback-read')return r.fulfill({json:{submitted:saved}});
   assert.equal(b.action,'post-feedback-save');attempts++;
   assert.deepEqual(b.scores,{overall:4,organisation:3,challenges:5,mentoring:4,pitch:2,platform:4});
   assert.equal(b.liked,'Les défis');assert.equal(b.improve,'Les horaires');
   if(attempts===1)return r.fulfill({status:503,json:{error:'Réessayez'}});
   saved=true;await r.fulfill({json:{submitted:true}});
  });
  await page.goto(base+'/feedback/#'+token);
  await page.locator('#feedback-form').waitFor();await page.locator('#next').click();await page.getByRole('alert').waitFor();
  await page.locator('input[name=overall][value="4"]').evaluate(el=>el.click());
  await page.screenshot({path:'browser-review/feedback-start-'+viewport.width+'.png',fullPage:true});
  await page.locator('#next').click();assert.equal(await page.locator('[data-step="1"]').isVisible(),true);
  for(const [name,value] of Object.entries({organisation:3,challenges:5,mentoring:4,pitch:2,platform:4}))await page.locator('input[name='+name+'][value="'+value+'"]').evaluate(el=>el.click());
  await page.locator('#back').click();assert.equal(await page.locator('input[name=overall][value="4"]').isChecked(),true);
  await page.locator('#next').click();assert.equal(await page.locator('input[name=pitch][value="2"]').isChecked(),true);
  await page.screenshot({path:'browser-review/feedback-moments-'+viewport.width+'.png',fullPage:true});
  await page.locator('#next').click();await page.locator('#liked').fill('Les défis');await page.locator('#improve').fill('Les horaires');await page.locator('#send').click();await page.getByText('Réessayez',{exact:true}).waitFor();assert.equal(await page.locator('#liked').inputValue(),'Les défis');await page.locator('#send').click();await page.locator('#completion').waitFor();assert.equal(attempts,2);await page.reload();await page.locator('#completion').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.deepEqual(errors,[]);await page.close();
 }
 const page=await browser.newPage();await page.goto(base+'/feedback/');await page.getByText('Pour partager votre avis, ouvrez le lien personnel',{exact:false}).waitFor();assert.equal(await page.locator('#feedback-form').isVisible(),false);await page.close();
}finally{await browser.close()}
