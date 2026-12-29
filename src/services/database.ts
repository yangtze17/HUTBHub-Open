/**
 * 数据库初始化骨架（平台托管，业务代码不要绕开它拿句柄）
 *
 * 为什么存在这个文件——三条硬理由：
 *
 * 1. 迁移完成后才发布句柄。"opened 不等于 initialized"：openDatabaseAsync 返回后
 *    schema 可能还没建好，业务此时拿到句柄就查询，会得到 "no such table"。这个竞态
 *    在 Web 预览（wasm + Worker，IO 慢）下高概率出现，在真机上同样存在只是窗口更小。
 *    本骨架用 Promise 锁保证：句柄只在全部迁移执行完之后对外可见。
 *
 * 2. 全应用统一初始化入口。模块级单例 + 并发去重（in-flight Promise 复用）避免业务
 *    各自打开数据库、并发执行迁移或使用不一致的连接配置。SQLiteProvider/
 *    useSQLiteContext 是 Expo 官方支持的另一种架构；如果选用 Provider，应由 onInit
 *    统一管理迁移，并替代本骨架，不要对同一个数据库混用两套初始化入口。
 *
 * 3. 只用 async API。Web 预览环境没有 SharedArrayBuffer，sync 系（openDatabaseSync/
 *    execSync/getAllSync 等）会直接崩；Expo 官方也推荐 async 路径，async 等价物
 *    功能完全一致，禁用不损失任何能力。同理 withExclusiveTransactionAsync 在 Web
 *    实现中不受支持，事务一律用 withTransactionAsync。
 */
import * as SQLite from 'expo-sqlite';

export interface Migration {
  /** 递增整数版本号，从 1 开始；执行成功后写入 PRAGMA user_version */
  version: number;
  /** 该版本要执行的 DDL/DML 语句，整个版本在一个事务里原子执行 */
  statements: string[];
}

export const DB_NAME = 'app.db';

/**
 * 全部 schema 迁移都登记在这里（version 递增），业务代码不要在别处执行 DDL。
 * 示例：
 *   { version: 1, statements: ['CREATE TABLE IF NOT EXISTS todo (id INTEGER PRIMARY KEY, title TEXT NOT NULL)'] }
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS courses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        term TEXT NOT NULL,
        name TEXT NOT NULL,
        teacher TEXT NOT NULL DEFAULT '',
        room TEXT NOT NULL DEFAULT '',
        day INTEGER NOT NULL,
        start_section INTEGER NOT NULL,
        end_section INTEGER NOT NULL,
        weeks TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL DEFAULT 'theory',
        color_index INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE INDEX IF NOT EXISTS idx_courses_term_day ON courses (term, day)`,
      `CREATE TABLE IF NOT EXISTS scores (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        term TEXT NOT NULL DEFAULT '',
        course_no TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        unit TEXT NOT NULL DEFAULT '',
        credit REAL NOT NULL DEFAULT 0,
        hours REAL NOT NULL DEFAULT 0,
        exam_form TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT '',
        score REAL,
        score_str TEXT NOT NULL DEFAULT '',
        grade_point REAL,
        status TEXT NOT NULL DEFAULT '',
        pending_review INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE INDEX IF NOT EXISTS idx_scores_term ON scores (term)`,
      `CREATE TABLE IF NOT EXISTS exams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        term TEXT NOT NULL DEFAULT '',
        course_no TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        teacher TEXT NOT NULL DEFAULT '',
        room TEXT NOT NULL DEFAULT '',
        campus TEXT NOT NULL DEFAULT '',
        date TEXT NOT NULL DEFAULT '',
        start_time TEXT NOT NULL DEFAULT '',
        end_time TEXT NOT NULL DEFAULT '',
        seat_no TEXT NOT NULL DEFAULT '',
        session_no TEXT NOT NULL DEFAULT ''
      )`,
      `CREATE INDEX IF NOT EXISTS idx_exams_term_date ON exams (term, date)`,
      `CREATE TABLE IF NOT EXISTS profile (
        student_id TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        class_name TEXT NOT NULL DEFAULT '',
        college TEXT NOT NULL DEFAULT '',
        major TEXT NOT NULL DEFAULT '',
        duration TEXT NOT NULL DEFAULT ''
      )`,
    ],
  },
  {
    /**
     * 删掉只写不读的 profile 表。
     *
     * 学籍只有 6 个字段、全应用唯一一行，一直存在 `settings` 的 `profile`（JSON）里，
     * 各页读的也是它；`profile` 表另存一份却从来没有读取方，`clearAllData()` 还得两边都删，
     * 等于两个真相、只用一个。已发布的 v1 语句不改写（老库不会重跑），改用 v2 把表删掉。
     */
    version: 2,
    statements: ['DROP TABLE IF EXISTS profile'],
  },
  {
    /**
     * 为 courses 表补充 is_custom 标记列：
     * 用户手动新建的自定义课程标为 1，重新从教务导入理论/实验课表时自动保留自定义课，不误删。
     */
    version: 3,
    statements: ['ALTER TABLE courses ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 0'],
  },
  {
    version: 4,
    statements: ['ALTER TABLE courses ADD COLUMN week_colors TEXT'],
  },
  {
    // 旧库只能从实际教务课反推导入记录，成绩、考试与手动加课都不算。
    version: 5,
    statements: [
      `INSERT OR IGNORE INTO settings (key, value)
       SELECT 'importedScheduleTerms', json_group_array(DISTINCT term)
       FROM courses WHERE is_custom = 0 AND term <> ''`,
    ],
  },
];

let db: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function validateMigrations(migrations: Migration[]): void {
  const versions = new Set<number>();

  for (const migration of migrations) {
    if (!Number.isSafeInteger(migration.version) || migration.version <= 0) {
      throw new Error(`[database] 非法迁移版本号: ${String(migration.version)}`);
    }
    if (versions.has(migration.version)) {
      throw new Error(`[database] 重复的迁移版本号: ${migration.version}`);
    }
    versions.add(migration.version);

    for (const statement of migration.statements) {
      if (!statement.trim()) {
        throw new Error(`[database] 迁移 ${migration.version} 包含空 SQL`);
      }
    }
  }
}

async function runMigrations(handle: SQLite.SQLiteDatabase): Promise<void> {
  validateMigrations(MIGRATIONS);
  const row = await handle.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  const pending = MIGRATIONS
    .filter((migration) => migration.version > current)
    .sort((a, b) => a.version - b.version);

  for (const migration of pending) {
    await handle.withTransactionAsync(async () => {
      for (const statement of migration.statements) {
        await handle.execAsync(statement);
      }
      await handle.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
  }
}

/**
 * 获取数据库句柄的唯一入口。可在任意处并发调用：
 * 已初始化直接返回；初始化进行中复用同一个 Promise；失败后允许重试。
 */
export async function initDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (db) return db;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const next = await SQLite.openDatabaseAsync(DB_NAME);
    try {
      // journal_mode / synchronous / foreign_keys 合并一次下发，减少冷启动 JNI 往返。
      await next.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
      await runMigrations(next);
      db = next; // 最后发布：迁移没跑完之前，任何调用方都拿不到句柄
      return next;
    } catch (error) {
      // 失败句柄从未对外发布，可以安全关闭，避免下次重试再打开同名句柄。
      try {
        await next.closeAsync();
      } catch {
        // 保留原始初始化错误。
      }
      throw error;
    }
  })();

  try {
    return await initPromise;
  } finally {
    if (!db) initPromise = null; // 初始化失败则重置，下一次调用可重试
  }
}
