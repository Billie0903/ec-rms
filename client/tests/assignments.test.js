import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_FILTERS, flatten, fold, groupByNurse, groupByRoom, locLabel, locationOptions, matches } from '../src/features/assignments/filterAssignments.js';

const rooms = [
  { roomId: 2, roomCode: 'A101', zone: 'A', floor: 1, residents: [
    { id: 1, fullName: 'Nguyễn Văn An', bedCode: 'A101-1', status: 'active', fallRisk: 'low', primaryNurseId: 5 },
    { id: 2, fullName: 'Trần Thị Bình', bedCode: 'A101-2', status: 'hospital', fallRisk: 'high', primaryNurseId: null },
  ] },
  { roomId: 7, roomCode: 'A203', zone: 'A', floor: 2, residents: [
    { id: 3, fullName: 'Phan Thị Giang', bedCode: 'A203-1', status: 'active', fallRisk: 'medium', primaryNurseId: 5 },
  ] },
  { roomId: 13, roomCode: 'CSĐB', zone: null, floor: null, residents: [
    { id: 4, fullName: 'Đặng Văn Hải', bedCode: 'CSĐB-1', status: 'active', fallRisk: 'high', primaryNurseId: 6 },
  ] },
  { roomId: null, roomCode: null, residents: [
    { id: 5, fullName: 'Lý Văn Mới', bedCode: null, status: 'active', fallRisk: 'low', primaryNurseId: null },
  ] },
];
const rows = flatten(rooms);
const ids = (f) => rows.filter((r) => matches(r, { ...EMPTY_FILTERS, ...f })).map((r) => r.id);

describe('nurse assignment filters', () => {
  it('searches names and rooms without accents', () => {
    assert.equal(fold('Đặng Bình'), 'dang binh');
    assert.deepEqual(ids({ q: 'binh' }), [2]);
    assert.deepEqual(ids({ q: 'a203' }), [3]);
    assert.deepEqual(ids({ q: 'csdb' }), [4]);
  });

  it('filters by location, nurse and flags', () => {
    assert.deepEqual(ids({ loc: 'A|1' }), [1, 2]);
    assert.deepEqual(ids({ loc: '-|-' }), [4]);
    assert.deepEqual(ids({ nurse: 'none' }), [2, 5]);
    assert.deepEqual(ids({ nurse: '5' }), [1, 3]);
    assert.deepEqual(ids({ flag: 'hospital' }), [2]);
    assert.deepEqual(ids({ flag: 'fall_high' }), [2, 4]);
    assert.deepEqual(ids({ flag: 'fall_medium' }), [2, 3, 4]);
  });

  it('groups by room with residents without a bed last', () => {
    const groups = groupByRoom(rows);
    assert.deepEqual(groups.map((g) => g.title), ['Phòng A101', 'Phòng A203', 'Phòng CSĐB', 'Chưa xếp giường']);
    assert.equal(groups[0].sub, 'Khu A · Tầng 1');
    assert.equal(groups[2].sub, 'Chưa rõ khu và tầng');
  });

  it('groups by nurse with unassigned first and empty nurses kept', () => {
    const groups = groupByNurse(rows, [{ id: 5, fullName: 'Khánh' }, { id: 6, fullName: 'Hà' }, { id: 7, fullName: 'Châu' }]);
    assert.deepEqual(groups.map((g) => [g.title, g.rows.length]), [['Chưa phân công', 2], ['Khánh', 2], ['Hà', 1], ['Châu', 0]]);
  });

  it('lists locations sorted by block then floor', () => {
    assert.deepEqual(locationOptions(rows), ['A|1', 'A|2', '-|-']);
    assert.equal(locLabel('A|-'), 'Khu A · chưa rõ tầng');
  });
});
