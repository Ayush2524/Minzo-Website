import test from 'node:test';
import assert from 'node:assert/strict';
import { createStatsHandler, shapeLinks, publicClient } from '../server/minzo/stats-handler.js';
import { __resetRateLimitForTests } from '../server/minzo/auth.js';
import { withMinzoAuth } from '../minzo-auth.config.mjs';

const env = {APP_URL:'https://minzo-website.vercel.app',SUPABASE_URL:'https://test-project.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test_only',NODE_ENV:'production'};
const row = {code:'ayush',label:'Ayush ',active:true,share_url:'https://www.minzoai.com/get.html?c=ayush',play_url:'https://play.google.com/store/apps/details?id=com.minzoai.mobile',installs_android:1,installs_ios:0,signups_android:0,signups_ios:0,created_at:'2026-11-16 12:20:02.443501+00'};
function response() {
  const headers = {};
  return {statusCode:200,headers,setHeader(k,v){headers[k.toLowerCase()]=v;},getHeader(k){return headers[k.toLowerCase()];},end(body){this.body=body;},data(){return JSON.parse(this.body);}};
}
function client(rpc=async()=>({data:{generated_at:'2026-12-03T00:00:00Z',links:[row]},error:null})) {
  const calls=[];return {calls,rpc:async(...args)=>{calls.push(args);return rpc(...args);}};
}
async function stats(provided=client(),extra={}) {
  __resetRateLimitForTests();
  const res=response();await createStatsHandler({env,getClient:()=>provided})({url:'/api/minzo-stats',method:'GET',headers:{},...extra},res);return res;
}

test('stats are public: no session needed, shaped rows, short CDN cache',async()=>{
  const c=client();const r=await stats(c);
  assert.equal(r.statusCode,200);assert.deepEqual(c.calls[0],['minzo_tracking_link_stats']);
  const body=r.data();assert.equal(body.links.length,1);assert.equal(body.links[0].label,'Ayush');assert.equal(body.links[0].installs_android,1);
  assert.match(r.headers['cache-control'],/^public, .*s-maxage=60/);
});
test('a missing SQL install gets a clear setup error; other errors leak nothing and are not cached',async()=>{
  const missing=await stats(client(async()=>({data:null,error:{code:'PGRST202'}})));
  assert.equal(missing.statusCode,503);assert.equal(missing.data().code,'stats_not_installed');assert.equal(missing.headers['cache-control'],'no-store');
  const other=await stats(client(async()=>({data:null,error:{code:'XX000',message:'internal detail'}})));
  assert.equal(other.statusCode,503);assert.ok(!other.body.includes('internal detail'));
});
test('stats only allow GET and HEAD; HEAD has no body',async()=>{
  const post=await stats(client(),{method:'POST'});assert.equal(post.statusCode,405);assert.equal(post.headers.allow,'GET, HEAD');
  const head=await stats(client(),{method:'HEAD'});assert.equal(head.statusCode,200);assert.equal(head.body,undefined);
});
test('unconfigured or admin-key deployments fail closed',async()=>{
  assert.throws(()=>publicClient({}));
  assert.throws(()=>publicClient({...env,SUPABASE_PUBLISHABLE_KEY:'sb_secret_admin'}));
  const r=response();await createStatsHandler({env:{}})({url:'/api/minzo-stats',method:'GET',headers:{}},r);
  assert.equal(r.statusCode,503);assert.equal(r.data().code,'auth_not_configured');
});
test('row shaping drops unknown fields and coerces bad counts to zero',()=>{
  const [shaped]=shapeLinks([{...row,installs_ios:-4,signups_ios:'abc',secret:'x'}]);
  assert.equal(shapeLinks([{label:'no code'}]).length,0);
  assert.equal(shaped.installs_ios,0);assert.equal(shaped.signups_ios,0);assert.equal('secret' in shaped,false);
  assert.deepEqual(shapeLinks(null),[]);
});
test('/stats is routed to the dashboard page',async()=>{
  const {beforeFiles}=await withMinzoAuth({}).rewrites();
  assert.ok(beforeFiles.some(r=>r.source==='/stats'&&r.destination==='/stats.html'));
});
