import {Metadata, TypeRegistry} from '@polkadot/types';
import {expandMetadata} from '@polkadot/types/metadata/decorate';
import {compactStripLength, hexToU8a, u8aToHex} from '@polkadot/util';

export function liveError(kind, message) {
  return Object.assign(new Error(message), {kind});
}

// Both RPCs must describe the same runtime. Check only the parts used by
// this reader, so an unrelated pallet change does not interrupt the show.
export function checkFormat({registry, query, consts, events}) {
  const type = id => registry.lookup.getTypeDef(id);
  const field = (def, name) => def.sub.find(f => f.name === name);
  const requireShape = (ok, name) => {
    if (!ok) throw liveError('format', name + ' の形式に対応していません。');
  };
  function storage(entry, map, name) {
    const t = entry?.meta?.type;
    requireShape(map ? t?.isMap && type(t.asMap.key).type === 'AccountId32' : t?.isPlain, name);
    return type(map ? t.asMap.value : t.asPlain);
  }
  const account = storage(query.system?.account, true, 'System.Account');
  const data = type(field(account, 'data').lookupIndex);
  requireShape(['free', 'reserved', 'frozen'].every(k => field(data, k)?.type === 'u128'), '口座残高');
  const locks = storage(query.balances?.locks, true, 'Balances.Locks');
  requireShape(locks.type.startsWith('Vec<') && field(type(locks.sub.lookupIndex), 'amount')?.type === 'u128', 'ロック残高');
  requireShape(consts.balances?.existentialDeposit?.toRawType() === 'u128', '最低残高');
  requireShape(storage(query.collatorSelection?.lastAuthoredBlock, true, 'LastAuthoredBlock').type === 'u32', '自ブロック番号');
  requireShape(storage(query.timestamp?.now, false, 'Timestamp.Now').type === 'u64', '記録時刻');
  const records = storage(query.system?.events, false, 'System.Events');
  requireShape(records.type.startsWith('Vec<'), 'イベント一覧');
  const record = type(records.sub.lookupIndex);
  requireShape(field(record, 'event')?.type === 'Event' &&
    field(type(field(record, 'phase').lookupIndex), 'Initialization'), 'ブロック初期化イベント');
  const transfer = events.balances?.Transfer?.meta?.fields;
  const expected = [['from','AccountId32'], ['to','AccountId32'], ['amount','u128']];
  requireShape(transfer?.length === 3 && expected.every(([name, value], i) =>
    transfer[i].name.toString() === name && type(transfer[i].type).type === value), 'Balances.Transfer');
}

// The same verified metadata drives both storage keys and SCALE decoding.
// Keep the registry private to this runtime, including during catch-up.
export function createDecoder(metadataHex, specVersion, walletAddress) {
  try {
    const registry = new TypeRegistry();
    const metadata = new Metadata(registry, metadataHex);
    registry.setMetadata(metadata, undefined, undefined, true);
    const at = expandMetadata(registry, metadata);
    checkFormat(at);
    function entry(query) {
      const t = query.meta.type;
      const key = u8aToHex(compactStripLength(t.isMap ? query(walletAddress) : query())[1]);
      const type = registry.createLookupType(t.isMap ? t.asMap.value : t.asPlain);
      return {
        key,
        decode(hex) {
          try {
            const value = registry.createType(type, hexToU8a(hex));
            if (u8aToHex(value.toU8a()) === hex) return value;
          } catch { /* An incomplete or invalid value must not become a zero balance. */ }
          throw liveError('format', query.meta.name.toString() + ' のデータを読み取れません。');
        }
      };
    }
    return {
      specVersion,
      account: entry(at.query.system.account),
      locks: entry(at.query.balances.locks),
      authored: entry(at.query.collatorSelection.lastAuthoredBlock),
      timestamp: entry(at.query.timestamp.now),
      events: entry(at.query.system.events),
      existentialDeposit: at.consts.balances.existentialDeposit.toString()
    };
  } catch (err) {
    if (err.kind === 'format') throw err;
    throw liveError('format', 'Shiden のデータ定義を読み取れません。');
  }
}
