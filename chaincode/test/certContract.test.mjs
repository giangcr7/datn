// Kiểm thử đơn vị CertContract với ledger giả lập trong bộ nhớ (chạy sau khi build).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { beforeEach, describe, it } from 'node:test';

const { CertContract } = createRequire(import.meta.url)('../dist/certContract.js');

const UUID = '3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const HASH = 'a'.repeat(64);
const OTHER_HASH = 'b'.repeat(64);
const contract = new CertContract();

let state;
let events;
let txCounter;

function context({ msp = 'Org1MSP', issuer = true } = {}) {
  const txId = `tx-${++txCounter}`;
  return {
    clientIdentity: {
      getMSPID: () => msp,
      assertAttributeValue: (name, value) => issuer && name === 'diploma.issuer' && value === 'true',
    },
    stub: {
      createCompositeKey: (type, parts) => [type, ...parts].join('|'),
      getState: async (key) => state.get(key) ?? Buffer.alloc(0),
      putState: async (key, value) => void state.set(key, value),
      setEvent: (name, payload) => events.push({ name, payload: JSON.parse(payload) }),
      getTxID: () => txId,
      getTxTimestamp: () => ({ seconds: 1_800_000_000, nanos: 0 }),
    },
  };
}

const anchor = (ctx, { uuid = UUID, version = '1', schema = 'diploma-v1', hash = HASH, msp = 'Org1MSP' } = {}) =>
  contract.AnchorDiploma(ctx, uuid, version, schema, hash, msp);
const query = async (version = '1') => JSON.parse(await contract.QueryDiplomaAnchor(context(), UUID, version));

beforeEach(() => {
  state = new Map();
  events = [];
  txCounter = 0;
});

describe('AnchorDiploma', () => {
  it('ghi neo mới và phát sự kiện', async () => {
    const result = JSON.parse(await anchor(context()));
    assert.deepEqual(result, { success: true, txId: 'tx-1', hash: HASH });
    const record = await query();
    assert.equal(record.payloadHash, HASH);
    assert.equal(record.version, 1);
    assert.equal(record.isRevoked, false);
    assert.equal(record.issuedAt, new Date(1_800_000_000 * 1000).toISOString());
    assert.equal(events[0].name, 'DiplomaAnchored');
  });

  it('gọi lại cùng dữ liệu không ghi thêm', async () => {
    await anchor(context());
    const again = JSON.parse(await anchor(context()));
    assert.equal(again.idempotent, true);
    assert.equal(again.txId, 'tx-1');
    assert.equal(events.length, 1);
  });

  it('từ chối ghi đè bằng mã băm khác', async () => {
    await anchor(context());
    await assert.rejects(anchor(context(), { hash: OTHER_HASH }), /Anchor conflict/);
    assert.equal((await query()).payloadHash, HASH);
  });

  it('cho phép phiên bản mới của cùng văn bằng', async () => {
    await anchor(context());
    await anchor(context(), { version: '2', hash: OTHER_HASH });
    assert.equal((await query('2')).payloadHash, OTHER_HASH);
    assert.equal((await query('1')).payloadHash, HASH);
  });

  it('từ chối MSP không khớp hoặc ngoài danh sách', async () => {
    await assert.rejects(anchor(context({ msp: 'Org2MSP' })), /Issuer MSP mismatch/);
    await assert.rejects(anchor(context({ msp: 'Org3MSP' }), { msp: 'Org3MSP' }), /Issuer MSP mismatch/);
    assert.equal(state.size, 0);
  });

  it('từ chối danh tính không có quyền cấp', async () => {
    await assert.rejects(anchor(context({ issuer: false })), /not an authorized diploma issuer/);
    assert.equal(state.size, 0);
  });

  it('chỉ trụ sở chính được cấp neo mới', async () => {
    await assert.rejects(anchor(context({ msp: 'Org2MSP' }), { msp: 'Org2MSP' }), /Only headquarters/);
    assert.equal(state.size, 0);
  });

  it('từ chối mã băm, lược đồ, UUID, phiên bản sai', async () => {
    await assert.rejects(anchor(context(), { hash: 'abc' }), /Invalid anchor hash/);
    await assert.rejects(anchor(context(), { schema: 'diploma-v2' }), /Invalid anchor hash/);
    await assert.rejects(anchor(context(), { uuid: 'khong-phai-uuid' }), /Invalid diploma identifier/);
    await assert.rejects(anchor(context(), { version: '0' }), /Invalid diploma identifier/);
    assert.equal(state.size, 0);
  });
});

describe('RevokeDiplomaAnchor', () => {
  const revoke = (ctx, reason = OTHER_HASH) => contract.RevokeDiplomaAnchor(ctx, UUID, '1', reason);

  it('đánh dấu thu hồi và giữ mã băm gốc', async () => {
    await anchor(context());
    await revoke(context());
    const record = await query();
    assert.equal(record.isRevoked, true);
    assert.equal(record.reasonHash, OTHER_HASH);
    assert.equal(record.payloadHash, HASH);
    assert.equal(record.revokeTxId, 'tx-2');
    assert.equal(events.at(-1).name, 'DiplomaRevoked');
  });

  it('thu hồi lại cùng lý do không ghi thêm, khác lý do bị từ chối', async () => {
    await anchor(context());
    await revoke(context());
    const again = JSON.parse(await revoke(context()));
    assert.equal(again.idempotent, true);
    assert.equal(again.txId, 'tx-2');
    await assert.rejects(revoke(context(), HASH), /Revocation conflict/);
  });

  it('từ chối khi chưa có neo, sai lý do hoặc sai đơn vị', async () => {
    await assert.rejects(revoke(context()), /Anchor not found/);
    await assert.rejects(revoke(context(), 'ly do'), /Invalid reason hash/);
    await anchor(context());
    await assert.rejects(revoke(context({ msp: 'Org2MSP' })), /Issuer MSP mismatch/);
    await assert.rejects(revoke(context({ issuer: false })), /not an authorized diploma issuer/);
    assert.equal((await query()).isRevoked, false);
  });
});

describe('Truy vấn và hàm cũ', () => {
  it('báo lỗi khi không tìm thấy neo', async () => {
    await assert.rejects(query(), /Anchor not found/);
  });

  it('chặn cấp và thu hồi theo lối cũ', async () => {
    await assert.rejects(contract.IssueCertificate(context()), /Legacy issuance is disabled/);
    await assert.rejects(contract.RevokeCertificate(context()), /Legacy revocation/);
    assert.equal(state.size, 0);
  });
});
