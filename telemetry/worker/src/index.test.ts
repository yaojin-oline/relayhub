import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { validBeat } from './index.js';
const base = {install_id:'123e4567-e89b-42d3-a456-426614174000',first_seen:'2026-12-10T09:00:00Z',version:'1.0.0',os:'linux',arch:'amd64',site_total:1,site_ok:1,site_err:0,adapters:{'new-api':1,'one-api':0,'sub2api':0,unknown:0},features:{notification:true,auto_checkin:false,proxy:false,cfsolve:false},db_bucket:'<1k',sync_ok_bucket:'90-100',first_sync_bucket:'<1m',uptime_days_bucket:'<1'};
test('validates strict beat shape',()=>{assert.equal(validBeat(base),true); assert.equal(validBeat({...base,secret:1}),false); assert.equal(validBeat({...base,install_id:'not-a-uuid'}),false)});
