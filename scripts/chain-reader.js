import {decodeAddress} from '@polkadot/util-crypto';
import {u8aToHex} from '@polkadot/util';
import {POT, RPC, LIVE_FORMAT, validSpecVersion, balances, Recovery} from '../dist/live-core.js';
import {createDecoder, liveError} from './shiden-runtime.js';

export function validateWalletAddress(value){
 if(typeof value!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{45,50}$/.test(value))throw new Error('有効なSS58形式の公開アドレスが必要です。');
 try{if(decodeAddress(value).length!==32)throw new Error();}catch{throw new Error('公開アドレスのチェックサムが不正です。');}
 return value;
}

const safeMethods = new Set(['system_chain','system_properties','chain_getFinalizedHead',
  'chain_getHeader','chain_getBlockHash','state_getStorage','state_getRuntimeVersion','state_getMetadata']);
const genesis = '0xf1cf9022c7ebb34b162d5b5e34e705a5a740b2d0ecc1009fb89023e62a488108';
const potHex = u8aToHex(decodeAddress(POT));
const hashPattern = /^0x[0-9a-f]{64}$/;
const isHex = value => typeof value === 'string' && /^0x(?:[0-9a-f]{2})+$/.test(value);
function timestamp(value) {
  const ms = Number(value.toString());
  if (!Number.isSafeInteger(ms) || ms <= 0 || ms > 8640000000000000)
    throw liveError('format','記録時刻を確認できません。');
  return new Date(ms).toISOString();
}

