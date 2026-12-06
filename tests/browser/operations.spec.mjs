import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';

const hosted=Boolean(process.env.TEST_SITE_URL);
const codeSelector='[data-invite-code]';
async function capture(page,info,title){
 if(!process.env.CAPTURE_DIR)return;
 const dir=resolve(process.env.CAPTURE_DIR);
 await mkdir(dir,{recursive:true});
 await page.evaluate(()=>document.fonts.ready);
 await page.screenshot({path:resolve(dir,title+'-'+info.project.name+'.png'),fullPage:true});
}

test('public landing, responsive layout, and isolated demo perspectives',async({page},info)=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('./');
 await expect(page.getByRole('heading',{name:'SCiPNET Operations',level:1})).toBeVisible();
 const img=page.locator('.hero-photo');
 await expect.poll(()=>img.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(await page.evaluate(()=>innerWidth));
 await capture(page,info,'operations-landing');
 await page.getByRole('link',{name:'Explore the Site-19 demo'}).click();
 await expect(page.getByRole('heading',{name:'Command center'})).toBeVisible();
 await expect(page.getByText('Read-only demonstration.',{exact:false})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(await page.evaluate(()=>innerWidth));
 await capture(page,info,'operations-demo');
 await page.getByLabel('Demo perspective').selectOption('0');
 await expect(page.getByText('Site-19 orientation',{exact:true})).toBeVisible();
 await expect(page.getByText('Wing C review',{exact:true})).toHaveCount(0);
 await page.getByLabel('Demo perspective').selectOption('6');
 await expect(page.getByText('Executive review agenda',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Executive review agenda'}).click();
 await expect(page.getByText('The council will review',{exact:false})).toBeVisible();
 expect(errors).toEqual([]);
});

for(const route of ['./','./#/demo','./#/signin']){
 test('WCAG A/AA scan '+route,async({page})=>{
  await page.goto(route);
  await expect(page.locator('h1')).toBeVisible();
  const report=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
  expect(report.violations.map(x=>[x.id,x.nodes.map(n=>n.target)])).toEqual([]);
 });
}

async function register(page,context,character,suffix){
 await page.goto('./#/register?next='+encodeURIComponent(context));
 await page.getByLabel('Email address').fill(character+'.'+suffix+'@example.test');
 await page.getByLabel('Password',{exact:true}).fill('Synthetic-password#'+suffix);
 await page.getByRole('button',{name:'Register',exact:true}).click();
}
test('owner and member share live incidents while records remain classified',async({page,browser},info)=>{
 test.skip(hosted,'Local PostgreSQL adapter is used for synthetic email and test-account isolation.');
 const peerContext=await browser.newContext(info.project.use);
 const peer=await peerContext.newPage();
 const suffix=randomUUID().slice(0,8);
 try{
  await register(page,'/create','owner',suffix);
  await page.getByLabel('Organization name').fill('Test Foundation '+suffix);
  await page.getByLabel('Abbreviation',{exact:true}).fill('TST');
  await page.getByLabel('Initial facility').fill('Site-19');
  await page.getByLabel('Character name').fill('Director North');
  await page.getByRole('button',{name:'Create organization',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Command center',level:1})).toBeVisible();
  const url=new URL(page.url());const org=url.hash.split('/')[2];
  const secondReply=await page.request.post('/api/rpc/ops_create',{data:{name:'Other facility',code:'OTHER',template:'blank',character:'Director South'}});
  expect(secondReply.ok()).toBe(true);
  const otherOrg=(await secondReply.json()).id;
  const goto=async (target,actor=page)=>actor.goto('./#/work/'+org+'/'+target);
  await goto('settings');
  await page.getByLabel('Invitation label').fill('Test invitation');
  await page.getByRole('button',{name:'Generate code'}).click();
  await expect(page.locator(codeSelector)).toBeVisible();
  const code=(await page.locator(codeSelector).textContent()).trim();
  await register(peer,'/join?code='+code,'peer',suffix);
  await expect(peer.getByLabel('Access code')).toHaveValue(code);
  await peer.getByLabel('Character name').fill('Researcher East');
  await peer.getByRole('button',{name:'Join organization',exact:true}).click();
  await expect(peer.getByText('Your request is awaiting',{exact:false})).toBeVisible();
  await goto('personnel');
  await page.getByRole('link',{name:'Researcher East'}).click();
  await page.getByRole('button',{name:'Approve membership'}).click();
  await expect(page.getByText('Membership approved.')).toBeVisible();
  await goto('dashboard',peer);
  await expect(peer.getByRole('heading',{name:'Command center',level:1})).toBeVisible();
  await goto('document/new');
  await page.getByLabel('Title',{exact:true}).fill('Restricted calibration');
  await page.getByLabel('Workflow state').selectOption('Published');
  await page.getByLabel('Required clearance').selectOption('4');
  await page.getByLabel('Record text').fill('Protected document body');
  await page.getByRole('button',{name:'Create document'}).click();
  await expect(page.getByRole('heading',{name:'Restricted calibration',level:1})).toBeVisible();
  const privateId=new URL(page.url()).hash.split('/').at(-1);
  await goto('document/'+privateId,peer);
  await expect(peer.getByRole('alert')).toContainText('Record unavailable');
  await goto('dashboard',peer);
  const peerCall=await peer.request.post('/api/rpc/ops_query',{data:{org,action:'search',q:'Restricted calibration'}});
  expect(await peerCall.json()).toEqual([]);
  const isolated=await peer.request.post('/api/rpc/ops_query',{data:{org:otherOrg,action:'roster'}});
  expect(isolated.status()).toBe(403);
  await goto('incident/new');
  await page.getByLabel('Title',{exact:true}).fill('Containment exercise '+suffix);
  await page.getByLabel('Assigned facility',{exact:true}).selectOption({label:'Site-19'});
  await page.getByLabel('Set assigned facility status').selectOption('Lockdown');
  await page.getByLabel('Record text').fill('Fictional exercise briefing');
  await page.getByRole('button',{name:'Declare incident',exact:true}).click();
  await expect(peer.getByRole('link',{name:'Containment exercise '+suffix})).toBeVisible({timeout:10000});
  await expect(peer.getByText('Lockdown',{exact:true})).toBeVisible();
  await goto('inbox',peer);
  await expect(peer.getByText('An authorized operations record was updated.')).toBeVisible();
  await goto('terminal',peer);
  await peer.getByLabel('command$').fill('WHOAMI');
  await peer.getByRole('button',{name:'Run'}).click();
  await expect(peer.getByRole('log')).toContainText('Researcher East');
  await goto('dashboard');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(await page.evaluate(()=>innerWidth));
  await capture(page,info,'operations-workspace');
  await page.getByRole('button',{name:'Appearance settings'}).click();
  await page.getByLabel('Interface theme').selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.getByRole('button',{name:'Appearance settings'}).click();
  const qa=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
  expect(qa.violations.map(x=>[x.id,x.nodes.map(n=>n.target)])).toEqual([]);
  await page.reload();await expect(page.getByRole('heading',{name:'Command center'})).toBeVisible();
 }finally{await peerContext.close();}
});
