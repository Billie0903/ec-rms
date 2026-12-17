import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_FILTERS, flatten, fold, groupRows, locationOptions, matches, roomCoverage } from '../src/features/assignments/filterAssignments.js';

const rooms = [
  { roomId: 2, roomCode: 'A101', roomType: 'standard', zone: 'A', floor: 1, residents: [
    { id: 1, fullName: 'Nguyễn Văn An', bedCode: 'A101-1', status: 'active', fallRisk: 'low', primaryNurseId: 5 },
    { id: 2, fullName: 'Trần Thị Bình', bedCode: 'A101-2', status: 'hospital', fallRisk: 'high', primaryNurseId: null },
  ] },
  { roomId: 7, roomCode: 'A203', roomType: 'standard', zone: 'A', floor: 2, residents: [
    { id: 3, fullName: 'Phan Thị Giang', bedCode: 'A203-1', status: 'active', fallRisk: 'medium', primaryNurseId: 5 },
  ] },
  { roomId: 13, roomCode: 'CSĐB', roomType: 'special_care', zone: null, floor: null, residents: [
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

  it('filters by block, floor, nurse, status and fall risk', () => {
    assert.deepEqual(ids({ zone: 'A' }), [1, 2, 3]);
    assert.deepEqual(ids({ zone: 'none' }), [4, 5]);
    assert.deepEqual(ids({ floor: '2' }), [3]);
    assert.deepEqual(ids({ nurse: 'none' }), [2, 5]);
    assert.deepEqual(ids({ nurse: '5' }), [1, 3]);
    assert.deepEqual(ids({ status: 'hospital' }), [2]);
    assert.deepEqual(ids({ fallRisk: 'high', nurse: '6' }), [4]);
  });

  it('groups by block and floor, with residents without a bed last', () => {
    const sections = groupRows(rows);
    assert.deepEqual(sections.map((s) => s.title), ['Khu A · Tầng 1', 'Khu A · Tầng 2', 'Chưa rõ khu và tầng', 'Chưa xếp giường']);
    assert.deepEqual(sections[0].rooms[0].residents.map((r) => r.id), [1, 2]);
  });

  it('lists the blocks and floors that have residents', () => {
    assert.deepEqual(locationOptions(rows), { zones: ['A', 'none'], floors: ['1', '2', 'none'] });
  });

  it('summarises who covers a room', () => {
    assert.deepEqual(roomCoverage(rooms[0].residents, () => 'Khánh'), [
      { name: 'Khánh', n: 1, unassigned: false }, { name: 'Chưa phân công', n: 1, unassigned: true },
    ]);
  });
});