export class ChainReader {
  constructor({walletAddress} = {}) {
    this.walletAddress = validateWalletAddress(walletAddress);
    this.addressHex = u8aToHex(decodeAddress(this.walletAddress));
    this.connected = false;
    this.decoders = new Map();
    this.recovery = null;
    this.requestId = 0;
    this.suspended = false;
    this.controllers = new Set();
    this.lastSnapshot = null;
  }
  async rpc(url, method, params = []) {
    if (this.suspended) throw new Error('取得を休止しています');
    if (!safeMethods.has(method)) throw new Error('Read-only RPC required');
    const controller = new AbortController();
    this.controllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const id = ++this.requestId;
      const response = await fetch(url, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({jsonrpc:'2.0', id, method, params}),
        signal:controller.signal, credentials:'omit'
      });
      if (!response.ok) throw new Error('RPC HTTP ' + response.status);
      const data = await response.json();
      if (data.id !== id || data.error || !Object.hasOwn(data,'result'))
        throw new Error('公開RPCが正常に応答しませんでした。');
      return data.result;
    } catch (error) {
      if (this.suspended) throw error;
      throw liveError('network', '公開RPCに接続できません。');
    } finally {
      clearTimeout(timeout);
      this.controllers.delete(controller);
    }
  }
  both(method, ...params) {
    return Promise.all(RPC.map(url => this.rpc(url, method, params)));
  }
  async connect() {
    if (this.connected) return;
    const [names, hashes] = await Promise.all([this.both('system_chain'), this.both('chain_getBlockHash', 0)]);
    if (names.some(n => n !== 'Shiden') || hashes.some(h => h !== genesis))
      throw liveError('mismatch','接続先が Shiden と一致しません。');
    this.connected = true;
  }
  async raw(key, hash, emptyVector = false) {
    const [a,b] = await this.both('state_getStorage', key, hash);
    if (emptyVector && a === null && b === null) return '0x00';
    if (a === null || a !== b) throw liveError('mismatch','RPC照合待ち。記録が一致しません。');
    if (!isHex(a)) throw liveError('format','取得した記録の形式が正しくありません。');
    return a;
  }
  async context(hash) {
    const [a,b] = await this.both('state_getRuntimeVersion', hash);
    if (!a || !b || a.specName !== 'shiden' || a.specName !== b.specName || a.specVersion !== b.specVersion)
      throw liveError('mismatch','RPCの runtime が一致しません。');
    const version = a.specVersion;
    if (!validSpecVersion(version)) throw liveError('format','runtime のバージョンを確認できません。');
    if (this.decoders.has(version)) return this.decoders.get(version);
    // Fetch metadata once per version at the common finalized hash, not at two changing heads.
    const [[left,right], props] = await Promise.all([
      this.both('state_getMetadata', hash), this.both('system_properties')
    ]);
    if (!left || left !== right) throw liveError('mismatch','RPCの runtime 定義が一致しません。');
    if (!props.every(p => [p?.tokenSymbol].flat()[0] === 'SDN' && [p?.tokenDecimals].flat()[0] === 18))
      throw liveError('format','SDNの通貨単位を確認できません。');
    const decoder = createDecoder(left, version, this.walletAddress);
    this.decoders.set(version, decoder);
    if (this.decoders.size > 2) this.decoders.delete(this.decoders.keys().next().value);
    return decoder;
  }
  async blockHash(height) {
    const [a,b] = await this.both('chain_getBlockHash', Number(height));
    if (!hashPattern.test(a) || a !== b) throw liveError('mismatch','確定ブロックの照合待ちです。');
    return a;
  }
  async read(entry, hash, emptyVector = false) {
    return entry.decode(await this.raw(entry.key, hash, emptyVector));
  }
  async snapshot() {
    await this.connect();
    const heads = await this.both('chain_getFinalizedHead');
    const headers = await Promise.all(heads.map((h,i) => this.rpc(RPC[i], 'chain_getHeader', [h])));
    const height = Math.min(...headers.map(h => Number.parseInt(h?.number,16)));
    if (!Number.isSafeInteger(height) || height <= 0 || height < Number(this.lastSnapshot?.blockNumber ?? 0))
      throw liveError('mismatch','確定ブロックの照合待ちです。');
    const hash = await this.blockHash(height);
    if (this.lastSnapshot?.blockHash === hash)
      return {...this.lastSnapshot, fetchedAt:new Date().toISOString()};
    const at = await this.context(hash);
    const [account, authored, time, locks] = await Promise.all([
      this.read(at.account, hash), this.read(at.authored, hash),
      this.read(at.timestamp, hash), this.read(at.locks, hash, true)
    ]);
    if (BigInt(authored.toString()) > BigInt(height))
      throw liveError('mismatch','自ブロックの確定位置が一致しません。');
    const data = account.data;
    const values = balances({
      free:data.free.toString(), reserved:data.reserved.toString(), frozen:data.frozen.toString(),
      existentialDeposit:at.existentialDeposit, allLocked:locks.some(l => l.amount.isMax())
    });
    this.lastSnapshot = {
      address:this.walletAddress, blockNumber:String(height), blockHash:hash, lastAuthoredBlock:authored.toString(),
      occurredAt:timestamp(time), fetchedAt:new Date().toISOString(), rpcMatches:2,
      runtimeSpecVersion:at.specVersion, ...values
    };
    return this.lastSnapshot;
  }
  async record(block, finalized) {
    if (BigInt(block) > BigInt(finalized)) throw liveError('mismatch','未確定ブロックです。');
    const hash = await this.blockHash(block);
    const [a,b] = await this.both('chain_getHeader', hash);
    const parentHash = a?.parentHash;
    if (!hashPattern.test(parentHash) || parentHash !== b?.parentHash ||
      [a,b].some(h => Number.parseInt(h.number,16) !== Number(block)))
      throw liveError('mismatch','親ブロックが一致しません。');
    const at = await this.context(hash);
    const before = await this.context(parentHash);
    // The parent runtime executes the block, including an upgrade block's events.
    const [events, current, prior, time] = await Promise.all([
      this.read(before.events, hash), this.read(at.authored, hash),
      this.read(before.authored, parentHash), this.read(at.timestamp, hash)
    ]);
    const authored = current.toString(), previous = prior.toString();
    if (authored !== String(block) || BigInt(previous) >= BigInt(block))
      throw liveError('mismatch','自ブロックの生成証拠が一致しません。');
    const found = [];
    events.forEach(({event,phase}, index) => {
      if (event.section !== 'balances' || event.method !== 'Transfer') return;
      if (event.data[0].toHex() === potHex && event.data[1].toHex() === this.addressHex)
        found.push({phase, index, amount:event.data[2].toString()});
    });
    const hit = found[0];
    if (found.length > 1 || (hit && (!hit.phase.isInitialization || BigInt(hit.amount) <= 0n)))
      throw liveError('format','報酬転送の形式を確認できません。');
    const rewardPlanck = hit?.amount ?? '0';
    return {
      mode:'live', eventId:'live:'+hash+':'+(hit?.index ?? 'authored'), author:this.walletAddress,
      blockNumber:String(block), blockHash:hash, parentHash, occurredAt:timestamp(time), rewardPlanck,
      transfer:hit ? {from:POT,to:this.walletAddress,amountPlanck:rewardPlanck,eventIndex:hit.index,phase:'Initialization'} : null,
      evidence:{lastAuthoredBlock:authored,previousAuthoredBlock:previous,
        runtimeSpecVersion:at.specVersion,runtimeFormat:LIVE_FORMAT,rpcMatches:2}
    };
  }
  async poll(onSnapshot) {
    const snapshot = await this.snapshot();
    if (this.suspended) return null;
    onSnapshot(snapshot);
    if (!this.recovery) {
      this.recovery = new Recovery(snapshot.blockNumber, {walletAddress:this.walletAddress});
      return null;
    }
    this.recovery.begin(snapshot);
    // Commit only a complete interval. An interrupted scan continues at the first missing record.
    for (let i = 0; i < 10 && this.recovery.target !== null && this.recovery.before > this.recovery.cursor; i++) {
      if (this.suspended) return null;
      const r = await this.record(this.recovery.before.toString(), this.recovery.target.toString());
      this.recovery.accept(r);
    }
    if (this.suspended) return null;
    return this.recovery.finish();
  }
  suspend() {
    this.suspended = true;
    for (const controller of this.controllers) controller.abort();
  }
  resume() { this.suspended = false; }
  async close() {
    this.suspend();
    this.connected = false;
    this.decoders.clear();
  }
}
