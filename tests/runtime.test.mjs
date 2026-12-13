import test from 'node:test';
import assert from 'node:assert/strict';
import {ADDRESS,OTHER_ADDRESS,walletConfig,syntheticHistory} from './fixtures.mjs';
import {decodeAddress} from '@polkadot/util-crypto';
import {u8aToHex} from '@polkadot/util';
import {checkFormat, liveError} from '../scripts/shiden-runtime.js';
import {ChainReader} from '../scripts/chain-reader.js';
import {LiveEngine, LIVE_FORMAT, validateLiveRecord} from '../dist/live-core.js';
import {LiveSession} from '../dist/live-session.js';
import {parseReplayJSON} from '../dist/replay.js';

const original=syntheticHistory();
function liveRecord(n,version=2602){
  const r=structuredClone(original.records[0]);
  r.mode='live';
  r.blockNumber=String(n);
  r.blockHash='0x'+n.toString(16).padStart(64,'0');
  r.eventId='live:'+r.blockHash+':'+r.transfer.eventIndex;
  Object.assign(r.evidence,{lastAuthoredBlock:String(n),previousAuthoredBlock:String(n-1),
    runtimeSpecVersion:version,runtimeFormat:LIVE_FORMAT});
  return r;
}
// Relevant portions of the 2602 type registry. Type IDs can change across upgrades.
function schema(){
  const id={type:'AccountId32'},balance={type:'u128'};
  const entry=(name,type)=>({name,type});
  const fields=(...sub)=>({sub});
  const list=inner=>({type:'Vec<T>',sub:{lookupIndex:inner}});
  const map=value=>({meta:{type:{isMap:true,asMap:{key:id,value}}}});
  const plain=asPlain=>({meta:{type:{isPlain:true,asPlain}}});
  const data=fields(...['free','reserved','frozen'].map(name=>entry(name,'u128')));
  const account=map(fields({name:'data',lookupIndex:data}));
  const events=plain(list(fields(entry('event','Event'),{name:'phase',lookupIndex:fields({name:'Initialization'})})));
  return {
    registry:{lookup:{getTypeDef:t=>t}},
    query:{system:{account,events},timestamp:{now:plain({type:'u64'})},
      collatorSelection:{lastAuthoredBlock:map({type:'u32'})},
      balances:{locks:map(list(fields(entry('amount','u128'))))}},
    consts:{balances:{existentialDeposit:{toRawType:()=>balance.type}}},
    events:{balances:{Transfer:{meta:{fields:[entry('from',id),entry('to',id),entry('amount',balance)]}}}}
  };
}
test('2602 and subsequent versions with compatible data work in live and imported records',async()=>{
  const at=schema();
  at.query.unrelated={};
  assert.doesNotThrow(()=>checkFormat(at));
  for(const version of [2602,2700,9999]){
    const reader=new ChainReader(walletConfig);
    reader.decoders.set(version,{specVersion:version});
    reader.both=async method=>{
      assert.equal(method,'state_getRuntimeVersion');
      return Array(2).fill({specName:'shiden',specVersion:version});
    };
    assert.equal((await reader.context('hash')).specVersion,version);
    const record=liveRecord(1,version);
    assert.equal(validateLiveRecord(record,ADDRESS),record);
    const replay={...original,records:[record]};
    assert.equal(parseReplayJSON(JSON.stringify(replay),walletConfig).records.length,1);
    assert.throws(()=>validateLiveRecord(record,OTHER_ADDRESS));
    assert.throws(()=>parseReplayJSON(JSON.stringify(replay),{walletAddress:OTHER_ADDRESS}));
    delete record.evidence.runtimeFormat;
    assert.throws(()=>validateLiveRecord(record,ADDRESS));
    assert.throws(()=>parseReplayJSON(JSON.stringify(replay),walletConfig));
    record.evidence.runtimeFormat='other';
    assert.throws(()=>validateLiveRecord(record,ADDRESS));
    assert.throws(()=>parseReplayJSON(JSON.stringify(replay),walletConfig));
  }
});
test('missing and incompatible fields stop decoding before displaying balances or events',()=>{
  for(const change of [
    d=>delete d.query.system.account,
    d=>d.query.system.account.meta.type.asMap.value.sub[0].lookupIndex.sub.pop(),
    d=>delete d.query.balances.locks,
    d=>d.query.timestamp.now.meta.type.asPlain.type='u32',
    d=>d.query.collatorSelection.lastAuthoredBlock.meta.type.asMap.value.type='u64',
    d=>d.query.system.events.meta.type.asPlain.sub.lookupIndex.sub[1].lookupIndex.sub.pop(),
    d=>delete d.events.balances.Transfer,
    d=>d.events.balances.Transfer.meta.fields.reverse(),
    d=>d.events.balances.Transfer.meta.fields[2].type={type:'u64'}
  ]){
    const at=schema();change(at);
    assert.throws(()=>checkFormat(at),{kind:'format'});
  }
});
test('a failed format or unit check is never cached',async()=>{
  const reader=new ChainReader(walletConfig);
  let tokenDecimals=12;
  reader.both=async method=>Array(2).fill({
    state_getRuntimeVersion:{specName:'shiden',specVersion:9000},
    system_properties:{tokenSymbol:'SDN',tokenDecimals},state_getMetadata:'0xdeadbeef'
  }[method]);
  await assert.rejects(reader.context('h'),{kind:'format'});
  tokenDecimals=18;
  await assert.rejects(reader.context('h'),{kind:'format'});
  assert.equal(reader.decoders.size,0);
});
test('the selected wallet determines the transfer and its event index even across an upgrade',async()=>{
  const [sample]=original.records;
  const account=address=>({toHex:()=>u8aToHex(decodeAddress(address))});
  const transfer=(address,amount)=>({
    phase:{isInitialization:true},
    event:{section:'balances',method:'Transfer',data:[account(sample.transfer.from),account(address),amount]}
  });
  const events=[transfer(ADDRESS,'111'),transfer(OTHER_ADDRESS,'222')];
  for(const [i,walletAddress] of [ADDRESS,OTHER_ADDRESS].entries()){
    const reader=new ChainReader({walletAddress});
    reader.blockHash=async()=>sample.blockHash;
    reader.both=async()=>Array(2).fill({number:'0x3e9',parentHash:sample.parentHash});
    reader.context=async hash=>hash===sample.parentHash
      ?{events,authored:'1000',specVersion:2500}
      :{authored:'1001',timestamp:Date.parse(sample.occurredAt),specVersion:2602};
    reader.read=async entry=>entry;
    const record=await reader.record('1001','1100');
    assert.equal(record.rewardPlanck,i?'222':'111');
    assert.equal(record.transfer.eventIndex,i);
    assert.equal(record.evidence.runtimeFormat,LIVE_FORMAT);
    assert.equal(validateLiveRecord(record,walletAddress),record);
    assert.equal(parseReplayJSON(JSON.stringify({...original,address:walletAddress,records:[record]}),
      {walletAddress}).totalPlanck,record.rewardPlanck);
  }
});
test('an outage preserves the balance, resumes halfway through a scan and credits each record once',async()=>{
  const reader=new ChainReader(walletConfig),engine=new LiveEngine(walletConfig),statuses=[],delays=[];
  const amount=BigInt(liveRecord(1).rewardPlanck),initial=1000000000000000000n;
  let pass=0;
  reader.snapshot=async()=>{
    pass++;
    if(pass===2)throw liveError('network','timeout');
    if(pass===3)throw liveError('format','incompatible');
    const n=pass===1?100:102;
    const total=(initial+BigInt(n-100)*amount).toString();
    return {address:original.address,blockNumber:String(n),lastAuthoredBlock:String(n),
      totalPlanck:total,freePlanck:total,reservedPlanck:'0',rpcMatches:2};
  };
  const requests=[];
  reader.record=async n=>{
    requests.push(n);
    if(pass===4&&n==='101')throw liveError('mismatch','disagreement');
    return liveRecord(Number(n),2700);
  };
  const session=new LiveSession({createReader:async()=>reader,onSnapshot:s=>engine.setSnapshot(s),
    onBatch:b=>engine.ingest(b.records,b.skipped),
    onStatus:s=>{statuses.push(s);engine.reconcileBalance(s.verifiedThroughBlock);},
    schedule:(_,delay)=>delays.push(delay),cancel(){}});
  session.active=true;
  for(let i=0;i<4;i++){
    await session.run();
    assert.equal(engine.displayedBalancePlanck,initial);
    assert.equal(reader.recovery.cursor,100n);
    assert.equal(engine.record,null);
  }
  await session.run();
  assert.deepEqual(statuses.map(s=>s.kind??s.state),['ready','network','format','mismatch','ready']);
  assert.deepEqual(delays,[15000,30000,60000,120000,15000]);
  assert.deepEqual(requests,['102','101','101']);
  assert.equal(engine.displayedBalancePlanck,initial);
  engine.advance(41999);
  assert.equal(engine.displayedBalancePlanck,initial);
  engine.advance(1);
  assert.equal(engine.displayedBalancePlanck,initial+amount);
  engine.advance(48000);
  await session.run();
  assert.equal(engine.displayedBalancePlanck,initial+2n*amount);
  assert.equal(engine.stowedCount,2);
  assert.equal(engine.record,null);
  assert.equal(engine.walletTotal,2n*amount);
});
