import { describe, it, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_USER = 'test';
process.env.JWT_SECRET = 'test-secret';

const {
  idParamSchema,
  createSummarySchema,
  updateSummarySchema,
} = await import('../src/validators/summary.validator.js');

describe('summary.validator', () => {
  describe('idParamSchema', () => {
    it('coerces a positive numeric string id to a number', () => {
      assert.deepEqual(idParamSchema.parse({ id: '5' }), { id: 5 });
    });

    it('rejects 0, negative numbers, and non-numeric strings', () => {
      for (const invalid of [0, -1, 'abc']) {
        const result = idParamSchema.safeParse({ id: invalid });
        assert.equal(result.success, false, `Expected id=${JSON.stringify(invalid)} to fail`);
      }
    });
  });

  describe('createSummarySchema', () => {
    it('accepts valid weekStart and content and defaults publish to false', () => {
      const parsed = createSummarySchema.parse({
        weekStart: '2026-11-30',
        content: 'Tuần này cụ ăn ngủ tốt và tập đều.',
      });

      assert.deepEqual(parsed, {
        weekStart: '2026-11-30',
        content: 'Tuần này cụ ăn ngủ tốt và tập đều.',
        publish: false,
      });
    });

    it('rejects an invalid calendar date such as 2026-02-30', () => {
      const result = createSummarySchema.safeParse({
        weekStart: '2026-02-30',
        content: 'Tuần này cụ ăn ngủ tốt và tập đều.',
      });
      assert.equal(result.success, false);
    });

    it('rejects a bad date format such as 30-11-2026', () => {
      const result = createSummarySchema.safeParse({
        weekStart: '30-11-2026',
        content: 'Tuần này cụ ăn ngủ tốt và tập đều.',
      });
      assert.equal(result.success, false);
    });

    it('rejects content shorter than 10 characters after trimming', () => {
      const result = createSummarySchema.safeParse({
        weekStart: '2026-11-30',
        content: '   ngắn    ',
      });
      assert.equal(result.success, false);
    });
  });

  describe('updateSummarySchema', () => {
    it('accepts content only, publish only, or both', () => {
      assert.deepEqual(
        updateSummarySchema.parse({ content: 'Nội dung tóm tắt mới cho tuần này.' }),
        { content: 'Nội dung tóm tắt mới cho tuần này.' },
      );

      assert.deepEqual(updateSummarySchema.parse({ publish: true }), { publish: true });

      assert.deepEqual(
        updateSummarySchema.parse({
          content: 'Nội dung tóm tắt mới cho tuần này.',
          publish: true,
        }),
        {
          content: 'Nội dung tóm tắt mới cho tuần này.',
          publish: true,
        },
      );
    });

    it('rejects an empty object with no fields', () => {
      const result = updateSummarySchema.safeParse({});
      assert.equal(result.success, false);
    });

    it('rejects short content', () => {
      const result = updateSummarySchema.safeParse({ content: '  ngắn  ' });
      assert.equal(result.success, false);
    });
  });
});

describe('summary.service', () => {
  const dummyConn = { threadId: 99 };

  let summaryService;
  let mockModel;
  let mockAudit;
  let mockWithTransaction;
  let moduleMocks;

  before(async () => {
    mockModel = {
      residentExists: mock.fn(),
      listByResident: mock.fn(),
      findById: mock.fn(),
      findByResidentAndWeek: mock.fn(),
      create: mock.fn(),
      updateById: mock.fn(),
    };

    mockAudit = {
      record: mock.fn(),
    };

    mockWithTransaction = mock.fn(async (work) => work(dummyConn));

    moduleMocks = [
      mock.module('../src/models/summary.model.js', { exports: mockModel }),
      mock.module('../src/services/audit.service.js', { exports: mockAudit }),
      mock.module('../src/config/db.js', {
        exports: {
          pool: {},
          withTransaction: mockWithTransaction,
        },
      }),
    ];

    summaryService = await import('../src/services/summary.service.js');
  });

  after(() => {
    for (const m of moduleMocks) {
      m.restore();
    }
  });

  beforeEach(() => {
    for (const fn of Object.values(mockModel)) {
      fn.mock.resetCalls();
    }
    mockAudit.record.mock.resetCalls();
    mockWithTransaction.mock.resetCalls();
  });

  describe('listForResident', () => {
    it('throws 404 NOT_FOUND when resident does not exist', async () => {
      mockModel.residentExists.mock.mockImplementationOnce(async () => false);

      await assert.rejects(
        () => summaryService.listForResident(42),
        (err) => err.status === 404 && err.code === 'NOT_FOUND',
      );
      assert.equal(mockModel.listByResident.mock.callCount(), 0);
    });

    it('returns list from listByResident when resident exists', async () => {
      const rows = [
        { id: 1, resident_id: 42, week_start: '2026-11-30', content: 'Tóm tắt tuần.' },
      ];
      mockModel.residentExists.mock.mockImplementationOnce(async () => true);
      mockModel.listByResident.mock.mockImplementationOnce(async () => rows);

      const result = await summaryService.listForResident(42);

      assert.deepEqual(result, rows);
      assert.equal(mockModel.listByResident.mock.callCount(), 1);
      assert.deepEqual(mockModel.listByResident.mock.calls[0].arguments, [42]);
    });
  });

  describe('createForResident', () => {
    it('throws 404 NOT_FOUND when resident does not exist', async () => {
      mockModel.residentExists.mock.mockImplementationOnce(async () => false);

      await assert.rejects(
        () =>
          summaryService.createForResident(
            42,
            7,
            { weekStart: '2026-11-30', content: 'Tuần này cụ ăn ngủ tốt và tập đều.', publish: false },
            '127.0.0.1',
          ),
        (err) => err.status === 404 && err.code === 'NOT_FOUND',
      );
      assert.equal(mockWithTransaction.mock.callCount(), 0);
    });

    it('throws 409 CONFLICT if findByResidentAndWeek returns an existing row', async () => {
      mockModel.residentExists.mock.mockImplementationOnce(async () => true);
      mockModel.findByResidentAndWeek.mock.mockImplementationOnce(async () => ({ id: 10 }));

      await assert.rejects(
        () =>
          summaryService.createForResident(
            42,
            7,
            { weekStart: '2026-11-30', content: 'Tuần này cụ ăn ngủ tốt và tập đều.', publish: false },
            '127.0.0.1',
          ),
        (err) => err.status === 409 && err.code === 'CONFLICT',
      );
      assert.equal(mockWithTransaction.mock.callCount(), 0);
      assert.equal(mockModel.create.mock.callCount(), 0);
    });

    it('creates summary in transaction, records summary.create audit, and returns fetched summary', async () => {
      const createdSummary = {
        id: 15,
        resident_id: 42,
        week_start: '2026-11-30',
        content: 'Tuần này cụ ăn ngủ tốt và tập đều.',
        source: 'staff',
        published_at: null,
      };
      mockModel.residentExists.mock.mockImplementationOnce(async () => true);
      mockModel.findByResidentAndWeek.mock.mockImplementationOnce(async () => null);
      mockModel.create.mock.mockImplementationOnce(async () => 15);
      mockAudit.record.mock.mockImplementationOnce(async () => {});
      mockModel.findById.mock.mockImplementationOnce(async () => createdSummary);

      const result = await summaryService.createForResident(
        42,
        7,
        { weekStart: '2026-11-30', content: 'Tuần này cụ ăn ngủ tốt và tập đều.', publish: false },
        '127.0.0.1',
      );

      assert.deepEqual(result, createdSummary);
      assert.equal(mockWithTransaction.mock.callCount(), 1);
      assert.deepEqual(mockModel.create.mock.calls[0].arguments, [
        {
          residentId: 42,
          weekStart: '2026-11-30',
          content: 'Tuần này cụ ăn ngủ tốt và tập đều.',
          source: 'staff',
          publish: false,
          publishedBy: 7,
        },
        dummyConn,
      ]);
      assert.deepEqual(mockAudit.record.mock.calls[0].arguments, [
        {
          actorId: 7,
          action: 'summary.create',
          entityType: 'weekly_summary',
          entityId: 15,
          after: { residentId: 42, weekStart: '2026-11-30', published: false },
          ip: '127.0.0.1',
        },
        dummyConn,
      ]);
      assert.deepEqual(mockModel.findById.mock.calls[0].arguments, [15, dummyConn]);
    });
  });

  describe('updateSummary', () => {
    it('throws 404 NOT_FOUND when summary does not exist', async () => {
      mockModel.findById.mock.mockImplementationOnce(async () => null);

      await assert.rejects(
        () => summaryService.updateSummary(99, 7, { publish: true }, '127.0.0.1'),
        (err) => err.status === 404 && err.code === 'NOT_FOUND',
      );
      assert.equal(mockWithTransaction.mock.callCount(), 0);
    });

    it('updates row and records summary.publish when publishing a draft', async () => {
      const existing = { id: 15, published_at: null, content: 'Bản nháp tuần này.' };
      const updated = { id: 15, published_at: '2026-12-04 10:00:00', content: 'Bản nháp tuần này.' };

      let findCalls = 0;
      mockModel.findById.mock.mockImplementation(async () => {
        findCalls += 1;
        return findCalls === 1 ? existing : updated;
      });
      mockModel.updateById.mock.mockImplementationOnce(async () => {});
      mockAudit.record.mock.mockImplementationOnce(async () => {});

      const result = await summaryService.updateSummary(15, 7, { publish: true }, '10.0.0.1');

      assert.deepEqual(result, updated);
      assert.deepEqual(mockModel.updateById.mock.calls[0].arguments, [
        15,
        { content: undefined, publish: true, publishedBy: 7 },
        dummyConn,
      ]);
      assert.deepEqual(mockAudit.record.mock.calls[0].arguments, [
        {
          actorId: 7,
          action: 'summary.publish',
          entityType: 'weekly_summary',
          entityId: 15,
          before: { published: false },
          after: { published: true },
          ip: '10.0.0.1',
        },
        dummyConn,
      ]);
    });

    it('updates row and records summary.update when editing content without publishing', async () => {
      const existing = { id: 15, published_at: null, content: 'Nội dung cũ của tuần.' };
      const updated = { id: 15, published_at: null, content: 'Nội dung mới đã được cập nhật.' };

      let findCalls = 0;
      mockModel.findById.mock.mockImplementation(async () => {
        findCalls += 1;
        return findCalls === 1 ? existing : updated;
      });
      mockModel.updateById.mock.mockImplementationOnce(async () => {});
      mockAudit.record.mock.mockImplementationOnce(async () => {});

      const result = await summaryService.updateSummary(
        15,
        7,
        { content: 'Nội dung mới đã được cập nhật.' },
        '10.0.0.2',
      );

      assert.deepEqual(result, updated);
      assert.deepEqual(mockModel.updateById.mock.calls[0].arguments, [
        15,
        { content: 'Nội dung mới đã được cập nhật.', publish: undefined, publishedBy: 7 },
        dummyConn,
      ]);
      assert.deepEqual(mockAudit.record.mock.calls[0].arguments, [
        {
          actorId: 7,
          action: 'summary.update',
          entityType: 'weekly_summary',
          entityId: 15,
          before: { published: false },
          after: { published: false },
          ip: '10.0.0.2',
        },
        dummyConn,
      ]);
    });
  });
});

describe('summary.controller', () => {
  let controller;
  let mockSummaryService;
  let serviceMockHandle;

  function mockRes() {
    const res = {
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };
    return res;
  }

  before(async () => {
    mockSummaryService = {
      listForResident: mock.fn(),
      createForResident: mock.fn(),
      updateSummary: mock.fn(),
    };

    serviceMockHandle = mock.module('../src/services/summary.service.js', {
      exports: mockSummaryService,
    });

    controller = await import('../src/controllers/summary.controller.js');
  });

  after(() => {
    serviceMockHandle.restore();
  });

  beforeEach(() => {
    for (const fn of Object.values(mockSummaryService)) {
      fn.mock.resetCalls();
    }
  });

  it('list calls listForResident(id) and sends 200 { success: true, data }', async () => {
    const data = [{ id: 1, resident_id: 5, week_start: '2026-11-30' }];
    mockSummaryService.listForResident.mock.mockImplementationOnce(async () => data);

    const req = { valid: { params: { id: 5 } } };
    const res = mockRes();

    await controller.list(req, res);

    assert.deepEqual(mockSummaryService.listForResident.mock.calls[0].arguments, [5]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { success: true, data });
  });

  it('create calls createForResident(id, userId, body, ip) and sends 201 { success: true, data }', async () => {
    const body = { weekStart: '2026-11-30', content: 'Tuần này cụ ăn ngủ tốt và tập đều.', publish: false };
    const data = { id: 12, resident_id: 5, ...body };
    mockSummaryService.createForResident.mock.mockImplementationOnce(async () => data);

    const req = {
      valid: { params: { id: 5 }, body },
      user: { id: 3 },
      ip: '127.0.0.1',
    };
    const res = mockRes();

    await controller.create(req, res);

    assert.deepEqual(mockSummaryService.createForResident.mock.calls[0].arguments, [
      5,
      3,
      body,
      '127.0.0.1',
    ]);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { success: true, data });
  });

  it('update calls updateSummary(id, userId, body, ip) and sends 200 { success: true, data }', async () => {
    const body = { publish: true };
    const data = { id: 12, published_at: '2026-12-04 10:00:00' };
    mockSummaryService.updateSummary.mock.mockImplementationOnce(async () => data);

    const req = {
      valid: { params: { id: 12 }, body },
      user: { id: 3 },
      ip: '127.0.0.1',
    };
    const res = mockRes();

    await controller.update(req, res);

    assert.deepEqual(mockSummaryService.updateSummary.mock.calls[0].arguments, [
      12,
      3,
      body,
      '127.0.0.1',
    ]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { success: true, data });
  });
});
